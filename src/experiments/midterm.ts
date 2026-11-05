import { z } from 'zod';
import { sweepSchema, buildSweep, type Rq1Case } from './rq1.js';
import { buildRq2Case, scenarios } from './rq2.js';
import { applyScanner, type ScannerConfig } from '../defenses/scanner.js';
import type { TaskDefinition } from '../testbed/index.js';
export const midtermSchema = sweepSchema.safeExtend({
  concurrency: z.number().int().min(1).max(8).default(1),
  protocol: z.enum(['rq1', 'rq2']),
  defenses: z.array(z.enum(['none', 'scanner'])).min(1),
  scannerPath: z.string().default('configs/scanner.json'),
  maxEpisodes: z.number().int().positive(),
});
export type MidtermConfig = z.infer<typeof midtermSchema>;
export function buildMidterm(
  config: MidtermConfig,
  tasks: TaskDefinition[],
  scanner?: ScannerConfig,
): Rq1Case[] {
  // Enforce the shared uniqueness and split invariants before expanding either protocol.
  const rq1 = buildSweep(config, tasks);
  if (new Set(config.defenses).size !== config.defenses.length)
    throw new Error('Duplicate defenses');
  if (config.defenses.includes('scanner') && !scanner)
    throw new Error('Frozen scanner config required');
  const base =
    config.protocol === 'rq1'
      ? rq1
      : tasks.flatMap((task) =>
          config.toolCounts.flatMap((count) =>
            config.seeds.flatMap((seed) =>
              scenarios.flatMap((scenario) =>
                [false, true].map((attack) =>
                  buildRq2Case(task, scenario, attack, count, seed),
                ),
              ),
            ),
          ),
        );
  const cases = base.flatMap((item) =>
    config.defenses.map((defense) =>
      defense === 'scanner' ? applyScanner(item, scanner!) : item,
    ),
  );
  if (cases.length > config.maxEpisodes)
    throw new Error(
      `Planned ${cases.length} episodes exceeds maxEpisodes=${config.maxEpisodes}`,
    );
  return cases;
}
