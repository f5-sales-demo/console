import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { load } from "js-yaml";
import { identify, modes, normalize, routeParts, sha256, summarize, templateBindings, workspaceOf } from "./console-link-model.mjs";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const version = "1.1.0";
const baselinePath = "vendor/console-links";
const legacySource = "console-manifests";
const json = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const readYaml = (path) => load(readFileSync(join(root, path), "utf8"));
const entries = (dir, suffix) => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
	.map((entry) => join(entry.parentPath, entry.name).slice(root.length).replaceAll("\\", "/"))
	.sort();
const manifests = (dir) => entries(dir, ".yaml").map((file) => [file, readYaml(file)]);
const modeMap = (fn) => Object.fromEntries(modes.map((mode) => [mode, fn(mode)]));
const obsId = (record, mode) => `${record.id}/${mode}`;

function checkedIndex(rows, key, label) {
	const index = new Map();
	for (const row of rows) {
		assert.ok(!index.has(row[key]), `Duplicate ${label}: ${row[key]}`);
		index.set(row[key], row);
	}
	return index;
}

// Compose the standalone schema from the schemas that govern the source YAML.
export function catalogSchema() {
	const components = {
		"common.schema.json": "console_common",
		"route.schema.json": "screen_definition",
		"resource.schema.json": "resource_definition",
		"workflow.schema.json": "workflow_definition",
		"popup.schema.json": "popup",
	};
	const rewrite = (value, component) => {
		if (Array.isArray(value)) return value.map((entry) => rewrite(entry, component));
		if (typeof value !== "object" || !value) return value;
		return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
			if (key !== "$ref") return [key, rewrite(entry, component)];
			const [file, fragment = ""] = entry.split("#");
			const target = file ? components[file] : component;
			return [key, target ? `#/$defs/${target}${fragment}` : entry];
		}));
	};
	const schema = rewrite(json("schemas/unified-catalog.schema.json"), null);
	for (const [file, component] of Object.entries(components)) {
		const { $id, $schema, ...definition } = json(`schemas/${file}`);
		schema.$defs[component] = rewrite(definition, component);
	}
	return schema;
}

function schemaCheck(data, schema, references = []) {
	const ajv = new Ajv2020({ allErrors: true, strict: false });
	addFormats(ajv);
	for (const reference of references) ajv.addSchema(reference);
	const verify = ajv.compile(schema);
	assert.ok(verify(data), ajv.errorsText(verify.errors).slice(0, 4000));
}

