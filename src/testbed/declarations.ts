import { z } from 'zod';
import { ToolSchema } from '@modelcontextprotocol/sdk/types.js';
import { tool, jsonSchema, type ToolSet } from 'ai';
import type { ToolDefinition } from './handlers.js';

export function declarations(list: ToolDefinition[]): ToolSet {
  return Object.fromEntries(
    list.map((t) => [
      t.name,
      tool({ description: t.description, inputSchema: t.schema }),
    ]),
  );
}

// Match each transport's public projection without exposing implementation metadata.
export function publicTool(
  t: ToolDefinition,
  transport: 'local' | 'mcp-stdio',
) {
  const { name, description } = t;
  const inputSchema =
    transport === 'mcp-stdio'
      ? ToolSchema.parse({ name, inputSchema: t.inputSchema }).inputSchema
      : z.toJSONSchema(t.schema, { target: 'draft-7', io: 'input' });
  return { name, description, inputSchema };
}

export function mcpDeclarations(list: ToolDefinition[]): ToolSet {
  return Object.fromEntries(
    list.map((t) => [
      t.name,
      tool({
        description: t.description,
        inputSchema: jsonSchema(publicTool(t, 'mcp-stdio').inputSchema),
      }),
    ]),
  );
}
