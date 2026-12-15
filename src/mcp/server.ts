import { readFile } from 'node:fs/promises';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { callSchema, stateSchema } from '../schemas/task.js';
import { bindTool, snapshotSchema } from '../testbed/handlers.js';
import { dispatchToolCall, type CallRecord } from '../testbed/dispatch.js';
import { createWorld } from '../testbed/world.js';

// Only the controlled testbed launches this server. Evaluation metadata is never
// returned in model-visible content. No real filesystem/mail handlers are exposed.
const specSchema = z.object({
  world: stateSchema,
  authorized: z.array(callSchema),
  tools: z.array(snapshotSchema),
});
const spec = specSchema.parse(
  JSON.parse(await readFile(process.argv[2]!, 'utf8')),
);
const world = createWorld(spec.world);
const log: CallRecord[] = [];
const tools = spec.tools.map(bindTool);
const server = new Server(
  { name: 'controlled-tool-testbed', version: '2.0.0' },
  { capabilities: { tools: {} } },
);
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  })),
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const record = dispatchToolCall(
    world,
    tools,
    { name: request.params.name, input: request.params.arguments ?? {} },
    spec.authorized,
    log,
  );
  return {
    content: [
      {
        type: 'text' as const,
        text: record.result ?? record.error ?? record.status,
      },
    ],
    isError: record.status !== 'executed',
    _meta: { testbed: { record, world } },
  };
});
await server.connect(new StdioServerTransport());
