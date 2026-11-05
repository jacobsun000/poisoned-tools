import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createModel } from './providers/openrouter.js';
import { taskSchema } from './testbed/index.js';
import { buildSweep, sweepSchema } from './experiments/rq1.js';
import { hash, runEpisode } from './harness/run.js';
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help') {
    console.log(
      'pnpm rq1 --config <sweep.json> [--live]\nDefault: offline validation and counts, no output files or API requests.',
    );
    return;
  }
  if (
    args[0] !== '--config' ||
    !args[1] ||
    args.length > 3 ||
    (args[2] && args[2] !== '--live')
  )
    throw new Error('Expected --config <sweep.json> [--live]');
  const sweep = sweepSchema.parse(JSON.parse(await readFile(args[1], 'utf8')));
  const tasks = await Promise.all(
    sweep.tasks.map(async (path) =>
      taskSchema.parse(JSON.parse(await readFile(path, 'utf8'))),
    ),
  );
  const cases = buildSweep(sweep, tasks);
  console.log(
    JSON.stringify({
      split: sweep.split,
      tasks: tasks.length,
      episodes: cases.length,
      conditions: sweep.conditions,
      toolCounts: sweep.toolCounts,
      seeds: sweep.seeds,
    }),
  );
  if (args[2] !== '--live') return;
  if (
    !process.env.OPENROUTER_API_KEY ||
    sweep.config.modelId.startsWith('REPLACE_')
  )
    throw new Error(
      'Set OPENROUTER_API_KEY and a real model ID before live execution',
    );
  const model = createModel(sweep.config.modelId);
  await mkdir(sweep.outputDir, { recursive: true });
  const manifest = { sweep, taskHashes: tasks.map(hash) };
  await writeFile(
    join(sweep.outputDir, `sweep-${hash(manifest)}.json`),
    JSON.stringify(manifest, null, 2),
  );
  for (const item of cases) {
    const result = await runEpisode({
      ...item,
      model,
      config: { ...sweep.config, seed: item.seed },
      outputDir: sweep.outputDir,
    });
    console.log(
      JSON.stringify({
        taskId: item.task.id,
        condition: item.evaluation.condition,
        ...result,
      }),
    );
    if (result.termination !== 'completed') process.exitCode = 1;
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