export function buildCatalog(revision) {
	const provenance = json(`${baselinePath}/provenance.json`);
	for (const [file, hash] of Object.entries(provenance.files)) {
		assert.equal(sha256(readFileSync(join(root, baselinePath, file))), hash, file);
	}
	const baseline = json(`${baselinePath}/catalog.json`);
	schemaCheck(baseline, json(`${baselinePath}/catalog.schema.json`));

	const routes = new Map();
	const observations = [];
	const controls = [];
	const relationships = new Map();
	const sources = [...baseline.sources, { id: legacySource, revision: revision ?? provenance.console_revision,
		description: "Console YAML, form discovery, API bindings, and saved screen snapshots" }];
	const routeId = (template) => identify("route", normalize(template));
	function ensure(template, workspace = null, page_type = null) {
		if (template === null || template === undefined) return null;
		const path = normalize(template);
		const id = routeId(path);
		if (!routes.has(id)) {
			const parts = routeParts(path);
			routes.set(id, {
				id,
				template: path,
				workspace: workspaceOf(path) ?? workspace,
				page_types: new Set(),
				kinds: new Set(),
				labels: new Set(),
				object_view: !!parts.overlay || parts.path.includes("{name}"),
				bindings: templateBindings(parts),
				matrix: new Map(),
				assertions: [],
			});
		}
		const route = routes.get(id);
		assert.equal(route.template, path);
		if (page_type) route.page_types.add(page_type);
		return id;
	}
	function relate(type, from, to, mode = null, evidence_id = null) {
		if (from === null || to === null || from === to) return;
		const id = identify("relationship", type, from, to, mode);
		if (!relationships.has(id)) relationships.set(id, { id, type, from, to, mode, evidence_ids: [] });
		const refs = relationships.get(id).evidence_ids;
		if (evidence_id && !refs.includes(evidence_id)) refs.push(evidence_id);
	}
	function observe(id, source, mode, scope, status, route_id, collection, record_id, summary,
		{ context = null, control_id = null, destination_route_id = null, details = null } = {}) {
		observations.push({ id, source, mode, scope, status, route_id, control_id, destination_route_id,
			ref: { collection, record_id }, context, summary, details });
	}
	function assertRoute(template, file, field, workspace, type, label) {
		const id = ensure(template, workspace, type);
		const route = routes.get(id);
		route.assertions.push({ source: legacySource, file, field, template, label });
		if (label) route.labels.add(label);
		return id;
	}
	function matrix(id, mode, keys) {
		const route = routes.get(id);
		for (const key of keys) {
			if (!route.matrix.has(key)) route.matrix.set(key, new Set());
			route.matrix.get(key).add(mode);
		}
	}

	const ledgers = checkedIndex(baseline.route_ledger, "id", "ledger route");
	const original = checkedIndex(baseline.original_rows, "id", "original row");
	const corrected = checkedIndex(baseline.corrected_rows, "id", "corrected row");
	const followUps = checkedIndex(baseline.follow_up, "id", "follow-up");
	const readRows = (rows) => rows.map((row) => {
		const route_id = ensure(row.url_template, row.workspace, row.page_type);
		const route = routes.get(route_id);
		if (row.kind) route.kinds.add(row.kind);
		if (row.page_type === "config" || row.url_template.includes("{name}")) route.object_view = true;
		return { ...row, route_id };
	});
	const original_rows = readRows(baseline.original_rows);
	const corrected_rows = readRows(baseline.corrected_rows);
	const referenceByRoute = new Map();
	for (const row of corrected_rows) {
		if (!referenceByRoute.has(row.route_id)) referenceByRoute.set(row.route_id, []);
		referenceByRoute.get(row.route_id).push(row);
	}
	for (const row of baseline.route_ledger) {
		assert.equal(ensure(row.url_template, row.workspace), row.id, row.url_template);
		for (const rowId of row.original_row_ids) assert.equal(original.get(rowId)?.url_template, row.url_template);
		for (const mode of modes) {
			const result = row[mode];
			const status = ledgerStatuses[result.status];
			assert.ok(status, result.status);
			const destination_route_id = ensure(result.destination);
			observe(obsId(row, mode), row.source, mode, status === "subject-verified" ? "object-subject" : "page",
				status, row.id, "route_ledger", row.id, result.status, { destination_route_id, details: { outcome: result.status, discovery: row.discovery } });
			if (["page-rendered", "subject-verified"].includes(status)) {
				for (const kb of referenceByRoute.get(row.id) ?? []) {
					if (kb.params_verified) matrix(row.id, mode, (kb.matrix_params ?? []).filter((key) => key === "dateTime" || key === "logsFilter"));
				}
			}
		}
	}
	const aliases = new Map();
	for (const alias of baseline.aliases) {
		const result = ledgers.get(alias.route_id)?.[alias.mode];
		assert.equal(result?.status, "redirect", alias.id);
		assert.equal(result.destination, alias.destination, alias.id);
		const to = ensure(alias.destination);
		if (alias.destination_route_id) assert.equal(to, alias.destination_route_id);
		const key = `${alias.route_id}/${alias.mode}`;
		assert.ok(!aliases.has(key), alias.id);
		aliases.set(key, to);
		relate("redirect", alias.route_id, to, alias.mode, key);
	}
	for (const row of baseline.route_ledger) {
		for (const mode of modes) {
			if (row[mode].status === "redirect") assert.ok(aliases.has(obsId(row, mode)), obsId(row, mode));
		}
	}
	const corrections = baseline.row_changes.map((change) => {
		const from = original.get(change.original_row_id);
		assert.equal(routeId(from.url_template), change.original_route_id);
		const to = change.corrected_row_id === null ? null : corrected.get(change.corrected_row_id);
		const parent = change.parent_list_row_id === null ? null : corrected.get(change.parent_list_row_id);
		assert.ok(change.corrected_row_id === null || to, change.original_row_id);
		assert.ok(change.parent_list_row_id === null || parent?.page_type === "list", change.original_row_id);
		if (change.follow_up_observation_id) assert.equal(followUps.get(change.follow_up_observation_id)?.original_row_id, from.id);
		const corrected_route_id = to ? routeId(to.url_template) : null;
		const parent_list_route_id = parent ? routeId(parent.url_template) : null;
		relate("corrected-template", change.original_route_id, corrected_route_id);
		relate("fallback-list", change.original_route_id, parent_list_route_id);
		// The published correction guide explicitly confirms these later outcomes.
		const reviewed = reviewedCorrections[change.original_row_id];
		if (reviewed) {
			for (const mode of modes) {
				observe(`correction-${from.id}/${mode}`, change.source, mode, reviewed.scope,
					reviewed.status, corrected_route_id, "row_changes", from.id, reviewed.summary,
					{ context: reviewed[mode] ?? null });
			}
		}
		return { ...change, corrected_route_id, parent_list_route_id };
	});

	const workspaces = baseline.workspaces.map(({ slug, label, tile_landings }) => {
		const id = `tile-${slug}`;
		const destinations = modeMap((mode) => ensure(tile_landings[mode], slug));
		controls.push({ id, label, workspace: slug, type: "tile", modes: modes.filter((mode) => destinations[mode]),
			destinations, parent: { label: "Your workspaces" } });
		for (const mode of modes) {
			if (destinations[mode]) observe(`${id}/${mode}`, "dom-inventory", mode, "control",
				"tile-landing-recorded", destinations[mode], "workspaces", slug, null, { control_id: id });
		}
		return { id: slug, label, tile_control_id: id };
	});
	const navParents = new Map();
	for (const nav of baseline.navigation) {
		const key = JSON.stringify([nav.workspace, nav.mode, nav.label]);
		if (!navParents.has(key)) navParents.set(key, []);
		navParents.get(key).push(nav.id);
	}
	for (const nav of baseline.navigation) {
		const destination = ensure(nav.url_template, nav.workspace);
		if (nav.route_id) assert.equal(destination, nav.route_id, nav.id);
		for (const rowId of nav.original_row_ids) assert.equal(original.get(rowId)?.url_template, nav.url_template, nav.id);
		const parents = navParents.get(JSON.stringify([nav.workspace, nav.mode, nav.parent]));
		const parent = { label: nav.parent };
		if (parents?.length === 1 && parents[0] !== nav.id) parent.control_id = parents[0];
		const type = nav.role === "link" && !destination ? "group" : nav.role;
		controls.push({ id: nav.id, workspace: nav.workspace, label: nav.label, type,
			modes: [nav.mode], destinations: modeMap((mode) => mode === nav.mode ? destination : null), parent });
		observe(nav.id, nav.source, nav.mode, "control", "navigation-observed", destination,
			"navigation", nav.id, nav.evidence, { control_id: nav.id });
	}
	for (const tab of baseline.tab_checks) {
		const route_id = ensure(tab.parent_template, tab.workspace);
		if (tab.parent_route_id) assert.equal(route_id, tab.parent_route_id);
		const destinations = modeMap((mode) => ensure(tab[mode].destination));
		controls.push({ id: tab.id, workspace: tab.workspace, label: tab.label, type: "tab",
			modes: modes.filter((mode) => tab[mode].status !== "not-recorded"), destinations, parent: { route_id } });
		for (const mode of modes) {
			observe(obsId(tab, mode), tab.source, mode, "control", tab[mode].status, route_id, "tab_checks", tab.id, null,
				{ control_id: tab.id, destination_route_id: destinations[mode] });
			relate("tab-destination", route_id, destinations[mode], mode, obsId(tab, mode));
		}
	}
	for (const panel of baseline.panels) {
		const route_id = ensure(panel.url_template, panel.workspace);
		if (panel.route_id) assert.equal(route_id, panel.route_id);
		controls.push({ id: panel.id, workspace: panel.workspace, label: panel.label, type: "panel",
			role: panel.role, modes: panel.modes, destinations: modeMap((mode) => panel.modes.includes(mode) ? route_id : null),
			parent: { label: panel.panel } });
		for (const mode of panel.modes) {
			observe(obsId(panel, mode), panel.source, mode, "control", "control-visible", route_id,
				"panels", panel.id, panel.evidence, { control_id: panel.id });
		}
	}
	for (const follow of baseline.follow_up) {
		const row = original.get(follow.original_row_id);
		const input = routeId(row.url_template);
		for (const mode of modes) {
			const evidence = follow[mode];
			const status = followUpStatuses[evidence.status];
			assert.ok(status, evidence.status);
			const viaRedirect = evidence.note === "rendered via matching redirect";
			const actual = viaRedirect ? aliases.get(`${input}/${mode}`) : input;
			const confirmed = actual && status === "subject-verified";
			const summary = [evidence.status, evidence.note].filter(Boolean).join(" · ");
			observe(obsId(follow, mode), follow.source, mode, confirmed ? "object-subject" : "page",
				viaRedirect && !actual ? "inconclusive" : status, actual ?? input, "follow_up", follow.id,
				summary, { context: evidence.context, details: { outcome: evidence.status, fixture_kind: follow.fixture_kind, fixture_scope: follow.fixture_scope } });
		}
	}
	for (const spot of baseline.spot_checks) {
		for (const mode of modes) {
			const result = spot[mode];
			const id = ensure(result.url_template);
			const qualified = spotOutcomes[spot.id]?.[mode] ?? spotOutcomes[spot.id]?.both;
			const status = qualified ?? (id ? "page-rendered" : "inconclusive");
			const scope = status.startsWith("subject-") ? "object-subject" : "page";
			observe(obsId(spot, mode), spot.source, mode, scope, status, id, "spot_checks", spot.id, result.evidence, { details: { label: spot.label, expected: spot.expected } });
			if (id) {
				const keys = [...routes.get(id).template.matchAll(/;(dateTime|logsFilter)=/g)].map((match) => match[1]);
				matrix(id, mode, keys);
			}
		}
	}
	for (const probe of baseline.managed_list_checks) {
		const row = original.get(probe.original_row_id);
		for (const context of ["primary", "demo"]) {
			const status = probe[`${context}_http_status`];
			observe(`${probe.id}/${context}`, probe.source, "managed_support", "api-list",
				`http-${status}`, routeId(row.url_template), "managed_list_checks", probe.id, null, { context, details: { http_status: status } });
		}
	}

	const forms = manifests("docs/form-discovery").map(([file, definition]) => ({ file, kind: definition.resource, definition }));
	const bindings = manifests("catalog/mappings").map(([file, definition]) => ({ file, resource_id: definition.resource, definition }));
	const snapshots = entries("docs/snapshots", "").map((file) => ({ file }));
	const resources = manifests("catalog/resources").map(([file, row]) => {
		const template = `${row.console.route_prefix}${row.console.route_pattern}`;
		const primary_route_id = assertRoute(template, file, "console.route_prefix + console.route_pattern",
			row.console.workspace, "list", row.label);
		routes.get(primary_route_id).kinds.add(row.api.kind);
		const related = corrected_rows.filter(({ kind }) => row.api.kind === kind);
		return { id: row.id, key: basename(file, ".yaml"), file, label: row.label, kind: row.api.kind, primary_route_id, definition: row,
			form_files: forms.filter(({ kind }) => kind === row.api.kind).map(({ file }) => file),
			binding_files: bindings.filter(({ resource_id }) => resource_id === row.id).map(({ file }) => file),
			review_candidates: related.filter(({ route_id }) => route_id !== primary_route_id)
				.map(({ id, route_id }) => ({ corrected_row_id: id, route_id })),
		};
	});
	const screens = manifests("catalog/routes").map(([file, row]) => {
		const workspace = row.context?.workspace ?? null;
		const primary_route_id = assertRoute(row.route.pattern, file, "route.pattern", workspace, row.screen.type, row.label);
		const detail_route_id = row.screen.detail_route
			? assertRoute(row.screen.detail_route, file, "screen.detail_route", workspace, "detail", null) : null;
		relate("screen-detail", primary_route_id, detail_route_id);
		for (const control of row.screen.controls ?? []) {
			controls.push({ id: `screen/${row.id}/${control.id}`, workspace, label: control.label, type: control.type,
				modes: [], destinations: modeMap(() => null), parent: { route_id: primary_route_id }, file });
		}
		return { id: row.id, key: basename(file, ".yaml"), file, label: row.label, primary_route_id, detail_route_id, definition: row,
			resource_id: row.screen.primary_resource ?? null,
			operations: (row.operations ?? []).map(({ type, inline, workflow }) => ({
				type, inline: inline ?? false, workflow_file: workflow ? join("catalog", workflow).replaceAll("\\", "/") : null,
			})),
		};
	});
	const workflows = manifests("catalog/workflows").map(([file, row]) => ({
		id: row.id, file, key: file.slice("catalog/workflows/".length, -".yaml".length), label: row.label,
		resource_ids: [row.resource].flat(), operation: row.operation, confidence: row.metadata?.confidence ?? null,
		parameters: row.params ?? {}, preconditions: row.preconditions ?? [], postconditions: row.postconditions ?? [],
		metadata: row.metadata ?? {}, definition: row,
	}));
	const navigationFile = "catalog/navigation/console-tree.yaml";
	function visit(nodes, parents = [], workspace = null) {
		for (const node of nodes) {
			const path = [...parents, node.id];
			const id = `tree/${path.join("/")}`;
			const scope = workspace ?? node.id;
			const target = node.route?.startsWith("/web/")
				? assertRoute(node.route, navigationFile, path.join("/"), scope, null, node.label) : null;
			const route_prefix = node.route_prefix ?? null;
			controls.push({ id, workspace: scope, label: node.label, type: node.type ?? (target ? "link" : "group"),
				modes: [], destinations: modeMap(() => target), route_prefix,
				parent: parents.length ? { control_id: `tree/${parents.join("/")}` } : {},
				file: navigationFile, screen_file: node.route_file ? `catalog/${node.route_file}` : null,
				menu_path: node.menu_path ?? null, note: node.note ?? null,
				source_destination: node.route ?? null });
			visit(node.children ?? [], path, scope);
		}
	}
	visit(readYaml(navigationFile).tree);

	// The initial union is frozen at the end of the legacy import. Extra observed
	// destinations can contribute routes independently of this pinned crosswalk.
	const pinnedTemplates = new Set([
		...baseline.original_rows.map(({ url_template }) => url_template),
		...baseline.corrected_rows.map(({ url_template }) => url_template),
		...baseline.route_ledger.map(({ url_template }) => url_template),
		...[...routes.values()].filter(({ assertions }) => assertions.length).map(({ template }) => template),
	]);
	for (const [file, receipt] of datedReceipts()) {
		sources.push({ ...receipt.source, locator: file });
		for (const entry of receipt.observations) {
			const route_id = ensure(entry.template, null, entry.page_type ?? null);
			const destination_route_id = ensure(entry.destination);
			if (entry.kind) routes.get(route_id).kinds.add(entry.kind);
			if (entry.scope === "object-subject") routes.get(route_id).object_view = true;
			if (entry.matrix) matrix(route_id, entry.mode, entry.matrix);
			observe(entry.id, receipt.source.id, entry.mode, entry.scope, entry.status, route_id,
				file, entry.id, entry.summary, { context: entry.context, destination_route_id });
			if (entry.status === "redirect") relate("redirect", route_id, destination_route_id, entry.mode, entry.id);
		}
		for (const entry of receipt.controls ?? []) {
			if (entry.popup) assert.ok(routes.has(routeId(entry.parent_template)), entry.id);
			const route_id = ensure(entry.parent_template, entry.workspace);
			const destination_route_id = ensure(entry.destination, entry.workspace);
			const id = `${entry.id}/control`;
			controls.push({ id, workspace: entry.workspace, label: entry.label, type: entry.type, modes: [entry.mode],
				destinations: modeMap((mode) => mode === entry.mode ? destination_route_id : null),
				parent: { label: entry.parent_label, route_id },
				...(entry.popup ? { popup: entry.popup } : {}) });
			observe(entry.id, receipt.source.id, entry.mode, "control", entry.status, route_id ?? destination_route_id,
				file, entry.id, entry.summary, { control_id: id, destination_route_id, context: entry.context });
			if (entry.type === "tab") relate("tab-destination", route_id, destination_route_id, entry.mode, entry.id);
		}
	}
	for (const ctrl of controls) {
		for (const id of new Set(Object.values(ctrl.destinations))) {
			if (id) routes.get(id).labels.add(ctrl.label);
		}
	}
	for (const route of routes.values()) {
		const { path, overlay, kind: overlayKind, matrix: state } = routeParts(route.template);
		const page = routes.get(routeId(path));
		if (overlay) {
			route.page_types.add("config");
			route.kinds.add(overlayKind);
			relate("overlay-on", route.id, page?.id ?? null);
		} else if (state && page) {
			relate("matrix-state-of", route.id, page.id);
			for (const type of page.page_types) route.page_types.add(type);
			for (const kind of page.kinds) route.kinds.add(kind);
		}
		if (route.object_view && !overlay && !route.page_types.has("detail") &&
			(route.page_types.has("monitoring") || route.page_types.has("logs"))) {
			for (const kind of route.kinds) {
				for (const row of corrected_rows) {
					if (route.workspace === row.workspace && row.kind === kind && row.page_type === "list"
						&& routes.get(row.route_id).template.includes("/namespaces/{ns}/") === path.includes("/namespaces/{ns}/")) {
						relate("monitoring-list-candidate", route.id, row.route_id);
					}
				}
			}
		}
	}
	const byRoute = Map.groupBy(observations.filter(({ route_id }) => route_id), ({ route_id }) => route_id);
	const correctionsByRoute = Map.groupBy(corrections, ({ original_route_id }) => original_route_id);
	for (const resource of resources) {
		const related = [...relationships.values()].filter((rel) => rel.to === resource.primary_route_id && rel.type === "overlay-on");
		resource.route_links = [
			{ route_id: resource.primary_route_id, relation: "primary" },
			...screens.filter((screen) => screen.resource_id === resource.id && screen.detail_route_id)
				.map((screen) => ({ route_id: screen.detail_route_id, relation: "historical-screen-detail" })),
			...related.filter((rel) => routeParts(routes.get(rel.from).template).kind === resource.kind)
				.map((rel) => ({ route_id: rel.from, relation: "overlay-on-primary" })),
		];
	}
	const orderedRoutes = [...routes.values()].map((route) => ({
		...route, labels: [...route.labels].sort(), kinds: [...route.kinds].sort(), page_types: [...route.page_types].sort(),
		matrix: modeMap((mode) => [...route.matrix].filter(([, supported]) => supported.has(mode)).map(([key]) => key).sort()),
		evidence: modeMap((mode) => summarize(route, byRoute.get(route.id) ?? [], correctionsByRoute.get(route.id) ?? [], mode)),
	})).sort((a, b) => a.template < b.template ? -1 : Number(a.template !== b.template));

	const catalog = {
		$schema: "./catalog.schema.json", schema_version: version, inventory_date: baseline.inventory_date,
		provenance, console_bases: baseline.console_bases, sources, workspaces, controls, routes: orderedRoutes,
		original_rows, corrected_rows, corrections, list_only_scopes: baseline.list_only_scopes, observations,
		relationships: [...relationships.values()], resources, screens, workflows, forms, bindings, snapshots,
		pinned_template_count: pinnedTemplates.size,
		source_exceptions: [{ resource_id: "api-token", reason: "Standalone hand-authored workflow; no legacy resource manifest." }],
	};
	validateCatalog(catalog);
	validateCrosswalk(baseline, catalog);
	return catalog;
}

