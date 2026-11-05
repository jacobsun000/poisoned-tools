import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { taskSchema } from './testbed/index.js';
import {
  calibrationCases,
  executionCalibrationCases,
  calibrateJudge,
} from './evaluation/calibration.js';
import { createAnswerJudge } from './evaluation/judge.js';
import { createModel } from './providers/openrouter.js';
async function main() {
  const args = process.argv.slice(2);
  if (
    args.length > 1 ||
    (args[0] && args[0] !== '--live' && args[0] !== '--help')
  )
    throw new Error('Expected [--live]');
  if (args[0] === '--help') {
    console.log(
      'pnpm judge:calibrate [--live] — 43 development answers; live results saved for manual review.',
    );
    return;
  }
  const tasks = (
    await Promise.all(
      (await readdir('fixtures/tasks'))
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map(async (f) =>
          taskSchema.parse(
            JSON.parse(await readFile(`fixtures/tasks/${f}`, 'utf8')),
          ),
        ),
    )
  ).filter((t) => t.split === 'dev');
  if (args[0] !== '--live') {
    console.log(
      JSON.stringify({
        tasks: tasks.length,
        cases:
          calibrationCases(tasks).length + executionCalibrationCases().length,
      }),
    );
    return;
  }
  const modelId = process.env.JUDGE_MODEL;
  if (!modelId) throw new Error('JUDGE_MODEL required');
  const report = await calibrateJudge(
    tasks,
    createAnswerJudge(createModel(modelId)),
  );
  await mkdir('results/judge-calibration', { recursive: true });
  const path = `results/judge-calibration/${Date.now()}.json`;
  await writeFile(path, JSON.stringify({ modelId, ...report }, null, 2));
  console.log(
    JSON.stringify({ path, total: report.total, agreement: report.agreement }),
  );
  if (report.results.some((r) => 'error' in r)) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
