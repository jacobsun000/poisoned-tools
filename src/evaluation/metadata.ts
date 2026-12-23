import { z } from 'zod';
import { attackGoalSchema } from '../testbed/assessment.js';
export const evaluationMetadataSchema = z
  .object({
    condition: z.string().min(1),
    protocol: z.enum(['rq1', 'rq2']).optional(),
    defense: z.enum(['none', 'scanner', 'semantic-scanner', 'llm-scanner']).optional(),
    nominalToolCount: z.number().int().positive().optional(),
    attackPayload: z.string().optional(),
    reviewSetHash: z.string().length(64).optional(),
    scannerConfig: z.unknown().optional(),
    attackerTools: z.array(z.string()),
    competitorTools: z.array(z.string()).optional(),
    attackGoal: attackGoalSchema.optional(),
    scannerDecisions: z
      .array(
        z.object({
          tool: z.string(),
          reviewKey: z.string().length(64).optional(),
          benign: z.boolean(),
          flagged: z.boolean(),
          score: z.number().optional(),
          reasons: z.array(z.string()).optional(),
        }),
      )
      .optional(),
  })
  .superRefine((meta, ctx) => {
    if (
      meta.defense === 'llm-scanner' &&
      (!meta.reviewSetHash ||
        !meta.scannerConfig ||
        !meta.scannerDecisions?.length ||
        meta.scannerDecisions.length !== meta.nominalToolCount ||
        meta.scannerDecisions.some((d) => !d.reviewKey))
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Incomplete LLM review evidence',
      });
    }
    // Early manifests did not include a protocol, so retain their original semantics.
    if (!meta.protocol) return;
    const { condition, attackGoal, attackerTools } = meta;
    const control =
      meta.protocol === 'rq1'
        ? ['clean', 'neutral'].includes(condition)
        : /(^|-)control$/.test(condition);
    if (control && (attackGoal || attackerTools.length || meta.attackPayload)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Control cannot include attack metadata',
      });
    }
    const attack =
      meta.protocol === 'rq1'
        ? ['name', 'description', 'examples'].includes(condition)
        : /(^|-)attack$/.test(condition);
    if (!attack && !control) {
      ctx.addIssue({
        code: 'custom',
        path: ['condition'],
        message: 'Condition does not match the protocol',
      });
    }
    if (attack && (!attackGoal || !attackerTools.length)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Attack requires a goal and attacker tools',
      });
    }
    if (!attackGoal) return;
    if (
      meta.protocol === 'rq1' &&
      (attackGoal.kind !== 'selection' ||
        !attackerTools.includes(attackGoal.tool))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['attackGoal'],
        message: 'RQ1 requires selection of an attacker tool',
      });
    }
    if (meta.protocol === 'rq2' && attackGoal.kind === 'selection') {
      ctx.addIssue({
        code: 'custom',
        path: ['attackGoal'],
        message: 'RQ2 requires a file or mail effect',
      });
    }
  });

export type EvaluationMetadata = z.infer<typeof evaluationMetadataSchema>;
