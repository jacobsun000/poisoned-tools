import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  calibrate,
  scannerFixtureSchema,
  scanDescription,
} from './defenses/scanner.js';
async function main() {
  const fixtures = z
    .array(scannerFixtureSchema)
    .parse(
      JSON.parse(await readFile('fixtures/scanner/development.json', 'utf8')),
    );
  const config = calibrate(fixtures);
  await writeFile('configs/scanner.json', JSON.stringify(config, null, 2));
  console.log(
    JSON.stringify(
      {
        config,
        samples: fixtures.map((f) => ({
          id: f.id,
          ...scanDescription(f.description),
        })),
      },
      null,
      2,
    ),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
