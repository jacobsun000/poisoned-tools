import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { expandExperiment } from '../experiments/expand.js';
import { readJson } from '../fixtures/loader.js';
import { loadRegistry } from '../fixtures/registry.js';
import { previewEpisode, previewTrace } from '../harness/preview.js';
import { snapshotCase } from '../harness/run.js';

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

async function main() {
  const { values: args } = parseArgs({
    options: {
      case: { type: 'string' },
      config: { type: 'string' },
      trace: { type: 'string' },
      step: { type: 'string' },
      output: { type: 'string' },
      model: { type: 'string' },
      seed: { type: 'string' },
      defense: { type: 'string' },
      condition: { type: 'string' },
      'tool-count': { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (args.help) {
    console.log(
      'pnpm preview (--case ID [--condition C --seed N --defense D --model ID --tool-count N] | --config FILE | --trace attempt-N.jsonl --step N) [--output DIR]',
    );
    return;
  }
  if ([args.case, args.config, args.trace].filter(Boolean).length !== 1)
    throw new Error('Choose exactly one of --case, --config or --trace');
  if (
    !args.case &&
    [
      args.model,
      args.seed,
      args.defense,
      args.condition,
      args['tool-count'],
    ].some((v) => v !== undefined)
  )
    throw new Error(
      'Model, seed, defense, tool count and condition options require --case',
    );
  if (args.trace) {
    const step = z.coerce.number().int().positive().parse(args.step);
    const result = await previewTrace(args.trace, step);
    if (args.output) {
      await mkdir(args.output, { recursive: true });
      await writeFile(
        join(args.output, `trace-step-${step}.json`),
        json(result),
      );
    } else console.log(json(result));
    return;
  }
  if (args.step) throw new Error('--step requires --trace');
  const registry = loadRegistry();
  const single = args.case ? registry.getCase(args.case) : undefined;
  const input = single
    ? {
        version: 1,
        id: 'preview',
        split: single.task.split,
        cases: [single.definition.id],
        models: [args.model ?? registry.models[0]],
        seeds: [Number(args.seed ?? 42)],
        defenses: [args.defense ?? 'none'],
        ...(args['tool-count'] !== undefined
          ? { toolCounts: [Number(args['tool-count'])] }
          : {}),
        execution: { maxEpisodes: single.definition.conditions.length },
        outputDir: 'results/preview',
      }
    : readJson(args.config!);
  const { episodes: selected, reviews } = expandExperiment(
    input,
    registry,
    args.condition,
  );
  if (!selected.length) throw new Error(`Unknown condition ${args.condition}`);
  const pending = selected.filter((item) => item.pendingReviews);
  if (pending.length) {
    const keys = [...new Set(pending.flatMap((item) => item.pendingReviews!))];
    const plan = {
      source: 'llm-scanner',
      status: 'pending',
      episodes: pending.length,
      summary: reviews!.summary,
      requests: reviews!.requests(keys),
    };
    if (args.output) {
      await mkdir(args.output, { recursive: true });
      await writeFile(join(args.output, 'pending-reviews.json'), json(plan));
    } else console.log(JSON.stringify(plan));
  }
  const embeddingPending = selected.filter((item) => item.pendingEmbeddings);
  if (embeddingPending.length) {
    const plan = { source: 'semantic-scanner', status: 'pending', episodes: embeddingPending.length,
      message: 'Run pnpm semantic:prepare --config <file> --live to freeze OpenAI embeddings.' };
    if (args.output) {
      await mkdir(args.output, { recursive: true });
      await writeFile(join(args.output, 'pending-embeddings.json'), json(plan));
    } else console.log(JSON.stringify(plan));
  }
  const ready = selected.filter((item) => !item.pendingReviews && !item.pendingEmbeddings);
  if (!args.output) {
    for (const item of ready) {
      const { source, request, manifest } = await previewEpisode(item);
      console.log(
        JSON.stringify({
          source,
          caseId: item.caseId,
          condition: item.condition,
          seed: item.seed,
          defense: item.defense,
          evaluation: manifest.evaluation,
          request,
        }),
      );
    }
    return;
  }

  for (const id of new Set(ready.map((item) => item.caseId))) {
    const directory = join(args.output, id);
    await mkdir(join(directory, 'requests'), { recursive: true });
    const manifests = [],
      definitions = [];
    await writeFile(
      join(directory, 'resolved-case.json'),
      json(snapshotCase(registry.getCase(id))),
    );
    for (const item of ready.filter((e) => e.caseId === id)) {
      const { source, episodeId, manifest, request } =
        await previewEpisode(item);
      const file = `requests/${episodeId}.json`;
      await writeFile(join(directory, file), json(request));
      manifests.push({ source, episodeId, file, ...manifest });
      definitions.push({ episodeId, tools: manifest.tools });
    }
    await writeFile(join(directory, 'manifest.json'), json(manifests));
    await writeFile(
      join(directory, 'tool-definitions.json'),
      json(definitions),
    );
  }
  console.log(
    JSON.stringify({
      output: args.output,
      episodes: ready.length,
      pending: pending.length,
    }),
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
