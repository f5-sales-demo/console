#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { sha256 } from "./console-link-model.mjs";

const schema = JSON.parse(readFileSync(new URL("../schemas/console-survey-namespace-coverage.schema.json", import.meta.url)));
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
const modes = ["direct", "managed_support"];

function validateCounts(counts) {
	assert.equal(Object.values(counts.outcomes).reduce((sum, n) => sum + n, 0), counts.total, "Outcome totals disagree");
	assert.ok(counts.primaryEvidenceGaps <= counts.total, "Primary gaps exceed recorded visits");
	assert.ok(counts.replayConflicts <= counts.total, "Replay conflicts exceed recorded visits");
}

export function validateSurveyCoverage(report, catalogueBytes) {
	assert.ok(validate(report), JSON.stringify(validate.errors?.map(({ instancePath, keyword }) => ({ instancePath, keyword }))));
	assert.equal(sha256(catalogueBytes), report.publishedCatalogue.sha256, "Catalogue digest mismatch");
	const catalogue = JSON.parse(catalogueBytes);
	const templates = new Map(catalogue.routes.map(({ id, template }) => [id, template]));
	const seen = new Set();
	let discoveries = 0;
	let publishedSeedVisits = 0;
	for (const route of report.routes) {
		assert.ok(!seen.has(route.id), "Duplicate route ID");
		seen.add(route.id);
		if (route.publishedTemplate) {
			assert.ok(templates.get(route.id) === route.publishedTemplate, "Route template is outside the verified catalogue");
		} else {
			discoveries++;
			assert.equal(route.id, `discovery-${String(discoveries).padStart(3, "0")}`);
		}
		for (const mode of modes) {
			const { tenantAndFixed, expandedNamespaces } = route.modes[mode];
			validateCounts(tenantAndFixed);
			validateCounts(expandedNamespaces);
			if (route.publishedTemplate) {
				const scoped = route.publishedTemplate.includes("/namespaces/{ns}");
				assert.equal(tenantAndFixed.total, scoped ? 0 : 1, "Published tenant-wide coverage disagrees");
				assert.equal(expandedNamespaces.total, scoped ? report.scopeSummary[mode].namespaces : 0,
					"Published namespace coverage disagrees");
				publishedSeedVisits += tenantAndFixed.total + expandedNamespaces.total;
			}
		}
	}
	assert.equal(discoveries, report.abstractedUnmatchedTemplates);
	assert.ok([...templates.keys()].every(id => seen.has(id)), "Published route is missing from the report");
	assert.equal(report.recordedScopes, modes.reduce((n, mode) => n + 1 + report.scopeSummary[mode].namespaces, 0));
	assert.ok(report.plannedSeedVisits >= publishedSeedVisits, "Planned seed visits omit published routes");
	assert.ok(report.plannedSeedVisits <= modes.reduce((n, mode) => n + report.scopeSummary[mode].total, 0),
		"Planned seed visits exceed recorded outcomes");
	for (const mode of modes) {
		const expected = report.scopeSummary[mode];
		validateCounts(expected);
		const groups = report.routes.flatMap(route => Object.values(route.modes[mode]));
		for (const key of ["total", "primaryEvidenceGaps", "replayConflicts"]) {
			assert.equal(groups.reduce((n, group) => n + group[key], 0), expected[key], "Mode total disagrees");
		}
		for (const outcome of new Set(groups.flatMap(group => Object.keys(group.outcomes)))) {
			assert.equal(groups.reduce((n, group) => n + (group.outcomes[outcome] ?? 0), 0), expected.outcomes[outcome]);
		}
		const legacy = report.legacyBaseline[mode];
		assert.ok(legacy.matchedCount <= legacy.historicalCount);
		assert.ok(legacy.historicalGaps <= legacy.historicalCount);
		assert.ok(legacy.priorGapsOnMatchedRoutes <= legacy.historicalGaps);
		assert.ok(legacy.priorGapsOnMatchedRoutes <= legacy.matchedCount);
		assert.ok(legacy.currentGapsOnMatchedRoutes <= legacy.matchedCount);
	}
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
	try {
		if (process.argv.length !== 4) throw new Error("Usage: node tools/validate-survey-coverage.mjs REPORT CATALOGUE");
		validateSurveyCoverage(JSON.parse(readFileSync(process.argv[2])), readFileSync(process.argv[3]));
		console.log("Namespace coverage and catalogue references verified");
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
