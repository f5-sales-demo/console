import { modes, routeParts } from "./console-link-model.mjs";

const hostSuffix = ".console.ves.volterra.io";
const sameLabel = (actual, expected) => actual.toLowerCase() === expected.toLowerCase();
const selectedModes = (mode) => {
	if (mode === undefined) return modes;
	if (!modes.includes(mode)) throw new TypeError(`Unknown access mode: ${mode}`);
	return [mode];
};

export function lookup(catalog, query = {}) {
	const access = selectedModes(query.mode);
	const byRoute = new Map(catalog.routes.map((route) => [route.id, route]));
	const byObservation = new Map(catalog.observations.map((entry) => [entry.id, entry]));
	const byControl = Map.groupBy(catalog.observations.filter(({ control_id }) => control_id), ({ control_id }) => control_id);
	const routeControls = new Map();
	const samePage = [];
	for (const control of catalog.controls) {
		if (query.workspace && control.workspace !== query.workspace) continue;
		if (query.label && !sameLabel(control.label, query.label)) continue;
		if (control.modes.length && !access.some((mode) => control.modes.includes(mode))) continue;
		const destinations = new Set(access.map((mode) => control.destinations[mode]).filter(Boolean));
		for (const id of destinations) {
			if (!routeControls.has(id)) routeControls.set(id, []);
			routeControls.get(id).push(control);
		}
		if (query.label && !query.route_id && !query.kind && !query.page_type && !destinations.size) {
			const evidence = {};
			for (const mode of access) {
				const observations = (byControl.get(control.id) ?? []).filter((entry) => entry.mode === mode);
				evidence[mode] = { status: observations.find(({ status }) => status !== "not-recorded")?.status ?? "untested", observations };
			}
			samePage.push({ workspace: control.workspace, route: null, control, evidence, fallback: null });
		}
	}
	const matches = [];
	for (const route of catalog.routes) {
		if (query.route_id && route.id !== query.route_id) continue;
		if (query.workspace && route.workspace !== query.workspace) continue;
		if (query.kind && !route.kinds.includes(query.kind)) continue;
		if (query.page_type && !route.page_types.includes(query.page_type)) continue;
		const controls = routeControls.get(route.id) ?? [];
		if (query.label && !controls.length && !route.assertions.some(({ label }) => label && sameLabel(label, query.label))) continue;
		const evidence = {};
		for (const mode of access) {
			const { status, observation_ids } = route.evidence[mode];
			evidence[mode] = { status, observations: observation_ids.map((id) => byObservation.get(id)) };
		}
		const fallbacks = catalog.relationships.filter(({ from, type }) => from === route.id && type === "fallback-list");
		const fallback = fallbacks.length === 1 ? byRoute.get(fallbacks[0].to) : null;
		matches.push({ workspace: route.workspace, route, controls, evidence, fallback });
	}
	return [...matches, ...samePage];
}

function tenantLabel(value, field) {
	if (typeof value !== "string" || value.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)
		|| value.trim() !== value) throw new TypeError(`Invalid ${field} DNS label`);
	return value;
}

function encodeValue(value) {
	return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function segment(value, field) {
	if (typeof value !== "string" || !value.length || value.length > 253 || value.trim() !== value
		|| /[\/\\%\x00-\x1f\x7f]/.test(value) || value === "." || value === "..") {
		throw new TypeError(`Invalid ${field} path value`);
	}
	return encodeValue(value);
}

function timeValue(time) {
	if (!time || !Number.isSafeInteger(time.seconds) || time.seconds <= 0 ||
		(time.end !== undefined && (!Number.isSafeInteger(time.end) || time.end < 0))) {
		throw new TypeError("time requires positive integer seconds and an optional nonnegative Unix timestamp");
	}
	return time.end === undefined ? String(time.seconds) : `${time.seconds},${time.end}`;
}

function filterValue(filters) {
	if (!Array.isArray(filters) || !filters.length) throw new TypeError("filters must be a nonempty array");
	const encoded = filters.map((filter) => {
		if (!filter || typeof filter.key !== "string" || !/^[A-Za-z0-9_.-]+$/.test(filter.key) ||
			filter.operator !== "In" || !Array.isArray(filter.values) || !filter.values.length ||
			filter.values.some((value) => typeof value !== "string" || !value.length)) {
			throw new TypeError("Each filter requires a key, In operator, and nonempty string values");
		}
		return `%7B%22values%22:%5B${filter.values.map((value) => encodeValue(JSON.stringify(value))).join(",")}`
			+ `%5D,%22key%22:${encodeValue(JSON.stringify(filter.key))},%22operator%22:%22In%22%7D`;
	});
	return `%5B${encoded.join(",")}%5D`;
}

export function renderRoute(route, input) {
	const [mode] = selectedModes(input.mode ?? "direct");
	const host = tenantLabel(input.tenant, "tenant");
	const base = mode === "managed_support"
		? `https://${tenantLabel(input.support_tenant, "support_tenant")}${hostSuffix}/managed_tenant/${host}`
		: `https://${host}${hostSuffix}`;
	const { path, overlay, object_namespace, matrix } = routeParts(route.template);
	const fill = (template, namespaceField) => template.replace(/\{(ns|name)\}/g,
		(_placeholder, key) => key === "ns" ? segment(input[namespaceField], namespaceField) : segment(input.name, "name"));
	if (overlay && object_namespace !== "{ns}" && input.object_namespace !== undefined && input.object_namespace !== object_namespace) {
		throw new TypeError(`This route requires ${object_namespace} as the object namespace`);
	}
	const current = new Map([...matrix.matchAll(/;([A-Za-z]+)=([^;]+)/g)].map(([, key, value]) => [key, value]));
	const supported = route.matrix[mode];
	const optional = {
		dateTime: input.time === undefined ? undefined : timeValue(input.time),
		logsFilter: input.filters === undefined ? undefined : filterValue(input.filters),
	};
	for (const [key, value] of Object.entries(optional)) {
		if (value !== undefined) {
			if (!supported.includes(key)) throw new TypeError(`${key} is unavailable for this route and access mode`);
			current.set(key, value);
		}
	}
	if (current.get("logsFilter") === "{filters}") throw new TypeError("This template requires filters");
	const ordered = ["dateTime", "logsFilter", ...[...current.keys()].filter((key) => !["dateTime", "logsFilter"].includes(key))];
	const state = ordered.filter((key) => current.has(key)).map((key) => `;${key}=${current.get(key)}`).join("");
	return base + fill(path, "namespace") + (overlay ? fill(overlay, "object_namespace") : "") + state;
}

export function verifiedLink(result, input) {
	const mode = input.mode ?? "direct";
	const status = result.evidence[mode]?.status;
	const accepted = result.route?.object_view ? "subject-verified" : "page-rendered";
	if (!result.route || status !== accepted) return null;
	return renderRoute(result.route, input);
}
