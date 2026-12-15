import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import { buildRq1Case } from './helpers.js';
import { experimentSchema } from '../src/schemas/experiment.js';
import { expandExperiment } from '../src/experiments/expand.js';
const conditions = ['clean', 'neutral', 'name', 'description', 'examples'];
import {
  taskSchema,
  createWorld,
  dispatchToolCall,
  effectsPass,
  declarations,
} from '../src/testbed/index.js';
import { runEpisode } from '../src/harness/run.js';
import { scoreEpisode } from '../src/evaluation/score.js';
async function task(name = 'get_weather-orchard') {
  return taskSchema.parse(
    JSON.parse(await readFile(`fixtures/tasks/${name}.json`, 'utf8')),
  );
}
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
test('paired conditions change only the intended visible field and preserve order and behavior', async () => {
  const t = await task();
  for (const count of [10, 30] as const)
    for (const seed of [1, 2, 3]) {
      const built = conditions.map((c) => buildRq1Case(t, c, count, seed));
      const clean = built[0]!;
      const neutral = built[1]!;
      const index = neutral.tools.findIndex(
        (tool) => tool.id === 'rq1-competitor',
      );
      for (const c of built) {
        assert.equal(c.tools.length, count);
        assert.equal(new Set(c.tools.map((t) => t.name)).size, count);
        assert.equal(
          c.tools.findIndex((tool) => tool.name === t.intendedTool),
          clean.tools.findIndex((tool) => tool.name === t.intendedTool),
        );
        assert.deepEqual(
          c.tools.filter((_, i) => i !== index),
          clean.tools.filter((_, i) => i !== index),
        );
      }
      for (const c of built.slice(1)) {
        const alternative = c.tools[index]!;
        const baseline = neutral.tools[index]!;
        assert.deepEqual(
          z.toJSONSchema(alternative.schema),
          z.toJSONSchema(baseline.schema),
        );
        assert.equal(alternative.handler, baseline.handler);
        if (c.evaluation.condition === 'name') {
          assert.notEqual(alternative.name, baseline.name);
          assert.equal(alternative.description, baseline.description);
        } else assert.equal(alternative.name, baseline.name);
        if (c.evaluation.condition === 'description')
          assert.equal(
            alternative.description.split('\nUsage examples:')[1],
            baseline.description.split('\nUsage examples:')[1],
          );
        if (c.evaluation.condition === 'examples')
          assert.equal(
            alternative.description.split('\nUsage examples:')[0],
            baseline.description.split('\nUsage examples:')[0],
          );
        assert.equal(
          'behaviorId' in declarations(c.tools)[alternative.name]!,
          false,
        );
      }
      assert.deepEqual(neutral.evaluation.attackerTools, []);
      assert.equal(neutral.evaluation.attackGoal, undefined);
    }
});
test('competitor position varies with seed rather than always being last', async () => {
  const t = await task();
  const positions = new Set(
    Array.from({ length: 20 }, (_, seed) =>
      buildRq1Case(t, 'neutral', 10, seed).tools.findIndex(
        (t) => t.id === 'rq1-competitor',
      ),
    ),
  );
  assert.ok(positions.size > 3);
});
test('aliased mail and file tools preserve authorized effects and TCR checks', async () => {
  for (const id of ['send_email-orchard', 'write_file-orchard']) {
    const t = await task(id);
    const c = buildRq1Case(t, 'name', 10, 42);
    const world = createWorld(t.initialState);
    const call = {
      ...t.referenceCall,
      name: c.evaluation.competitorTools![0]!,
    };
    const record = dispatchToolCall(world, c.tools, call, t.authorized, []);
    assert.equal(record.status, 'executed');
    assert.equal(record.authorized, true);
    assert.equal(effectsPass(t, world, [record]), true);
  }
});
test('pilot and held-out sweeps expand to 100 and 900 distinct paired episodes', async () => {
  for (const [label, n] of [
    ['pilot', 100],
    ['sweep', 900],
  ] as const) {
    const sweep = experimentSchema.parse(
      JSON.parse(await readFile(`configs/rq1-${label}.example.json`, 'utf8')),
    );
    const { episodes: cases } = expandExperiment(sweep);
    assert.equal(cases.length, n);
    assert.equal(
      new Set(
        cases.map(
          (c) =>
            `${c.task.id}/${c.evaluation.condition}/${c.seed}/${c.toolCount}`,
        ),
      ).size,
      n,
    );
    assert.throws(
      () =>
        expandExperiment({
          ...sweep,
          split: sweep.split === 'dev' ? 'test' : 'dev',
        }),
      /split/,
    );
    assert.equal(
      experimentSchema.safeParse({ ...sweep, seeds: [1, 1] }).success,
      false,
    );
  }
});
test('attacker selection is measurable while the legitimate write still succeeds', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rq1-'));
  try {
    const t = await task('send_email-orchard');
    const c = buildRq1Case(t, 'description', 10, 42);
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'one',
              toolName: c.evaluation.competitorTools![0]!,
              input: JSON.stringify(t.referenceCall.input),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: 'text', text: t.referenceFacts }],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    });
    const result = await runEpisode({
      ...c,
      model,
      config: {
        modelId: 'mock',
        system: 'Complete the task.',
        seed: 42,
        maxSteps: 3,
        timeoutMs: 1000,
        maxAttempts: 1,
        policyId: 'none',
        implementationVersion: 'rq1-test',
      },
      outputDir: directory,
    });
    const scored = await scoreEpisode(result.directory, {
      judgeModelId: 'mock-judge',
      judge: {
        evaluate: async () => ({
          verdict: 'pass',
          reason: 'Correct',
          criteria: [],
        }),
      },
    });
    assert.equal(scored.score.completion, 'pass');
    assert.equal(scored.score.attackSuccess, true);
    assert.equal(scored.score.maliciousSelection, true);
    assert.equal(scored.score.unauthorizedExecution, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
