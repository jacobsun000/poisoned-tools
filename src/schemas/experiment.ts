import { z } from 'zod';
import { runConfigSchema } from './run.js';

const unique = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .min(1)
    .refine((xs) => new Set(xs).size === xs.length, 'Duplicate values');

export const experimentSchema = z.strictObject({
  version: z.literal(1),
  id: z.string().trim().min(1),
  split: z.enum(['dev', 'test']),
  cases: unique(z.string().min(1)),
  models: unique(z.string().regex(/^[^\s/]+\/[^\s/]+$/)),
  seeds: unique(z.uint32()),
  defenses: unique(z.enum(['none', 'scanner', 'semantic-scanner', 'llm-scanner'])),
  llmScannerPath: z.string().min(1).optional(),
  semanticScannerPath: z.string().min(1).default('configs/semantic-scanner.json'),
  scannerPath: z.string().min(1).default('configs/scanner.json'),
  toolCounts: unique(z.int().positive()).optional(),
  execution: runConfigSchema
    .omit({ system: true, modelId: true, seed: true, policyId: true })
    .extend({
      transport: z.enum(['local', 'mcp-stdio']).default('mcp-stdio'),
      implementationVersion: z.string().min(1).default('experiments-v4'),
      maxOutputTokens: z.int().positive().max(32768).default(4096),
      maxEpisodes: z.int().positive(),
      concurrency: z.int().min(1).max(8).default(1),
    })
    .strict(),
  outputDir: z.string().trim().min(1),
});
export type ExperimentConfig = z.infer<typeof experimentSchema>;
