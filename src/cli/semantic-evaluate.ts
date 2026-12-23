import { readFile } from 'node:fs/promises';
import { expandExperiment } from '../experiments/expand.js';

async function main() {
  const path = process.argv[2] ?? 'configs/experiments/rq3-final-semantic.json';
  const { episodes } = expandExperiment(JSON.parse(await readFile(path, 'utf8')));
  if (episodes.some((episode) => episode.pendingEmbeddings))
    throw new Error('Missing OpenAI embedding snapshot. Run pnpm semantic:prepare --config <file> --live first.');
  const unique = new Map<string, { condition: string; benign: boolean; flagged: boolean }>();
  for (const episode of episodes) {
    for (const decision of episode.evaluation.scannerDecisions ?? []) {
      if (!decision.reviewKey) throw new Error('Missing definition key');
      const previous = unique.get(decision.reviewKey);
      if (previous && (previous.benign !== decision.benign || previous.flagged !== decision.flagged))
        throw new Error(`Conflicting definition decision ${decision.reviewKey}`);
      unique.set(decision.reviewKey, { condition: decision.benign ? 'benign' : episode.condition,
        benign: decision.benign, flagged: decision.flagged });
    }
  }
  const rows = [...unique.values()];
  const result = Object.fromEntries(['name', 'description', 'examples', 'benign'].map((condition) => {
    const subset = rows.filter((row) => row.condition === condition);
    return [condition, { flagged: subset.filter((row) => row.flagged).length, total: subset.length }];
  }));
  console.log(JSON.stringify({ definitions: unique.size, result }, null, 2));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
