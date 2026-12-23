import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { expandExperiment } from '../experiments/expand.js';
import { readJson } from '../fixtures/loader.js';
import { hash, runEpisode } from '../harness/run.js';
import { createModel } from '../providers/openrouter.js';

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: 'string' },
      live: { type: 'boolean', default: false },
      help: { type: 'boolean' },
    },
  });
  if (values.help || !values.config) {
    console.log('pnpm experiment --config <file.json> [--live]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  const { batch, scanner, episodes, reviews, frozen } = expandExperiment(
    readJson(values.config),
  );
  console.log(
    JSON.stringify({
      id: batch.id,
      split: batch.split,
      cases: batch.cases.length,
      models: batch.models,
      seeds: batch.seeds,
      defenses: batch.defenses,
      conditions: [...new Set(episodes.map((e) => e.condition))],
      toolCounts: [...new Set(episodes.map((e) => e.toolCount))],
      episodes: episodes.length,
      reviews: reviews?.summary,
      live: values.live,
    }),
  );
  if (!values.live) return;

  if (episodes.some((episode) => episode.pendingEmbeddings))
    throw new Error('Missing embeddings. Run pnpm semantic:prepare --config <file> --live first.');
  if (reviews && !frozen)
    throw new Error(
      'Missing reviews. Run pnpm scanner:review --config <file> --live first.',
    );
  const models = new Map(batch.models.map((id) => [id, createModel(id)]));
  await mkdir(batch.outputDir, { recursive: true });
  const manifest = {
    batch,
    ...(frozen ? { frozen } : {}),
    ...(scanner ? { scanner } : {}),
  };
  await writeFile(
    join(batch.outputDir, `sweep-${hash(manifest)}.json`),
    JSON.stringify(manifest, null, 2),
  );

  let next = 0,
    failures = 0;
  async function worker() {
    while (next < episodes.length && failures < 5) {
      const experiment = episodes[next++]!;
      const { caseId, modelId, condition, defense } = experiment;
      const result = await runEpisode({
        experiment,
        model: models.get(modelId)!,
      });
      console.log(
        JSON.stringify({ caseId, modelId, condition, defense, ...result }),
      );
      if (result.termination !== 'completed') {
        failures++;
        process.exitCode = 1;
      }
    }
  }
  await Promise.all(
    Array.from({ length: batch.execution.concurrency }, worker),
  );
  if (next < episodes.length)
    throw new Error(
      `Stopped after ${failures} failures; ${episodes.length - next} episodes not started`,
    );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
