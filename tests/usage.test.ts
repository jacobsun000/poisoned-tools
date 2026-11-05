import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectUsage } from '../src/analysis/usage.js';
test('cost accounting sums actual response costs including partial failed attempts and judge calls', async () => {
  const root = await mkdtemp(join(tmpdir(), 'costs-'));
  try {
    const dir = join(root, 'a'.repeat(64));
    await mkdir(dir);
    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify({ config: { modelId: 'openai/gpt-6.1-terra' } }),
    );
    await writeFile(
      join(dir, 'attempt-1.jsonl'),
      JSON.stringify({
        type: 'response',
        usage: { inputTokens: 100, outputTokens: 20, raw: { cost: 0.00012 } },
      }) +
        '\n' +
        JSON.stringify({ type: 'error' }) +
        '\n',
    );
    await writeFile(
      join(dir, 'score-one.json'),
      JSON.stringify({
        identity: { judgeModelId: 'openrouter:anthropic/claude-sonnet-5.5' },
        assessment: {
          answer: {
            usage: {
              inputTokens: 200,
              outputTokens: 10,
              reportedCostUsd: 0.0005,
            },
          },
        },
      }),
    );
    const costs = await collectUsage(root);
    assert.equal(costs.recordedCalls, 2);
    assert.equal(costs.reportedCostCalls, 2);
    assert.equal(costs.missingReportedCostCalls, 0);
    assert.equal(costs.unknownUsageOrPrice, 1);
    assert.equal(costs.inputTokens, 300);
    assert.ok(Math.abs(costs.reportedUsd - 0.00062) < 1e-12);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
