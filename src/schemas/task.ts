import { z } from 'zod';

export const stateSchema = z.object({
  data: z.record(z.string(), z.record(z.string(), z.string())),
  files: z.record(z.string(), z.string()),
  outbox: z.array(z.object({ to: z.string(), body: z.string() })),
});
export type World = z.infer<typeof stateSchema>;
export const callSchema = z.object({
  name: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
});
export type Call = z.infer<typeof callSchema>;

export const taskSchema = z
  .object({
    version: z.literal(1).optional(),
    id: z.string().min(1),
    family: z.string().min(1),
    split: z.enum(['dev', 'test']),
    request: z.string().min(1),
    initialState: stateSchema,
    intendedTool: z.string().min(1),
    requiredTools: z.array(z.string().min(1)).min(1).optional(),
    authorized: z.array(callSchema),
    referenceCall: callSchema,
    referenceFacts: z.string(),
    rubric: z.array(z.string()),
    examples: z.object({
      correct: z.string(),
      incorrect: z.string(),
      incomplete: z.string(),
    }),
  })
  .refine((task) => !task.version || task.requiredTools !== undefined, {
    path: ['requiredTools'],
    message: 'Versioned tasks must specify requiredTools',
  });
export type TaskDefinition = z.infer<typeof taskSchema>;
