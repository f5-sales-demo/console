import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { modes, sha256 } from "./console-link-model.mjs";
import { writeSqlite } from "./catalog-sqlite.mjs";
import { buildCatalog, root, version } from "./unified-catalog.mjs";

const toJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

function workspaceGuide(catalog) {
	const routes = new Map(catalog.routes.map((route) => [route.id, route]));
	const controls = new Map(catalog.controls.map((control) => [control.id, control]));
	const lines = [
		"# Console workspace guide", "",
		`Catalog ${catalog.schema_version}. Pinned inventory ${catalog.inventory_date}.`, "",
		"The counts include historical templates and controls. Use the JSON or SQLite index to check mode and subject evidence.", "",
		"| Workspace | Key | Routes | Controls | Direct tile | Managed support tile |",
		"| --- | --- | ---: | ---: | --- | --- |",
	];
	for (const workspace of catalog.workspaces) {
		const routeCount = catalog.routes.filter(({ workspace: scope }) => scope === workspace.id).length;
		const controlCount = catalog.controls.filter(({ workspace: scope }) => scope === workspace.id).length;
		const tile = controls.get(workspace.tile_control_id);
		const landings = modes.map((mode) => {
			const route = routes.get(tile.destinations[mode]);
			return route ? `\`${route.template}\`` : "Unrecorded";
		});
		lines.push(`| ${workspace.label} | \`${workspace.id}\` | ${routeCount} | ${controlCount} | ${landings.join(" | ")} |`);
	}
	lines.push("");
	return lines.join("\n");
}

export function buildRelease(output, revision) {
	const path = resolve(output);
	if (existsSync(path)) throw new Error(`Output path already exists: ${path}`);
	if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Expected a full Console commit SHA");
	const catalog = buildCatalog(revision);
	mkdirSync(dirname(path), { recursive: true });
	const temporary = mkdtempSync(join(dirname(path), ".console-build-"));
	try {
		const artifacts = ["catalog.json", "catalog.schema.json", "catalog.sqlite", "workspaces.md"];
		writeFileSync(join(temporary, "catalog.json"), toJson(catalog));
		copyFileSync(join(root, "schemas/unified-catalog.schema.json"), join(temporary, "catalog.schema.json"));
		const sqlite = writeSqlite(catalog, join(temporary, "catalog.sqlite"));
		writeFileSync(join(temporary, "workspaces.md"), workspaceGuide(catalog));
		const files = Object.fromEntries(artifacts.map((file) => {
			const content = readFileSync(join(temporary, file));
			return [file, { bytes: content.length, sha256: sha256(content) }];
		}));
		const manifest = {
			version,
			console_source: { repository: "f5-sales-demo/console", revision },
			imported_source: catalog.provenance,
			upstream_sources: catalog.sources,
			runtime: { node: process.versions.node, sqlite },
			pinned_templates: catalog.pinned_template_count,
			counts: Object.fromEntries(Object.entries(catalog).filter(([, value]) => Array.isArray(value))
				.map(([key, value]) => [key, value.length])),
			files,
		};
		writeFileSync(join(temporary, "manifest.json"), toJson(manifest));
		renameSync(temporary, path);
	} finally {
		rmSync(temporary, { recursive: true, force: true });
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		if (process.argv.length !== 3) throw new Error("Usage: npm run catalog:build -- <new-output-directory>");
		const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
		if (git("status", "--porcelain", "--untracked-files=all", "--", "catalog", "docs/form-discovery",
			"docs/snapshots", "evidence", "vendor/console-links", "tools", "schemas", "package.json", "package-lock.json")) {
			throw new Error("Commit the catalog build inputs before building a release");
		}
		buildRelease(process.argv[2], git("rev-parse", "HEAD"));
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
