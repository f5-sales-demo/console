import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { buildRelease } from "../tools/build-catalog-release.mjs";
import { sha256 } from "../tools/console-link-model.mjs";
import { buildCatalog } from "../tools/unified-catalog.mjs";
import { lookup, renderRoute, verifiedLink } from "../tools/console-links.mjs";

const catalog = buildCatalog();
const route = (template) => catalog.routes.find((entry) => entry.template === template);
const app = "/web/workspaces/multi-cloud-app-connect/namespaces/{ns}";
const makeInput = (extra = {}) => ({ mode: "direct", tenant: "example-tenant", ...extra });

test("retains legacy sources and preserves distinctions between controls and destinations", () => {
	const namespaces = lookup(catalog, { label: "Namespaces" });
	assert.ok(namespaces.some(({ route }) => route.template === "/web/namespaces"));
	assert.ok(namespaces.some(({ route }) => route.template.endsWith("/personal-management/namespaces")));
	const tcp = lookup(catalog, { label: "TCP Load Balancers" });
	assert.ok(new Set(tcp.map((entry) => entry.workspace)).size > 1);
	const active = lookup(catalog, { label: "Active", mode: "direct" })
		.find((entry) => entry.control?.id.startsWith("tab-") && entry.control?.destinations.direct === null);
	assert.equal(active.route, null);
	assert.match(active.control.parent.route_id, /^route-/);
	assert.equal(catalog.workflows.find(({ id }) => id === "api-token-create").key, "api-token/create");
});

test("links a withheld drawer only to its explicitly recorded list and preserves redirects by mode", () => {
	const correction = catalog.corrections.find(({ original_row_id }) => original_row_id === 36);
	const result = lookup(catalog, { route_id: correction.original_route_id, mode: "managed_support" })[0];
	assert.equal(result.evidence.managed_support.status, "withheld");
	assert.equal(result.fallback.id, correction.parent_list_route_id);
	const redirect = catalog.relationships.find(({ type }) => type === "redirect");
	assert.ok(redirect);
	const evidence = lookup(catalog, { route_id: redirect.from, mode: redirect.mode })[0].evidence[redirect.mode];
	assert.ok(evidence.observations.some((entry) => entry.destination_route_id === redirect.to));
});

test("keeps managed access and fixed object scope intact, and checks typed matrix state", () => {
	const hardware = catalog.routes.find(({ template }) => template.includes("namespace=shared;objectType=certified_hardware"));
	const url = renderRoute(hardware, makeInput({
		mode: "managed_support", support_tenant: "example-support", name: "example-hardware",
	}));
	assert.match(url, /^https:\/\/example-support\.console\.ves\.volterra\.io\/managed_tenant\/example-tenant\/web\//);
	const state = new URLSearchParams(url.slice(url.indexOf(";") + 1, -1).replaceAll(";", "&"));
	assert.equal(state.get("name"), "example-hardware");
	assert.equal(state.get("namespace"), "shared");
	assert.equal(state.get("objectType"), "certified_hardware");
	assert.throws(() => renderRoute(hardware, makeInput({ name: "example", object_namespace: "system" })));
	const list = route(`${app}/manage/load_balancers/origin_pools`);
	const traversalInput = makeInput();
	Reflect.set(traversalInput, "namespace", "..");
	assert.throws(() => renderRoute(list, traversalInput));
	assert.throws(() => renderRoute(list, makeInput({ namespace: "example-app", time: { seconds: 3600 } })));
	assert.throws(() => renderRoute(list, makeInput({ tenant: "example.org", namespace: "example-app" })));
	const requests = catalog.routes.find(({ template }) => template.endsWith("/security_monitoring/request;dateTime=3600;logsFilter={filters}"));
	assert.ok(requests.kinds.includes("http_loadbalancer"));
	assert.ok(requests.page_types.length);
	const filtered = renderRoute(requests, makeInput({
		name: "example-lb", namespace: "example-app", time: { seconds: 7200, end: 1761742800 },
		filters: [{ values: ["example/request;one"], key: "req_id", operator: "In" }],
	}));
	assert.match(filtered, /;dateTime=7200,1761742800;logsFilter=/);
	assert.match(filtered, /%2Frequest%3Bone/);
});

test("a page landing and API authorization do not establish a verified object link", () => {
	const drawer = catalog.routes.find(({ template, evidence }) =>
		template.includes("(overlay:") && evidence.direct.status === "subject-verified");
	assert.ok(drawer);
	const audited = lookup(catalog, { route_id: drawer.id, mode: "direct" })[0];
	assert.ok(audited.evidence.direct.observations.some(({ scope }) => scope === "object-subject"));
	assert.ok(catalog.observations.some(({ scope }) => scope === "api-list"));
	const legacy = catalog.screens.find(({ id }) => id === "http-load-balancers");
	const result = lookup(catalog, { route_id: legacy.detail_route_id, mode: "direct" })[0];
	assert.equal(result.evidence.direct.status, "untested");
	assert.equal(verifiedLink(result, makeInput({ name: "example-lb", namespace: "example-app" })), null);
	const parent = `${app}/manage/load_balancers/origin_pools`;
	const overlay = catalog.routes.find(({ template }) =>
		template.startsWith(`${parent}(overlay:`) && template.endsWith("objectType=origin_pool)"));
	const matched = lookup(catalog, { route_id: overlay.id })[0];
	assert.ok(verifiedLink(matched, makeInput({ name: "example", namespace: "example-app", object_namespace: "example-app" })));
});

test("builds byte-identical releases and preserves every unified record in SQLite", () => {
	const directory = mkdtempSync(join(tmpdir(), "console-catalog-test-"));
	try {
		const first = join(directory, "first");
		const second = join(directory, "second");
		buildRelease(first, catalog.provenance.console_revision);
		buildRelease(second, catalog.provenance.console_revision);
		const read = (file) => readFileSync(join(first, file));
		const manifest = JSON.parse(read("manifest.json"));
		for (const file of readdirSync(first)) {
			assert.deepEqual(read(file), readFileSync(join(second, file)), file);
			if (file !== "manifest.json") assert.equal(sha256(read(file)), manifest.files[file].sha256, file);
		}
		const db = new DatabaseSync(join(first, "catalog.sqlite"), { readOnly: true });
		try {
			assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
			assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
			const rows = db.prepare("SELECT record FROM records WHERE collection = ? ORDER BY position");
			const metadata = db.prepare("SELECT value FROM metadata WHERE key = ?");
			for (const [key, value] of Object.entries(JSON.parse(read("catalog.json")))) {
				const exported = Array.isArray(value)
					? rows.all(key).map(({ record }) => JSON.parse(record))
					: JSON.parse(metadata.get(key).value);
				assert.deepEqual(exported, value, key);
			}
			const workspaces = db.prepare(`
				SELECT DISTINCT c.workspace
				FROM controls AS c JOIN control_modes AS m ON c.id = m.control_id
				WHERE c.label = 'TCP Load Balancers' AND m.mode = 'direct' AND m.destination_route_id IS NOT NULL
			`).all();
			assert.ok(workspaces.length > 1);
		} finally {
			db.close();
		}
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
