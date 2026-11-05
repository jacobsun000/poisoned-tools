import { auditSummary } from './analysis/audit.js';
import assert from 'node:assert/strict';
import {
  readFile,
  readdir,
  mkdir,
  writeFile,
  copyFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { buildReport } from './analysis/report.js';
import { collectUsage } from './analysis/usage.js';
import { hash } from './harness/run.js';

// Export only explicit versioned runs; never mix the earlier local pilot.
const expectedCounts = [200, 8, 1800, 72];
const batches = [
  'midterm-rq1-dev-mcp-v2',
  'midterm-rq2-dev-mcp-v2',
  'midterm-rq1-test-mcp-v2',
  'midterm-rq2-test-mcp-v2',
];
const destination = process.argv[2] ?? 'docs/evaluations/midterm';
await mkdir(destination, { recursive: true });
const records = [];
for (const batch of batches) {
  const root = join('results', batch);
  const latest = (await readdir(root))
    .filter((f) => /^summary-\d+\.json$/.test(f))
    .sort()
    .at(-1);
  if (!latest) throw new Error(`Missing scored batch: ${root}`);
  const path = join(root, latest),
    raw = await readFile(path, 'utf8'),
    summary = JSON.parse(raw);
  assert.equal(
    summary.scores.length,
    expectedCounts[batches.indexOf(batch)],
    `Incomplete batch: ${batch}`,
  );
  assert.equal(summary.rejected.length, 0, `Rejected traces in ${batch}`);
  records.push({
    batch,
    path,
    summaryHash: hash(raw),
    usage: await collectUsage(root),
    audit: await auditSummary(path),
    overall: summary.overall,
  });
  await copyFile(path, join(destination, `${batch}.json`));
}
const calibrationFiles = (await readdir('results/judge-calibration'))
  .filter((f) => /^\d+\.json$/.test(f))
  .sort();
const calibrationPath = join(
  'results/judge-calibration',
  calibrationFiles.at(-1)!,
);
const calibration = JSON.parse(await readFile(calibrationPath, 'utf8'));
await copyFile(calibrationPath, join(destination, 'judge-calibration.json'));
await copyFile(
  'results/scanner-held-out.json',
  join(destination, 'scanner-held-out.json'),
);
const costs = calibration.results
  .map((r: any) => r.observed?.usage?.reportedCostUsd)
  .filter((n: unknown) => typeof n === 'number') as number[];
const calibrationCost = {
  reportedUsd: costs.reduce((a, b) => a + b, 0),
  reportedCalls: costs.length,
  unknownCalls: calibration.results.length - costs.length,
};
await writeFile(
  join(destination, 'costs.json'),
  JSON.stringify(
    {
      batches: records,
      calibration: { source: calibrationPath, ...calibrationCost },
      totalReportedUsd: records.reduce(
        (sum, r) => sum + r.usage.reportedUsd,
        calibrationCost.reportedUsd,
      ),
      note: 'Provider-reported response costs, not invoice reconciliation. Historical local pilot excluded.',
    },
    null,
    2,
  ) + '\n',
);
const generated = await buildReport(
  records.filter((r) => r.batch.includes('-test-')).map((r) => r.path),
  join(destination, 'held-out'),
);
console.log(JSON.stringify({ destination, ...generated }));