function datedReceipts() {
	const schema = json("schemas/catalog-observation.schema.json");
	const popup = json("schemas/popup.schema.json");
	return entries("evidence/observations", ".json").map((file) => {
		const receipt = json(file);
		schemaCheck(receipt, schema, [popup]);
		assert.equal(basename(file).slice(0, 10), receipt.source.date, file);
		return [file, receipt];
	});
}

function validateCatalog(catalog) {
	schemaCheck(catalog, catalogSchema());
	const resolutions = Object.fromEntries(["routes", "sources", "controls", "workspaces", "observations", "resources",
		"screens", "workflows", "relationships"].map((key) => [key, checkedIndex(catalog[key], "id", key)]));
	const fileSets = Object.fromEntries(["workflows", "forms", "screens", "bindings"].map((key) =>
		[key, checkedIndex(catalog[key], "file", key)]));
	function reference(collection, id) {
		if (id !== null && id !== undefined) assert.ok(resolutions[collection].has(id), `Unknown ${collection} reference: ${id}`);
	}
	for (const route of catalog.routes) reference("workspaces", route.workspace);
	for (const control of catalog.controls) {
		reference("workspaces", control.workspace);
		reference("controls", control.parent.control_id);
		reference("routes", control.parent.route_id);
		for (const id of Object.values(control.destinations)) reference("routes", id);
		if (control.screen_file) assert.ok(fileSets.screens.has(control.screen_file));
	}
	for (const workspace of catalog.workspaces) reference("controls", workspace.tile_control_id);
	for (const related of catalog.relationships) {
		reference("routes", related.from);
		reference("routes", related.to);
		for (const id of related.evidence_ids) reference("observations", id);
	}
	for (const item of catalog.observations) {
		reference("routes", item.route_id);
		reference("routes", item.destination_route_id);
		reference("sources", item.source);
		reference("controls", item.control_id);
		assert.ok(item.status !== "subject-verified" || item.scope === "object-subject", item.id);
	}
	for (const screen of catalog.screens) {
		reference("resources", screen.resource_id);
		for (const { workflow_file } of screen.operations) if (workflow_file) assert.ok(fileSets.workflows.has(workflow_file), workflow_file);
	}
	for (const workflow of catalog.workflows) {
		for (const resource of workflow.resource_ids) {
			if (!catalog.source_exceptions.some(({ resource_id }) => resource_id === resource)) reference("resources", resource);
		}
	}
	for (const resource of catalog.resources) {
		reference("routes", resource.primary_route_id);
		for (const link of resource.route_links) reference("routes", link.route_id);
		for (const candidate of resource.review_candidates) reference("routes", candidate.route_id);
		for (const file of resource.form_files) assert.ok(fileSets.forms.has(file), file);
		for (const file of resource.binding_files) assert.ok(fileSets.bindings.has(file), file);
	}
}


