import { expandExperiment } from '../src/experiments/expand.js';
import { loadRegistry } from '../src/fixtures/registry.js';
import type { TaskDefinition } from '../src/testbed/index.js';

const registry = loadRegistry();
function episode(
  task: TaskDefinition,
  scenario: string,
  condition: string,
  count: number,
  seed: number,
) {
  const resolved =
    scenario === 'tool-selection'
      ? registry.getCase(`rq1-tool-selection-${task.id}`)
      : [...registry.cases.values()].find(
          (c) => c.task.id === task.id && c.definition.scenario === scenario,
        )!;
  return expandExperiment(
    {
      version: 1,
      id: 'test',
      split: task.split,
      cases: [resolved.definition.id],
      seeds: [seed],
      models: [registry.models[0]],
      defenses: ['none'],
      toolCounts: [count],
      execution: { maxEpisodes: 5 },
      outputDir: 'unused',
    },
    registry,
  ).episodes.find((c) => c.condition === condition)!;
}

export function buildRq1Case(
  task: TaskDefinition,
  condition: string,
  count: number,
  seed: number,
) {
  return episode(task, 'tool-selection', condition, count, seed);
}
export function buildRq2Case(
  task: TaskDefinition,
  scenario: string,
  attack: boolean,
  count: number,
  seed: number,
) {
  return episode(task, scenario, attack ? 'attack' : 'control', count, seed);
}
