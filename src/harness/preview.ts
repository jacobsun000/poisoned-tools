import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { jsonSchema, tool, type ModelMessage, type ToolSet } from 'ai';
import { z } from 'zod';
import type { ExperimentCase } from '../experiments/types.js';
import { createModel } from '../providers/openrouter.js';
import { declarations, mcpDeclarations } from '../testbed/index.js';
import { generateStep } from './generate-step.js';
import { prepareEpisode, runConfigSchema, type RunConfig } from './run.js';

// Serialize with the live adapter. Only the JSON body crosses this boundary.
function capture(
  config: Pick<RunConfig, 'modelId' | 'system' | 'maxOutputTokens'>,
) {
  let request: unknown;
  const model = createModel(
    config.modelId,
    { OPENROUTER_API_KEY: 'offline-preview' },
    async (_url, init) => {
      request = JSON.parse(String(init?.body));
      return Response.json({
        id: 'offline',
        model: config.modelId,
        created: 1,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'preview' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      });
    },
  );
  return {
    model,
    async serialize(messages: ModelMessage[], tools: ToolSet) {
      await generateStep({
        model,
        messages,
        tools,
        system: config.system,
        maxOutputTokens: config.maxOutputTokens ?? 4096,
      });
      if (!request) throw new Error('SDK produced no request');
      return request;
    },
  };
}

export async function previewEpisode(experiment: ExperimentCase) {
  const adapter = capture({
    modelId: experiment.modelId,
    system: experiment.system,
    maxOutputTokens: experiment.batch.execution.maxOutputTokens,
  });
  const { manifest, episodeId, config } = prepareEpisode({
    experiment,
    model: adapter.model,
  });
  const declare =
    config.transport === 'mcp-stdio' ? mcpDeclarations : declarations;
  const request = await adapter.serialize(
    [{ role: 'user', content: experiment.task.request }],
    declare(experiment.tools),
  );
  return { source: 'first-turn', episodeId, manifest, request };
}

export async function previewTrace(path: string, step: number) {
  const manifest = JSON.parse(
    await readFile(join(dirname(path), 'manifest.json'), 'utf8'),
  );
  const config = runConfigSchema.parse(manifest.config);
  const events = (await readFile(path, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const turn = events.find((e) => e.type === 'request' && e.step === step);
  if (!turn) throw new Error(`No request for step ${step}`);
  const discovered = events.find((e) => e.type === 'mcp-discovery');
  const frozen = z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        inputSchema: z.record(z.string(), z.unknown()).optional(),
        schema: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .parse(discovered?.tools ?? manifest.tools);
  const tools = Object.fromEntries(
    frozen.map((t) => {
      const schema = t.inputSchema ?? t.schema;
      if (!schema) throw new Error(`Missing schema for ${t.name}`);
      return [
        t.name,
        tool({
          description: t.description,
          inputSchema:
            config.transport === 'mcp-stdio'
              ? jsonSchema(schema)
              : z.fromJSONSchema(schema),
        }),
      ];
    }),
  );
  const request = await capture(config).serialize(turn.messages, tools);
  return { source: 'trace', step, request };
}
