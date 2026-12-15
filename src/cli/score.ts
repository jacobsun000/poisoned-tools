import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { collectUsage } from '../analysis/usage.js';
import { groupKey } from '../analysis/statistics.js';
import { createModel } from '../providers/openrouter.js';
import { createAnswerJudge } from '../evaluation/judge.js';
import {
  scoreEpisode,
  summarize,
  type EpisodeScore,
} from '../evaluation/score.js';
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help') {
    console.log(
      'pnpm score <results-directory> [--live]\nWithout --live, compute state/trace metrics only. With --live, require JUDGE_MODEL and OPENROUTER_API_KEY.',
    );
    return;
  }
  if (args.length > 2 || (args.length === 2 && args[1] !== '--live'))
    throw new Error('Expected <results-directory> [--live]');
  const root = args[0]!;
  const live = args[1] === '--live';
  if (live && (!process.env.JUDGE_MODEL || !process.env.OPENROUTER_API_KEY))
    throw new Error('JUDGE_MODEL and OPENROUTER_API_KEY are required');
  const judgeModelId = live ? process.env.JUDGE_MODEL : undefined;
  const judge = live
    ? createAnswerJudge(createModel(judgeModelId!))
    : undefined;
  const scores: EpisodeScore[] = [];
  const rejected: { directory: string; error: string }[] = [];
  const entries = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && /^[a-f0-9]{64}$/.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      const entry = entries[next++]!;
      try {
        scores.push(
          (
            await scoreEpisode(join(root, entry.name), {
              judge,
              judgeModelId: judgeModelId
                ? `openrouter:${judgeModelId}`
                : undefined,
            })
          ).score,
        );
      } catch (error) {
        rejected.push({
          directory: entry.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  scores.sort((a, b) => a.episodeId.localeCompare(b.episodeId));
  const groups: Record<string, EpisodeScore[]> = {};
  for (const score of scores) {
    const key = groupKey(score);
    (groups[key] ??= []).push(score);
  }
  const report = {
    createdAt: new Date().toISOString(),
    judgeModelId: judgeModelId ?? null,
    overall: summarize(scores),
    ...(scores.some((s) => s.reviewSetHash)
      ? {
          scannerUsage: (await collectUsage(root, undefined, 'scanner'))
            .scanner,
        }
      : {}),
    groups: Object.fromEntries(
      Object.entries(groups).map(([k, v]) => [k, summarize(v)]),
    ),
    rejected,
    scores,
  };
  const path = join(root, `summary-${Date.now()}.json`);
  await writeFile(path, JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(
    JSON.stringify(
      { path, overall: report.overall, rejected: rejected.length },
      null,
      2,
    ),
  );
  if (
    rejected.length > 0 ||
    scores.length === 0 ||
    (live && scores.some((s) => s.completion === 'unscored'))
  )
    process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
