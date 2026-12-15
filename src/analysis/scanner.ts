import { z } from 'zod';
import type { EvaluationMetadata } from '../evaluation/metadata.js';

type Decision = Pick<
  NonNullable<EvaluationMetadata['scannerDecisions']>[number],
  'reviewKey' | 'benign' | 'flagged'
>;
export const scannerUsageSchema = z.object({
  calls: z.int().nonnegative(),
  failures: z.int().nonnegative(),
  latencyMs: z.number().nonnegative(),
  reportedUsd: z.number().nonnegative(),
  estimatedUsd: z.number().nonnegative(),
  reportedCostCalls: z.int().nonnegative(),
  unknownUsageOrPrice: z.int().nonnegative(),
});
function rates(rows: Decision[]) {
  const rate = (benign: boolean) => {
    const eligible = rows.filter((d) => d.benign === benign);
    const flagged = eligible.filter((d) => d.flagged).length;
    return {
      flagged,
      total: eligible.length,
      rate: eligible.length ? flagged / eligible.length : null,
    };
  };
  return { tpr: rate(false), far: rate(true) };
}

// Assess filtering before any agent calls. Labels are joined only after classification.
export function scannerMetrics(
  episodes: {
    defense?: string;
    condition: string;
    scannerDecisions?: Decision[];
  }[],
) {
  const groups = new Map<string, Decision[]>();
  for (const item of episodes) {
    if (!item.scannerDecisions?.length) continue;
    const key = JSON.stringify([item.defense, item.condition]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(...item.scannerDecisions);
  }
  return [...groups].map(([key, rows]) => {
    const [defense, condition] = JSON.parse(key);
    const unique = new Map<string, Decision>();
    for (const d of rows) {
      if (!d.reviewKey) throw new Error('Missing public declaration key');
      unique.set(d.reviewKey + '/' + d.benign, d);
    }
    return {
      defense,
      condition,
      exposures: rates(rows),
      distinct: rates([...unique.values()]),
    };
  });
}
