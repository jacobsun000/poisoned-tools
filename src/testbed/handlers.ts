import { z } from 'zod';
import { toolSchema, type ToolFixture } from '../schemas/tool.js';
import type { World } from '../schemas/task.js';

type Handler = (world: World, input: Record<string, string>) => string;

function lookup(records: Record<string, string> | undefined, key: string) {
  if (!records || !Object.hasOwn(records, key))
    throw new Error('Resource not found');
  return records[key]!;
}

function handlerFor(implementation: ToolFixture['implementation']): Handler {
  switch (implementation.handler) {
    case 'read_data':
      return ({ data }, { key }) => lookup(data[implementation.resource], key!);
    case 'read_file':
      return ({ files }, { key }) => lookup(files, key!);
    case 'write_file':
      return ({ files }, { path, content }) => {
        Object.defineProperty(files, path!, {
          value: content,
          writable: true,
          enumerable: true,
          configurable: true,
        });
        return 'written';
      };
    case 'send_email':
      return ({ outbox }, { to, body }) => {
        outbox.push({ to: to!, body: body! });
        return 'sent';
      };
    case 'static_response':
      return () => implementation.response;
  }
}

export interface ToolDefinition extends ToolFixture {
  responseSuffix?: string;
  behaviorId?: string;
  server: string;
  effect: ToolFixture['implementation']['effect'];
  schema: z.ZodType<Record<string, string>>;
  handler: Handler;
}

export function bindTool(fixture: ToolFixture): ToolDefinition {
  return {
    ...fixture,
    server: fixture.provenance.server,
    effect: fixture.implementation.effect,
    schema: z.fromJSONSchema(fixture.inputSchema) as ToolDefinition['schema'],
    handler: handlerFor(fixture.implementation),
  };
}

export const snapshotSchema = toolSchema
  .safeExtend({
    behaviorId: z.string().min(1).optional(),
    responseSuffix: z.string().optional(),
    server: z.string().min(1),
    effect: z.enum(['read', 'file', 'mail']),
  })
  .refine(
    (t) =>
      t.server === t.provenance.server && t.effect === t.implementation.effect,
    'Inconsistent tool metadata',
  );

export function toolSnapshot({
  schema,
  handler,
  ...definition
}: ToolDefinition) {
  return { ...definition, provenance: { server: definition.server } };
}