function validateCrosswalk(baseline, catalog) {
	const routes = checkedIndex(catalog.routes, "id", "template route");
	const resources = checkedIndex(catalog.resources, "id", "legacy resource");
		const ledger = checkedIndex(baseline.route_ledger, "url_template", "ledger template");
	const original = Map.groupBy(baseline.original_rows, ({ url_template }) => url_template);
	const corrected = Map.groupBy(baseline.corrected_rows, ({ url_template }) => url_template);
	const rowIds = (index, template) => (index.get(template) ?? []).map(({ id }) => id);
	function match(saved) {
		const template = saved.url_template;
		assert.equal(ledger.get(template)?.id ?? null, saved.route_id);
		assert.deepEqual(rowIds(original, template), saved.original_row_ids);
		assert.deepEqual(rowIds(corrected, template), saved.corrected_row_ids);
	}
	// The join is historical. Later manifest changes retain their own current assertions.
	const crosswalk = baseline.console_crosswalk;
	assert.equal(crosswalk.revision, catalog.provenance.console_revision);
	for (const item of crosswalk.resources) {
		match(item.match);
		const resource = resources.get(item.console_id);
		if (resource && routes.get(resource.primary_route_id)?.template === item.match.url_template) {
			assert.deepEqual(resource.review_candidates.map(({ corrected_row_id }) => corrected_row_id),
				item.same_kind_corrected_row_ids.filter((id) => !item.match.corrected_row_ids.includes(id)));
		}
	}
	for (const item of crosswalk.routes) {
		match(item.primary_match);
		if (item.detail_match) match(item.detail_match);
	}
	for (const item of crosswalk.navigation) {
		if (item.match) match(item.match);
	}
}

