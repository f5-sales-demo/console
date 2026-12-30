import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildRelease } from "../tools/build-catalog-release.mjs";
import { sha256 } from "../tools/console-link-model.mjs";
import { buildCatalog, catalogSchema } from "../tools/unified-catalog.mjs";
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

test("records both verified aliases and their rendered destinations in both access modes", () => {
	const aliases = [
		["/web/workspaces/", "/web/home"],
		["/web/workspaces/multi-cloud-app-connect/namespaces/",
			"/web/workspaces/multi-cloud-app-connect/namespaces/default/overview/applications/dashboard"],
	];
	for (const [input, destination] of aliases) {
		const alias = route(input);
		const target = route(destination);
		assert.ok(alias);
		assert.ok(target);
		for (const mode of ["direct", "managed_support"]) {
			const result = lookup(catalog, { route_id: alias.id, mode })[0];
			assert.equal(result.evidence[mode].status, "redirect");
			assert.ok(result.evidence[mode].observations.some((entry) => entry.destination_route_id === target.id));
			assert.ok(catalog.relationships.some((entry) =>
				entry.type === "redirect" && entry.from === alias.id && entry.to === target.id && entry.mode === mode));
			assert.ok(catalog.observations.some((entry) =>
				entry.route_id === target.id && entry.mode === mode && entry.status === "page-rendered" &&
				entry.source === "console-aliases-2026-12-27"));
		}
	}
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

test("builds byte-identical releases with a self-contained schema and complete JSON", () => {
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
		const published = JSON.parse(read("catalog.json"));
		const ajv = new Ajv2020({ allErrors: true, strict: false });
		addFormats(ajv);
		const validate = ajv.compile(JSON.parse(read("catalog.schema.json")));
		assert.ok(validate(published), ajv.errorsText(validate.errors));
		assert.deepEqual(published, catalog);
		assert.deepEqual(readdirSync(first).sort(), ["catalog.json", "catalog.schema.json", "manifest.json", "workspaces.md"]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("publishes scoped popup behavior for browser automations", () => {
	const surfaces = [
		["Notification toast", "toast", "dismiss-and-retry", "visible"],
		["Support", "flyout", "stop-branch", "new-visible-controls"],
		["Notifications", "modeless-panel", "stop-branch", "visible-panel"],
		["HTTP Load Balancer View", "view-drawer", "stop-branch", "visible-subject-and-exact-read"],
	];
	for (const mode of ["direct", "managed_support"]) {
		for (const [label, kind, action, readiness] of surfaces) {
			const matches = lookup(catalog, { label, mode }).filter(({ control }) => control?.popup?.kind === kind);
			assert.equal(matches.length, 1, `${mode} ${kind}`);
			const [match] = matches;
			assert.equal(match.route, null);
			assert.equal(match.control.popup.readiness, readiness);
			assert.equal(match.control.popup.obstruction.action, action);
			assert.ok(catalog.routes.some(({ id }) => id === match.control.parent.route_id));
			assert.equal(match.evidence[mode].observations[0].source, "console-popup-2026-12-30");
		}
	}
	const toast = catalog.controls.find(({ popup }) => popup?.kind === "toast").popup;
	assert.equal(toast.selector, "vsui-toast-notification");
	assert.deepEqual(toast.obstruction.close, {
		selector: "button.close-notification",
		descendant: ".close-notification-icon.vsi-close_xs",
	});
	assert.deepEqual(toast.obstruction.checks, ["target-hit-test", "table-changed"]);
	assert.equal(toast.obstruction.attempts, 1);
	const unsafe = structuredClone(catalog);
	unsafe.controls.find(({ popup }) => popup?.kind === "flyout").popup.obstruction = toast.obstruction;
	const ajv = new Ajv2020({ allErrors: true, strict: false });
	addFormats(ajv);
	const validate = ajv.compile(catalogSchema());
	assert.equal(validate(unsafe), false);
	assert.ok(validate.errors.some(({ instancePath }) => instancePath.includes("/popup/obstruction")));
});

test("publishes structured route, screen, form, and workflow metadata", () => {
	const pool = catalog.resources.find(({ id }) => id === "origin-pool");
	assert.ok(pool.definition.form.sections.length);
	const form = catalog.forms.find(({ kind }) => kind === "origin_pool");
	assert.ok(form.definition.sections.some(({ fields }) => fields?.length));
	const screen = catalog.screens.find(({ id }) => id === "http-load-balancers");
	assert.ok(screen.definition.route.breadcrumbs.includes("Manage"));
	assert.ok(screen.definition.screen.table.columns.some(({ id }) => id === "name"));
	assert.equal(catalog.bindings[0].definition.sections.origins["spec.default_pool"], "viewsorigin_poolGlobalSpecType");
	const hardware = catalog.routes.find(({ template }) => template.includes("namespace=shared;objectType=certified_hardware"));
	assert.deepEqual(hardware.bindings.object_namespace, { type: "fixed", value: "shared" });
	assert.equal(hardware.bindings.object_kind, "certified_hardware");
	const workflow = catalog.workflows.find(({ id }) => id === "waap-full-stack-demo");
	assert.equal(workflow.resource_ids.length, 3);
	assert.ok(workflow.parameters.app_name.required);
	assert.ok(workflow.preconditions.includes("user_logged_in"));
	assert.ok(workflow.definition.steps.length > 1);
});

test("publishes verified Support routes, controls and complete draft branch coverage", () => {
	const form = catalog.forms.find(({ kind }) => kind === "customer_support").definition;
	const requests = route(form.routes.requests);
	const help = route(form.routes.get_help);
	assert.equal(requests.evidence.direct.status, "page-rendered");
	assert.equal(help.evidence.direct.status, "page-rendered");
	assert.ok(requests.kinds.includes(form.resource));
	const screens = catalog.screens.filter(screen => [requests.id, help.id].includes(screen.primary_route_id));
	assert.equal(screens.length, 2);
	assert.ok(screens.every(screen => screen.detail_route_id === null));
	const tabs = catalog.controls.filter(control => control.parent.route_id === requests.id && control.type === "tab" && control.id.startsWith("support-tab-"));
	assert.deepEqual(tabs.map(control => control.label), form.request_tabs);
	assert.ok(tabs.every(control => control.destinations.direct === null));
	for (const entry of form.drawer_entries) {
		assert.ok(catalog.controls.some(control => control.label === entry.control && control.parent.label === entry.parent
			&& control.modes.includes("direct")), entry.control);
	}
	assert.ok(catalog.controls.some(control => control.label === form.phone.control && control.parent.label === form.drawer));
	for (const [label, destination] of [["Track Requests", requests], ["Get Help", help]]) {
		assert.ok(catalog.controls.some(control => control.label === label && control.parent.label === "Support"
			&& control.destinations.direct === destination.id), label);
	}
	assert.equal(form.workspaces.length, 22);
	assert.equal(new Set(form.workspaces.map(workspace => workspace.label)).size, form.workspaces.length);
	assert.deepEqual(form.workspaces.filter(workspace => workspace.namespace.rule === "omitted").map(workspace => workspace.label),
		["Automation", "Other"]);
	let namespaces = 0;
	let workspaceBranches = 0;
	for (const { namespace } of form.workspaces) {
		assert.ok(["tenant", "fixed", "omitted"].includes(namespace.rule));
		assert.ok(namespace.built_ins.every(value => ["system", "shared", "default"].includes(value)));
		assert.equal(new Set(namespace.built_ins).size, namespace.built_ins.length);
		assert.ok(Number.isSafeInteger(namespace.tenant_specific_count) && namespace.tenant_specific_count >= 0);
		assert.equal(namespace.tenant_specific_count > 0, namespace.rule === "tenant");
		const count = namespace.built_ins.length + namespace.tenant_specific_count;
		assert.equal(count === 0, namespace.rule === "omitted");
		namespaces += count;
		workspaceBranches += Math.max(count, 1);
	}
	const topics = Object.values(form.types);
	assert.deepEqual(topics.map(list => list.length), [8, 8, 5]);
	assert.ok(topics.every(list => new Set(list).size === list.length));
	assert.equal(namespaces, form.verification.workspace_namespace_choices);
	const leafCount = workspaceBranches * topics.reduce((sum, list) => sum + list.length, 0);
	assert.equal(leafCount, form.verification.workspace_namespace_type_topic_paths);
	assert.deepEqual(form.priorities.map(priority => priority.value), ["PRIORITY_NORMAL", "PRIORITY_HIGH", "PRIORITY_URGENT"]);
	assert.equal(leafCount * form.priorities.length, form.verification.priority_combinations);
	assert.equal(new Set(form.timezones).size, form.timezones.length);
	assert.deepEqual(form.verification.timezone_selections_by_layout, [form.timezones.length, form.timezones.length]);
	assert.equal(form.verification.submit_activations, 0);
	assert.equal(form.verification.support_writes, 0);
});
