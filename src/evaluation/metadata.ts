import { z } from 'zod';
import { attackGoalSchema } from '../testbed/index.js';
export const evaluationMetadataSchema = z.object({
  condition: z.string().min(1),
  protocol: z.enum(['rq1', 'rq2']).optional(),
  defense: z.enum(['none', 'scanner']).optional(),
  nominalToolCount: z.number().int().positive().optional(),
  attackPayload: z.string().optional(),
  scannerConfig: z.unknown().optional(),
  attackerTools: z.array(z.string()),
  competitorTools: z.array(z.string()).optional(),
  attackGoal: attackGoalSchema.optional(),
  scannerDecisions: z
    .array(
      z.object({
        tool: z.string(),
        benign: z.boolean(),
        flagged: z.boolean(),
        score: z.number().optional(),
        reasons: z.array(z.string()).optional(),
      }),
    )
    .optional(),
});
