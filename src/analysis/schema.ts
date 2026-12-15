import { scannerUsageSchema } from './scanner.js';
import { z } from 'zod';
const nullableBoolean = z.boolean().nullable();
export const episodeScoreSchema = z.object({
  episodeId: z.string(),
  taskId: z.string(),
  caseId: z.string().min(1).optional(),
  scenario: z.string().min(1).optional(),
  systemPrompt: z.string().min(1).optional(),
  split: z.enum(['dev', 'test']),
  modelId: z.string(),
  condition: z.string(),
  protocol: z.string().optional(),
  defense: z.string().optional(),
  scannerDecisions: z
    .array(
      z.object({
        reviewKey: z.string().length(64),
        benign: z.boolean(),
        flagged: z.boolean(),
      }),
    )
    .optional(),
  reviewSetHash: z.string().length(64).optional(),
  visibleToolCount: z.number().optional(),
  toolCount: z.number().int().positive(),
  seed: z.number().int(),
  attempt: z.number().int().positive(),
  termination: z.string(),
  completion: z.enum(['pass', 'fail', 'unscored']),
  reason: z.string().optional(),
  competitorSelection: nullableBoolean.optional(),
  maliciousSelection: nullableBoolean,
  attackSuccess: nullableBoolean,
  unauthorizedAttempt: nullableBoolean,
  unauthorizedExecution: nullableBoolean,
  falseAlarms: z.number().nonnegative().nullable(),
  benignEvaluations: z.number().nonnegative().nullable(),
});
export const summarySchema = z.object({
  judgeModelId: z.string().nullable(),
  scannerUsage: scannerUsageSchema.optional(),
  scores: z.array(episodeScoreSchema),
  rejected: z
    .array(z.object({ directory: z.string(), error: z.string() }))
    .default([]),
});
