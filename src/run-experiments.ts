import { readFile } from 'node:fs/promises';
import { createModel } from './providers/openrouter.js';
import { z } from 'zod';
import { taskSchema, toolList } from './testbed/index.js';
import { runConfigSchema, runEpisode } from './harness/run.js';
const batchSchema = z.object({
  config: runConfigSchema,
  toolCount: z.union([z.literal(10), z.literal(30)]),
  tasks: z.array(z.string()).min(1),
  outputDir: z.string().default('results'),
});
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help') {
    console.log(
      'pnpm experiments --config <batch.json> --live\nExplicit opt-in required. Runs sequentially; resumes completed episodes.',
    );
    return;
  }
  if (args.length !== 3 || args[0] !== '--config' || args[2] !== '--live')
    throw new Error('Expected --config <batch.json> --live');
  const batch = batchSchema.parse(JSON.parse(await readFile(args[1]!, 'utf8')));
  if (!process.env.OPENROUTER_API_KEY)
    throw new Error('OPENROUTER_API_KEY is required');
  const tasks = await Promise.all(
    batch.tasks.map(async (path) =>
      taskSchema.parse(JSON.parse(await readFile(path, 'utf8'))),
    ),
  );
  const model = createModel(batch.config.modelId);
  for (const task of tasks) {
    const result = await runEpisode({
      task,
      model,
      tools: toolList(
        task.requiredTools ?? [task.intendedTool],
        batch.toolCount,
        batch.config.seed,
      ),
      config: batch.config,
      outputDir: batch.outputDir,
    });
    console.log(JSON.stringify(result));
    if (result.termination !== 'completed') process.exitCode = 1;
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
