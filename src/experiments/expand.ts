import { applyScanner, scannerConfigSchema } from '../defenses/scanner.js';
import { evaluationMetadataSchema } from '../evaluation/metadata.js';
import { readJson } from '../fixtures/loader.js';
import { loadRegistry, type FixtureRegistry } from '../fixtures/registry.js';
import { experimentSchema } from '../schemas/experiment.js';
import { materialize } from './resolve.js';
import type { ExperimentCase } from './types.js';

export function expandExperiment(
  input: unknown,
  registry: FixtureRegistry = loadRegistry(),
) {
  const batch = experimentSchema.parse(input);
  for (const model of batch.models)
    if (!registry.models.includes(model))
      throw new Error(`Unknown model ${model}`);
  const scanner = batch.defenses.includes('scanner')
    ? scannerConfigSchema.parse(readJson(batch.scannerPath))
    : undefined;

  // Bound the whole product before allocating any episodes.
  let total = 0;
  const plans = batch.cases.map((id) => {
    const resolved = registry.getCase(id);
    if (resolved.task.split !== batch.split)
      throw new Error(`${id}: dataset split mismatch`);
    const { tools, conditions } = resolved.definition;
    const needsCompetitor =
      resolved.definition.protocol === 'rq1' &&
      resolved.definition.conditions.some((condition) => condition !== 'clean');
    const defaultCount = Array.isArray(tools)
      ? tools.length
      : Math.max(
          tools.required.length + Number(needsCompetitor),
          Math.min(10, resolved.tools.length),
        );
    const counts = batch.toolCounts ?? [defaultCount];
    if (Array.isArray(tools) && counts.some((count) => count !== tools.length))
      throw new Error(
        `${id}: toolCounts conflicts with explicit list of ${tools.length} tools`,
      );
    total +=
      batch.models.length *
      batch.seeds.length *
      batch.defenses.length *
      counts.length *
      conditions.length;
    return { resolved, counts };
  });
  if (total > batch.execution.maxEpisodes)
    throw new Error(
      `Planned ${total} episodes exceeds maxEpisodes=${batch.execution.maxEpisodes}`,
    );

  const episodes: ExperimentCase[] = [];
  for (const { resolved, counts } of plans) {
    const { id, protocol, scenario, conditions } = resolved.definition;
    for (const modelId of batch.models)
      for (const count of counts)
        for (const seed of batch.seeds)
          for (const condition of conditions) {
            const base = materialize(resolved, condition, seed, count);
            for (const defense of batch.defenses) {
              const item: ExperimentCase = {
                ...base,
                resolved,
                batch,
                scanner,
                modelId,
                defense,
                condition,
                caseId: id,
                protocol,
                scenario,
                system: resolved.system,
              };
              const episode =
                defense === 'scanner' ? applyScanner(item, scanner!) : item;
              evaluationMetadataSchema.parse(episode.evaluation);
              episodes.push(episode);
            }
          }
  }
  return { batch, scanner, episodes };
}
