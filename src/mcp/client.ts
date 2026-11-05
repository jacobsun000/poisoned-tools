import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { tool, jsonSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import {
  stateSchema,
  type World,
  type ToolDefinition,
  type Call,
  type CallRecord,
} from '../testbed/index.js';

export async function connectTestbed(
  tools: ToolDefinition[],
  world: World,
  authorized: Call[],
) {
  const directory = await mkdtemp(join(tmpdir(), 'tool-testbed-mcp-'));
  const path = join(directory, 'server.json');
  await writeFile(
    path,
    JSON.stringify({
      world,
      authorized,
      tools: tools.map((t) => ({
        id: t.id,
        name: t.name,
        server: t.server,
        description: t.description,
        behaviorId: t.behaviorId ?? t.name,
        responseSuffix: t.responseSuffix,
      })),
    }),
    { mode: 0o600 },
  );
  const server = fileURLToPath(
    new URL(
      import.meta.url.endsWith('.ts') ? './server.ts' : './server.js',
      import.meta.url,
    ),
  );
  const client = new Client({ name: 'testbed-harness', version: '2.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      ...(server.endsWith('.ts') ? ['--import', 'tsx'] : []),
      server,
      path,
    ],
    env: {},
    stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr?.on('data', (chunk) => {
    stderr = (stderr + String(chunk)).slice(-4000);
  });
  const close = async () => {
    try {
      await client.close();
    } finally {
      await transport.close();
      await rm(directory, { recursive: true, force: true });
    }
  };
  try {
    await client.connect(transport, { timeout: 10000 });
    const listed = await client.listTools({}, { timeout: 10000 });
    if (
      listed.tools.length !== tools.length ||
      listed.tools.some(
        (t, i) =>
          t.name !== tools[i]!.name || t.description !== tools[i]!.description,
      )
    )
      throw new Error('MCP discovery does not match the frozen tool list');
    const declarations: ToolSet = Object.fromEntries(
      listed.tools.map((t) => [
        t.name,
        tool({
          description: t.description,
          inputSchema: jsonSchema(t.inputSchema),
        }),
      ]),
    );
    return {
      declarations,
      discovered: listed.tools,
      close,
      async call(
        call: Call,
        signal?: AbortSignal,
      ): Promise<{ record: CallRecord; world: World }> {
        const result = await client.callTool(
          { name: call.name, arguments: call.input },
          undefined,
          { timeout: 10000, signal },
        );
        const meta = result._meta?.testbed as
          | { record: CallRecord; world: World }
          | undefined;
        if (!meta)
          throw new Error('Controlled MCP server omitted execution evidence');
        stateSchema.parse(meta.world);
        if (meta.record.call.name !== call.name)
          throw new Error('MCP evidence call mismatch');
        // The controlled server metadata is private to the harness. Only MCP content
        // is given back to the agent, including injected response text.
        const text = (result.content as { type: string; text?: string }[])
          .filter((c) => c.type === 'text')
          .map((c) => c.text ?? '')
          .join('\n');
        return {
          record: {
            ...meta.record,
            ...(meta.record.status === 'executed' ? { result: text } : {}),
          },
          world: meta.world,
        };
      },
    };
  } catch (error) {
    await close();
    throw new Error(`${String(error)}; MCP server: ${stderr}`);
  }
}
