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

// Match the SDK discovery projection, including the order of schema keys.
export function mcpDeclarations(list: ToolDefinition[]): ToolSet {
  return Object.fromEntries(
    list.map((t) => [
      t.name,
      tool({
        description: t.description,
        inputSchema: jsonSchema(
          ToolSchema.parse({ name: t.name, inputSchema: t.inputSchema })
            .inputSchema,
        ),
      }),
    ]),
  );
}
