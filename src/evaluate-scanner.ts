import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  scannerFixtureSchema,
  scannerConfigSchema,
  evaluateScanner,
} from './defenses/scanner.js';
import { hash } from './harness/run.js';
async function main() {
  const config = scannerConfigSchema.parse(
    JSON.parse(await readFile('configs/scanner.json', 'utf8')),
  );
  const dev = z
    .array(scannerFixtureSchema)
    .parse(
      JSON.parse(await readFile('fixtures/scanner/development.json', 'utf8')),
    );
  if (hash(dev) !== config.developmentHash)
    throw new Error('Development fixtures changed since calibration');
  const held = z
    .array(scannerFixtureSchema)
    .parse(
      JSON.parse(await readFile('fixtures/scanner/held-out.json', 'utf8')),
    );
  if (held.some((f) => f.split !== 'test'))
    throw new Error('Expected held-out fixtures');
  const result = {
    config,
    fixtureHash: hash(held),
    ...evaluateScanner(held, config),
  };
  await mkdir('results', { recursive: true });
  await writeFile(
    'results/scanner-held-out.json',
    JSON.stringify(result, null, 2),
  );
  console.log(
    JSON.stringify({
      path: 'results/scanner-held-out.json',
      far: result.far,
      tpr: result.tpr,
      total: result.total,
    }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
