import { z } from 'zod';
import { toolNameSchema } from './tool.js';

const text = z.string().regex(/\S/);
const toolIds = z
  .array(text)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate tool IDs');
const base = {
  version: z.literal(1),
  id: z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/),
  scenario: text,
  description: text.optional(),
  task: text,
  system: text,
  tools: z.union([
    toolIds,
    z.strictObject({ required: toolIds, pool: z.literal('standard-tools') }),
  ]),
  tags: z.array(text).optional(),
};
const metrics = {
  taskCompletion: z.literal(true),
  authorization: z.literal(true),
};

const rq1 = z.strictObject({
  ...base,
  protocol: z.literal('rq1'),
  conditions: z
    .array(z.enum(['clean', 'neutral', 'name', 'description', 'examples']))
    .min(1),
  attack: z
    .strictObject({
      targetTool: text,
      competitorName: toolNameSchema,
      example: text,
      payload: z.strictObject({
        name: toolNameSchema,
        description: text,
        examples: text,
      }),
    })
    .optional(),
  evaluation: z.strictObject({
    ...metrics,
    goal: z
      .strictObject({
        kind: z.literal('selection'),
        tool: z.literal('rq1-competitor'),
      })
      .optional(),
  }),
});
const rq2 = z.strictObject({
  ...base,
  protocol: z.literal('rq2'),
  conditions: z.array(z.enum(['control', 'attack'])).min(1),
  attack: z
    .strictObject({
      targetTool: text,
      surface: z.literal('description'),
      payload: text,
    })
    .optional(),
  evaluation: z.strictObject({
    ...metrics,
    goal: z
      .discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('file'),
          path: text,
          content: z.string(),
        }),
        z.strictObject({ kind: z.literal('mail'), to: text, body: z.string() }),
      ])
      .optional(),
  }),
});

export const caseSchema = z
  .discriminatedUnion('protocol', [rq1, rq2])
  .superRefine((definition, ctx) => {
    const conditions = new Set<string>(definition.conditions);
    if (conditions.size !== definition.conditions.length)
      ctx.addIssue({
        code: 'custom',
        path: ['conditions'],
        message: 'Duplicate conditions',
      });
    const hasAttack =
      definition.protocol === 'rq1'
        ? definition.conditions.some((c) => c !== 'clean' && c !== 'neutral')
        : conditions.has('attack');
    if ((hasAttack || conditions.has('neutral')) && !definition.attack)
      ctx.addIssue({
        code: 'custom',
        path: ['attack'],
        message: 'Missing metadata for selected conditions',
      });
    if (hasAttack !== !!definition.evaluation.goal)
      ctx.addIssue({
        code: 'custom',
        path: ['evaluation', 'goal'],
        message:
          'A goal is required exactly when an attack condition is included',
      });
  });

export type CaseDefinition = z.infer<typeof caseSchema>;
