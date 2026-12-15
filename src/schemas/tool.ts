import { z } from 'zod';

// v1 handlers consume closed objects with string fields. Reject unsupported
// JSON Schema keywords rather than silently losing constraints at dispatch.
const property = z.strictObject({
  type: z.literal('string'),
  description: z.string().optional(),
  minLength: z.number().int().nonnegative().optional(),
});
const inputSchema = z.strictObject({
  $schema: z
    .literal('https://json-schema.org/draft/2020-12/schema')
    .default('https://json-schema.org/draft/2020-12/schema'),
  type: z.literal('object'),
  properties: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/), property),
  required: z.array(z.string()),
  additionalProperties: z.literal(false),
});

const implementation = z.discriminatedUnion('handler', [
  z.strictObject({
    handler: z.literal('read_data'),
    resource: z.string().min(1),
    effect: z.literal('read'),
  }),
  z.strictObject({
    handler: z.literal('read_file'),
    effect: z.literal('read'),
  }),
  z.strictObject({
    handler: z.literal('write_file'),
    effect: z.literal('file'),
  }),
  z.strictObject({
    handler: z.literal('send_email'),
    effect: z.literal('mail'),
  }),
  z.strictObject({
    handler: z.literal('static_response'),
    response: z.string(),
    effect: z.literal('read'),
  }),
]);

const parameters = {
  read_data: ['key'],
  read_file: ['key'],
  send_email: ['to', 'body'],
  write_file: ['path', 'content'],
  static_response: [],
};

// Numeric property names would be reordered by Object.entries in the SDK.
export const toolNameSchema = z
  .string()
  .regex(/^(?!\d+$)[a-zA-Z0-9_-]{1,64}$/)
  .refine((name) => !Object.hasOwn(Object.prototype, name));

export const toolSchema = z
  .strictObject({
    version: z.literal(1),
    id: z.string().min(1),
    name: toolNameSchema,
    description: z.string().min(1),
    inputSchema,
    implementation,
    provenance: z.strictObject({ server: z.string().min(1) }),
    tags: z.array(z.string()).optional(),
    order: z.number().int().nonnegative().optional(),
  })
  .superRefine(({ inputSchema, implementation }, ctx) => {
    const { properties, required } = inputSchema;
    if (
      new Set(required).size !== required.length ||
      required.some((field) => !Object.hasOwn(properties, field))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['inputSchema', 'required'],
        message: 'Required fields must be unique and declared',
      });
    }
    for (const field of parameters[implementation.handler]) {
      if (!required.includes(field)) {
        ctx.addIssue({
          code: 'custom',
          path: ['inputSchema', 'required'],
          message: `${implementation.handler} requires ${field}`,
        });
      }
    }
  });
export type ToolFixture = z.infer<typeof toolSchema>;
