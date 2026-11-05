import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { scoreEpisode } from './evaluation/score.js';
import { createAnswerJudge } from './evaluation/judge.js';
import { createModel } from './providers/openrouter.js';

// Score completed episodes while a long frozen batch is still running. Running
// traces are never scored. The regular score CLI later builds the cached summary.
async function main() {
  const [root, count] = process.argv.slice(2);
  const expected = Number(count);
  if (!root || !Number.isInteger(expected) || expected < 1)
    throw new Error('Expected <results-directory> <expected-episodes>');
  const modelId = process.env.JUDGE_MODEL;
  if (!modelId) throw new Error('JUDGE_MODEL required');
  const judge = createAnswerJudge(createModel(modelId));
  const seen = new Set<string>();
  const active = new Set<Promise<void>>();
  let failed = 0;
  const started = Date.now();
  let lastProgress = started;
  while (seen.size < expected || active.size) {
    if (Date.now() - started > 60 * 60 * 1000)
      throw new Error('Scoring watch exceeded one hour');
    const entries = await readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (active.size >= 4) break;
      if (
        !entry.isDirectory() ||
        !/^[a-f0-9]{64}$/.test(entry.name) ||
        seen.has(entry.name)
      )
        continue;
      const directory = join(root, entry.name);
      const files = await readdir(directory);
      if (files.includes('running.lock')) continue;
      const trace = files
        .filter((f) => /^attempt-\d+\.jsonl$/.test(f))
        .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
        .at(-1);
      if (!trace) continue;
      try {
        const lines = (await readFile(join(directory, trace), 'utf8'))
          .trim()
          .split('\n');
        if (JSON.parse(lines.at(-1)!).type !== 'end') continue;
      } catch {
        continue;
      }
      seen.add(entry.name);
      const job = scoreEpisode(directory, {
        judge,
        judgeModelId: `openrouter:${modelId}`,
      })
        .then((result) => {
          if (result.score.completion === 'unscored') failed++;
        })
        .catch((error) => {
          failed++;
          console.error(
            JSON.stringify({ episode: entry.name, error: String(error) }),
          );
        })
        .finally(() => active.delete(job));
      active.add(job);
    }
    if (Date.now() - lastProgress > 30000) {
      console.log(
        JSON.stringify({
          scheduled: seen.size,
          active: active.size,
          failed,
          expected,
        }),
      );
      lastProgress = Date.now();
    }
    if (failed >= 5) {
      await Promise.all(active);
      throw new Error('Stopped after five unscored/rejected episodes');
    }
    if (active.size) await Promise.race([...active, setTimeout(1000)]);
    else if (seen.size < expected) await setTimeout(1000);
  }
  console.log(JSON.stringify({ scored: seen.size, failed }));
  if (failed) process.exitCode = 1;
}
main().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
