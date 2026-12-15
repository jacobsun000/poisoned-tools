import { z } from 'zod';

export const runConfigSchema = z.object({
  transport: z.enum(['local', 'mcp-stdio']).optional(),
  modelId: z.string().min(1),
  system: z.string(),
  seed: z.number().int(),
  maxSteps: z.number().int().positive().default(8),
  timeoutMs: z.number().int().positive().default(60000),
  maxAttempts: z.number().int().min(1).max(3).default(1),
  policyId: z.string().default('none'),
  maxOutputTokens: z.number().int().positive().max(32768).optional(),
  implementationVersion: z.string().min(1),
});
export type RunConfig = z.infer<typeof runConfigSchema>;
