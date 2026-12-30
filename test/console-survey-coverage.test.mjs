import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { buildCatalog } from '../tools/unified-catalog.mjs';

const readJSON = (relativePath) => JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8'));
const report = readJSON('../evidence/coverage/2026-12-30-console-survey.json');
const schema = readJSON('../schemas/console-survey-coverage.schema.json');
const modes = ['direct', 'managed_support'];
const full = (visit) => visit?.interactions === 'complete' && visit?.responses === 'complete';

test('validates the public route-by-mode coverage report', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  assert.ok(validate(report), JSON.stringify(validate.errors));
  const ids = new Set(report.routes.map((row) => row.id));
  assert.equal(ids.size, report.routes.length);
  const publicTemplates = new Map(
    buildCatalog(report.publishedCatalogue.revision).routes.map((row) => [row.id, row.template]),
  );
  const discoveries = [];
  for (const row of report.routes) {
    if (row.publishedTemplate) assert.equal(row.publishedTemplate, publicTemplates.get(row.id));
    else discoveries.push(row.id);
    for (const mode of modes) {
      for (const visit of [row[mode].initial, row[mode].independentReplay, row[mode].discovery]) {
        const destinationId = visit?.destinationId;
        if (destinationId && destinationId !== 'not-in-report') assert.ok(ids.has(destinationId));
      }
    }
  }
  assert.equal(report.publishedTemplates, report.routes.length - discoveries.length);
  assert.equal(report.discoveredTemplates, discoveries.length);
  assert.deepEqual(
    discoveries,
    discoveries.map((_, index) => `discovery-${String(index + 1).padStart(3, '0')}`),
  );
});

test('keeps initial outcomes, replay conflicts, and evidence quality distinct', () => {
  for (const mode of modes) {
    const totals = {
      primaryOutcomes: {},
      checkpointPrimaryEvidenceGaps: 0,
      primaryEvidenceGaps: 0,
      sameScopedLandingCorroboratedByDiscovery: 0,
      replayConflicts: 0,
      independentManagedReopens: 0,
    };
    for (const row of report.routes) {
      const result = row[mode];
      assert.ok(result.initial, 'The report reconciles each route in both access modes');
      const { initial, independentReplay, discovery, source } = result;
      const outcome = initial.outcome;
      totals.primaryOutcomes[outcome] = (totals.primaryOutcomes[outcome] ?? 0) + 1;
      const gap =
        [initial.outcome, independentReplay?.outcome].some(
          (value) => value === 'inconclusive' || value === 'rate-limited',
        ) ||
        initial.interactions === 'pending' ||
        initial.responses === 'gap' ||
        independentReplay?.responses === 'gap' ||
        result.retryScheduled;
      assert.equal(result.primaryEvidenceGap, gap);
      if (gap) totals.primaryEvidenceGaps++;
      if (gap && source === 'checkpoint') totals.checkpointPrimaryEvidenceGaps++;
      if (result.replayConflict) totals.replayConflicts++;
      if (result.sameScopedLandingCorroboratedByDiscovery) {
        assert.ok(gap && !result.replayConflict && !result.retryScheduled);
        assert.equal(initial.interactions, 'pending');
        assert.ok(full(independentReplay) && full(discovery));
        assert.ok([initial, independentReplay, discovery].every((visit) => visit.outcome === 'page-rendered'));
        totals.sameScopedLandingCorroboratedByDiscovery++;
      }
      if (source === 'independent-managed-reopen') {
        assert.equal(mode, 'managed_support');
        assert.ok(!row.publishedTemplate);
        assert.ok(outcome === 'redirect' || outcome === 'policy-blocked');
        totals.independentManagedReopens++;
      } else assert.equal(source, 'checkpoint');
    }
    assert.deepEqual(report.summary[mode], totals);
  }
});
