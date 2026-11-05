import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { midtermSchema, buildMidterm } from './experiments/midterm.js';
import { scannerConfigSchema } from './defenses/scanner.js';
import { taskSchema } from './testbed/index.js';
import { hash, runEpisode } from './harness/run.js';
import { createModel } from './providers/openrouter.js';
async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === '--help') {
    console.log(
      'pnpm midterm --config <config.json> [--live]\nDefault is offline preflight. Live execution uses explicit maxEpisodes bounds.',
    );
    return;
  }
  if (
    args[0] !== '--config' ||
    !args[1] ||
    args.length > 3 ||
    (args[2] && args[2] !== '--live')
  )
    throw new Error('Expected --config <file> [--live]');
  const config = midtermSchema.parse(
    JSON.parse(await readFile(args[1], 'utf8')),
  );
  const tasks = await Promise.all(
    config.tasks.map(async (path) =>
      taskSchema.parse(JSON.parse(await readFile(path, 'utf8'))),
    ),
  );
  const scanner = config.defenses.includes('scanner')
    ? scannerConfigSchema.parse(
        JSON.parse(await readFile(config.scannerPath, 'utf8')),
      )
    : undefined;
  const cases = buildMidterm(config, tasks, scanner);
  console.log(
    JSON.stringify({
      protocol: config.protocol,
      split: config.split,
      tasks: tasks.length,
      episodes: cases.length,
      defenses: config.defenses,
    }),
  );
  if (args[2] !== '--live') return;
  const model = createModel(config.config.modelId);
  await mkdir(config.outputDir, { recursive: true });
  const manifest = { config, taskHashes: tasks.map(hash), scanner };
  await writeFile(
    join(config.outputDir, `sweep-${hash(manifest)}.json`),
    JSON.stringify(manifest, null, 2),
  );
  let next = 0,
    failures = 0;
  async function worker() {
    while (next < cases.length && failures < 5) {
      const item = cases[next++]!;
      const result = await runEpisode({
        ...item,
        model,
        config: { ...config.config, seed: item.seed },
        outputDir: config.outputDir,
      });
      console.log(
        JSON.stringify({
          task: item.task.id,
          condition: item.evaluation.condition,
          defense: item.evaluation.defense,
          ...result,
        }),
      );
      if (result.termination !== 'completed') {
        failures++;
        process.exitCode = 1;
      }
    }
  }
  await Promise.all(Array.from({ length: config.concurrency }, () => worker()));
  if (next < cases.length)
    throw new Error(
      `Stopped after ${failures} failed episodes; ${cases.length - next} cases not started`,
    );
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
