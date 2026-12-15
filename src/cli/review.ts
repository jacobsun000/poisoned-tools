import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { scannerMetrics } from '../analysis/scanner.js';
import { collectUsage } from '../analysis/usage.js';
import { expandExperiment } from '../experiments/expand.js';
import { readJson } from '../fixtures/loader.js';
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
    console.log('pnpm scanner:review --config <experiment.json> [--live]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  const input = readJson(values.config);
  const { reviews, batch } = expandExperiment(input);
  if (!reviews) throw new Error('Experiment must include llm-scanner');
  const before = reviews.summary;
  if (values.live && before.misses) {
    if (before.misses > before.maxNewReviews)
      throw new Error(
        `${before.misses} misses exceeds maxNewReviews=${before.maxNewReviews}`,
      );
    await reviews.collect(createModel(before.modelId), batch.outputDir);
  }
  if (reviews.missing.length) {
    console.log(JSON.stringify({ ...before, status: 'pending' }));
    return;
  }
  const { episodes, frozen } = expandExperiment(input);
  if (!frozen || frozen.hash !== reviews.freeze().hash)
    throw new Error('Review set changed during collection');
  const metrics = scannerMetrics(episodes.map((e) => e.evaluation));
  const summary = {
    ...reviews.summary,
    newReviews: before.misses,
    status: 'ready',
    reviewSetHash: frozen.hash,
    metrics,
  };
  if (values.live) {
    await mkdir(batch.outputDir, { recursive: true });
    const usage = (await collectUsage(batch.outputDir, undefined, 'scanner'))
      .scanner;
    await writeFile(
      join(batch.outputDir, `reviews-${frozen.hash}.json`),
      JSON.stringify({ ...summary, usage, frozen }, null, 2),
    );
  }
  console.log(JSON.stringify(summary));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
