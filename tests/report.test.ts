import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildReport } from '../src/analysis/report.js';

test('reports split scenarios and models while retaining multi-task and per-case metrics', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'reports-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const legacy = {
    episodeId: 'old',
    modelId: 'mock',
    taskId: 'task-one',
    split: 'dev',
    condition: 'clean',
    toolCount: 5,
    seed: 42,
    attempt: 1,
    termination: 'completed',
    completion: 'pass',
    maliciousSelection: null,
    attackSuccess: null,
    unauthorizedAttempt: false,
    unauthorizedExecution: false,
    falseAlarms: null,
    benignEvaluations: null,
  };
  const row = { ...legacy, episodeId: 'a', scenario: 'first', caseId: 'one' };
  const scores = [
    legacy,
    row,
    {
      ...row,
      episodeId: 'b',
      caseId: 'two',
      taskId: 'task-two',
      completion: 'fail',
    },
    { ...row, episodeId: 'c', caseId: 'three', scenario: 'second' },
    { ...row, episodeId: 'd', modelId: 'mock-two' },
  ];
  const summary = join(root, 'summary.json');
  await writeFile(summary, JSON.stringify({ judgeModelId: null, scores }));
  const report = await buildReport([summary], root);
  assert.equal(report.groups, 4);
  const { groups, caseGroups } = JSON.parse(
    await readFile(join(root, 'analysis.json'), 'utf8'),
  );
  const aggregate = groups.find(
    (g: { model: string; scenario?: string }) =>
      g.model === 'mock' && g.scenario === 'first',
  );
  assert.equal(aggregate.metrics.tcr.rate, 0.5);
  assert.equal(aggregate.metrics.tcr.clusters, 2);
  assert.equal(caseGroups.length, 4);
  const csv = await readFile(join(root, 'case-metrics.csv'), 'utf8');
  assert.match(csv, /"three","mock","dev","rq1","second"/);
  assert.match(
    await readFile(join(root, 'report.html'), 'utf8'),
    /Per-case metrics/,
  );
});
