import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { requestOpenAiEmbeddings } from '../defenses/openai-embeddings.js';
import { expandExperiment } from '../experiments/expand.js';
import { embeddingKey, semanticRules, semanticRuleHash, semanticScannerConfigSchema, validateSemanticSnapshot } from '../defenses/semantic-scanner.js';
import { readJson } from '../fixtures/loader.js';

async function main() {
  const args = process.argv.slice(2);
  if (args[0] !== '--config' || !args[1]) throw new Error('Usage: pnpm semantic:prepare --config <experiment.json> [--live]');
  const batch = JSON.parse(await readFile(args[1], 'utf8'));
  const config = semanticScannerConfigSchema.parse(readJson(batch.semanticScannerPath ?? 'configs/semantic-scanner.json'));
  if (config.ruleHash !== semanticRuleHash) throw new Error('Semantic rules changed');
  const baseline = { ...batch, defenses: ['none'] };
  const { episodes } = expandExperiment(baseline);
  const texts = [...new Set([...semanticRules.map((rule) => rule.text), ...episodes.flatMap((episode) => episode.tools.map((tool) => tool.description))])];
  console.log(JSON.stringify({ model: config.model, dimensions: config.dimensions, texts: texts.length, snapshotPath: config.snapshotPath, live: args.includes('--live') }));
  if (!args.includes('--live')) return;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('Set OPENAI_API_KEY before a live embedding preparation');
  const embeddings = await requestOpenAiEmbeddings(texts, config, key);
  const vectors = Object.fromEntries(texts.map((text, i) => [embeddingKey(text), embeddings[i]!]));
  const snapshot = validateSemanticSnapshot({ version: 1, model: config.model, dimensions: config.dimensions,
    ruleHash: config.ruleHash, vectors }, config);
  await mkdir(dirname(config.snapshotPath), { recursive: true });
  await writeFile(config.snapshotPath, JSON.stringify(snapshot) + '\n');
  console.log(JSON.stringify({ saved: config.snapshotPath, vectors: Object.keys(vectors).length }));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
