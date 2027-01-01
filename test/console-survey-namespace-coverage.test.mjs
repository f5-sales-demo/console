import assert from "node:assert/strict";
import { test } from "node:test";
import { sha256 } from "../tools/console-link-model.mjs";
import { validateSurveyCoverage } from "../tools/validate-survey-coverage.mjs";

function fixture() {
	const id = `route-${"a".repeat(20)}`;
	const catalogue = Buffer.from(JSON.stringify({ routes: [{ id, template: "/web/home" }] }));
	const counts = { total: 1, outcomes: { "page-rendered": 1 }, primaryEvidenceGaps: 0, replayConflicts: 0 };
	const empty = { ...counts, total: 0, outcomes: {} };
	const routeMode = { tenantAndFixed: counts, expandedNamespaces: empty };
	const legacy = { historicalCount: 1, matchedCount: 1, historicalGaps: 0, priorGapsOnMatchedRoutes: 0, currentGapsOnMatchedRoutes: 0 };
	return {
		catalogue,
		report: {
			issue: 697,
			publishedCatalogue: { revision: "a".repeat(40), sha256: sha256(catalogue) },
			surveySources: ["b".repeat(40)],
			plannedSeedVisits: 2,
			recordedScopes: 2,
			abstractedUnmatchedTemplates: 0,
			legacyBaseline: { direct: legacy, managed_support: legacy },
			scopeSummary: { direct: { namespaces: 0, ...counts }, managed_support: { namespaces: 0, ...counts } },
			routes: [{ id, publishedTemplate: "/web/home", modes: { direct: routeMode, managed_support: routeMode } }],
		},
	};
}

test("validates coverage against the verified catalogue", () => {
	const { report, catalogue } = fixture();
	validateSurveyCoverage(report, catalogue);
	report.routes[0].publishedTemplate = "/web/private-fixture";
	assert.throws(() => validateSurveyCoverage(report, catalogue), /outside the verified catalogue/);
});

test("rejects extra discovery fields and inaccurate totals", () => {
	const { report, catalogue } = fixture();
	report.routes[0].modes.direct.tenantAndFixed.total += 1;
	assert.throws(() => validateSurveyCoverage(report, catalogue), /Outcome totals disagree/);
	report.routes[0].modes.direct.tenantAndFixed.total -= 1;
	report.routes.push({ id: "discovery-001", modes: report.routes[0].modes, privatePath: "/web/private-fixture" });
	assert.throws(() => validateSurveyCoverage(report, catalogue), /additionalProperties/);
});

test("rejects planned seed counts below the visits required by the verified catalogue", () => {
	const { report, catalogue } = fixture();
	report.plannedSeedVisits = 1;
	assert.throws(() => validateSurveyCoverage(report, catalogue), /Planned seed visits omit published routes/);
});