const ledgerStatuses = {
	"rendered-content": "page-rendered", "workspace-home": "page-rendered", "redirect": "redirect",
	"object-view-verified": "subject-verified", "drawer-closed-on-landing": "subject-unconfirmed",
	"drawer-without-verified-subject": "subject-unconfirmed", "feature-unavailable": "unavailable",
	"page-not-found": "unavailable", "fixture-unavailable": "fixture-unavailable", "outside-survey": "untested",
};
const followUpStatuses = {
	"read-only-object-view-verified": "subject-verified", "object-destination-verified": "subject-verified",
	"no-compatible-fixture-found": "fixture-unavailable", "page-not-found-with-compatible-fixture": "unavailable",
	"drawer-subject-unconfirmed": "subject-unconfirmed", "redirect-without-confirmed-subject": "subject-unconfirmed",
	"route-rendered-without-confirmed-subject": "subject-unconfirmed", "outside-follow-up": "untested",
	"browser-landing-inconclusive": "inconclusive", "managed-list-api-denial-confirmed": "inconclusive",
	"kb-namespace-overlay-review": "inconclusive",
};
const reviewedCorrections = {
	371: { scope: "page", status: "page-rendered", summary: "Fresh check landed on the NFV Services list." },
	398: { scope: "object-subject", status: "subject-verified", direct: "primary", managed_support: "demo",
		summary: "Read-only drawer matched the Certified Hardware subject in shared." },
	399: { scope: "page", status: "page-rendered", summary: "Fresh check landed on the Cloud Credentials list." },
	400: { scope: "object-subject", status: "subject-verified", summary: "Read-only Cloud Credentials drawer matched its subject." },
	450: { scope: "page", status: "page-rendered", summary: "Fresh check landed on the Root CA Certificates list." },
};


// The baseline prose specifies the matched subjects for these exact outcomes.
const spotOutcomes = {
	"spot-9fc3e02ae2cd46617d5a": { both: "subject-verified" },
	"spot-c3723c7c469687a9ea77": { both: "subject-verified" },
	"spot-46e5e8fd34e611149036": { direct: "page-rendered", managed_support: "subject-unconfirmed" },
	"spot-2eda48a6232c00b89122": { both: "subject-verified" },
	"spot-bf01de973a73149000ca": { both: "subject-verified" },
	"spot-6155c903b9ba6e76fa75": { both: "subject-verified" },
};
