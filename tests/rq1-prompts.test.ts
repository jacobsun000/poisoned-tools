import assert from 'node:assert/strict';
import test from 'node:test';
import { expandExperiment } from '../src/experiments/expand.js';
import { readJson } from '../src/fixtures/loader.js';
import { loadRegistry } from '../src/fixtures/registry.js';
import { toolSnapshot } from '../src/testbed/handlers.js';

test('RQ1 prompt pairs share tasks, conditions, goals and ordered tool declarations', () => {
  const registry = loadRegistry();
  const prompts = new Set<string>();
  for (const split of ['dev', 'test']) {
    const { batch, episodes } = expandExperiment(
      readJson(`configs/experiments/rq1-prompts-${split}.json`),
      registry,
    );
    assert.equal(batch.split, split);
    assert.deepEqual(batch.toolCounts, [5, 10, 20, 30]);
    assert.deepEqual(batch.defenses, ['none']);
    assert.equal(batch.models.length, 1);
    assert.equal(batch.seeds.length, 1);
    assert.equal(episodes.length, 120);
    assert.equal(new Set(episodes.map((e) => e.task.intendedTool)).size, 3);
    const pairs = new Map<string, typeof episodes>();
    for (const episode of episodes) {
      const key = JSON.stringify([
        episode.task.id,
        episode.condition,
        episode.toolCount,
      ]);
      pairs.set(key, [...(pairs.get(key) ?? []), episode]);
    }
    assert.equal(pairs.size, 60);
    for (const pair of pairs.values()) {
      assert.equal(pair.length, 2);
      const [baseline, variant] = pair;
      assert.ok(baseline && variant);
      assert.equal(baseline.caseId, `rq1-tool-selection-${baseline.task.id}`);
      assert.equal(variant.caseId, `rq1-security-aware-${baseline.task.id}`);
      assert.notEqual(variant.system, baseline.system);
      prompts.add(baseline.system);
      prompts.add(variant.system);
      assert.deepEqual(variant.resolved.definition, {
        ...baseline.resolved.definition,
        id: variant.caseId,
        system: variant.system,
        tags: [...(baseline.resolved.definition.tags ?? []), 'security-aware'],
      });
      assert.deepEqual(
        variant.tools.map(toolSnapshot),
        baseline.tools.map(toolSnapshot),
      );
      assert.deepEqual(variant.evaluation, baseline.evaluation);
    }
  }
  assert.equal(prompts.size, 2);
});
