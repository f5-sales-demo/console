import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { lookup, verifiedLink } from "./console-links.mjs";

try {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: Object.fromEntries(["workspace", "label", "kind", "page-type", "mode", "route-id", "values"]
			.map((name) => [name, { type: "string" }])),
	});
	if (positionals.length !== 1) {
		throw new Error("Usage: npm run catalog:lookup -- <catalog.json> [--workspace SLUG] [--label LABEL] [--kind KIND] [--page-type TYPE] [--mode MODE] [--route-id ID] [--values FILE]");
	}
	const catalog = JSON.parse(readFileSync(positionals[0], "utf8"));
	const results = lookup(catalog, { ...values, page_type: values["page-type"], route_id: values["route-id"] });
	if (values.values) {
		if (!values.mode || !values["route-id"]) throw new Error("--values requires --mode and --route-id");
		const supplied = JSON.parse(readFileSync(values.values, "utf8"));
		for (const result of results) result.url = verifiedLink(result, { ...supplied, mode: values.mode });
	}
	console.log(JSON.stringify(results, null, 2));
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
