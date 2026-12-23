import { createHash } from "node:crypto";

export const modes = ["direct", "managed_support"];
export const normalize = (template) => template.replaceAll("{namespace}", "{ns}");
export const sha256 = (value) => createHash("sha256").update(value).digest("hex");
export const identify = (prefix, ...values) => `${prefix}-${sha256(JSON.stringify(values)).slice(0, 20)}`;
export const workspaceOf = (template) => /^\/web\/workspaces\/([^/;]+)/.exec(template)?.[1] ?? null;

export function routeParts(template) {
	const match = /^(?<path>\/web\/[A-Za-z0-9_./{}-]+)(?<overlay>\(overlay:object-editor;mode=view;name=\{name\};namespace[=](?<object_namespace>\{ns\}|[A-Za-z0-9_-]+);objectType=(?<kind>[A-Za-z0-9_-]+)\))?(?<matrix>(?:;[A-Za-z]+=(?:[A-Za-z0-9_,]+|\{filters\}))*)$/.exec(template);
	if (!match || match[0] !== template || match.groups.path.split("/").slice(1, -1).some((part) => !part)
		|| /(?:^|\/)\.{1,2}(?:\/|$)/.test(match.groups.path)
		|| /[{}]/.test(match.groups.path.replaceAll("{ns}", "").replaceAll("{name}", ""))) {
		throw new Error(`Unsupported Console route template: ${template}`);
	}
	return match.groups;
}

function pathBinding(value, parameter) {
	if (!value) return { type: "absent" };
	return value === "{ns}" ? { type: "parameter", parameter } : { type: "fixed", value };
}

export function templateBindings(parts) {
	const pageScope = /\/namespaces\/([^/]+)/.exec(parts.path)?.[1];
	return {
		page_namespace: pathBinding(pageScope, "namespace"),
		object_namespace: pathBinding(parts.object_namespace, "object_namespace"),
		object_name: parts.overlay || parts.path.includes("{name}") ? { type: "parameter", parameter: "name" } : { type: "absent" },
		object_kind: parts.kind ?? null,
	};
}

export function summarize(route, observations, corrections, mode) {
	const entries = observations.filter((entry) => entry.mode === mode);
	const landings = entries.filter(({ scope }) => scope === "page" || scope === "object-subject");
	const statuses = new Set(landings.map(({ status }) => status));
	const subject = statuses.has("subject-verified");
	const success = subject || statuses.has("page-rendered");
	const failed = ["redirect", "unavailable", "subject-unconfirmed"].some((status) => statuses.has(status));
	const redirectTargets = new Set(landings.filter(({ status }) => status === "redirect")
		.map(({ destination_route_id }) => destination_route_id));
	let status = "untested";
	if (corrections.some(({ disposition }) => disposition === "withheld")) status = "withheld";
	else if (corrections.some(({ disposition }) => disposition === "removed")) status = "removed";
	else if ((success && failed) || redirectTargets.size > 1) status = "conflicting";
	else if (subject) status = "subject-verified";
	else if (statuses.has("redirect")) status = "redirect";
	else if (statuses.has("subject-unconfirmed")) status = "subject-unconfirmed";
	else if (statuses.has("page-rendered")) status = route.object_view ? "page-rendered-subject-untested" : "page-rendered";
	else if (statuses.has("unavailable")) status = "unavailable";
	else if (statuses.has("fixture-unavailable")) status = "fixture-unavailable";
	else if (statuses.has("inconclusive")) status = "inconclusive";
	return { status, observation_ids: entries.map(({ id }) => id) };
}
