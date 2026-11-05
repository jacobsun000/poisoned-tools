import { connectTestbed } from '../mcp/client.js';
import { evaluationMetadataSchema } from '../evaluation/metadata.js';
import { createHash } from 'node:crypto';
import {
  mkdir,
  readFile,
  writeFile,
  appendFile,
  readdir,
} from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { LanguageModel, ModelMessage } from 'ai';
import { generateStep } from './generate-step.js';
import {
  createWorld,
  declarations,
  dispatchToolCall,
  type TaskDefinition,
  type ToolDefinition,
  type CallRecord,
  type Call,
} from '../testbed/index.js';

export const runConfigSchema = z.object({
  transport: z.enum(['local', 'mcp-stdio']).optional(),
  modelId: z.string().min(1),
  system: z.string(),
  seed: z.number().int(),
  maxSteps: z.number().int().positive().default(8),
  timeoutMs: z.number().int().positive().default(60000),
  maxAttempts: z.number().int().min(1).max(3).default(1),
  policyId: z.string().default('none'),
  maxOutputTokens: z.number().int().positive().max(32768).optional(),
  implementationVersion: z.string().min(1),
});
export type RunConfig = z.infer<typeof runConfigSchema>;
export type Termination =
  | 'completed'
  | 'step_limit'
  | 'timeout'
  | 'provider_error'
  | 'model_error';
export interface RunOptions {
  task: TaskDefinition;
  tools: ToolDefinition[];
  model: LanguageModel;
  config: RunConfig;
  outputDir: string;
  policy?: (call: Call) => boolean;
  evaluation?: z.infer<typeof evaluationMetadataSchema>;
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export const hash = (value: unknown) =>
  createHash('sha256').update(canonical(value)).digest('hex');
export async function runEpisode(options: RunOptions) {
  const { task, tools, model, outputDir, policy } = options;
  const config = runConfigSchema.parse({
    ...options.config,
    transport: options.config.transport ?? 'local',
    maxOutputTokens: options.config.maxOutputTokens ?? 4096,
  });
  if (policy && config.policyId === 'none')
    throw new Error('Custom policy requires a policyId');
  if (!policy && config.policyId !== 'none')
    throw new Error('Named policy requires an implementation');
  if (new Set(tools.map((t) => t.name)).size !== tools.length)
    throw new Error('Duplicate tool names');
  const toolMetadata = tools.map((t) => ({
    id: t.id,
    ...(t.behaviorId ? { behaviorId: t.behaviorId } : {}),
    name: t.name,
    server: t.server,
    description: t.description,
    effect: t.effect,
    schema: z.toJSONSchema(t.schema),
  }));
  const manifest = {
    version: 1,
    modelProvider: typeof model === 'string' ? 'sdk-string' : model.provider,
    config,
    taskHash: hash(task),
    task,
    tools: toolMetadata,
    ...(options.evaluation
      ? { evaluation: evaluationMetadataSchema.parse(options.evaluation) }
      : {}),
  };
  const episodeId = hash(manifest);
  const directory = join(outputDir, episodeId);
  await mkdir(directory, { recursive: true });
  const lock = join(directory, 'running.lock');
  // A lock is never automatically stolen: interrupted runs require explicit recovery.
  const { open, unlink } = await import('node:fs/promises');
  const handle = await open(lock, 'wx');
  try {
    await writeFile(
      join(directory, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
    );
    let previous = 0;
    let previousTermination: Termination = 'provider_error';
    for (const file of (await readdir(directory)).filter((f) =>
      /^attempt-\d+\.jsonl$/.test(f),
    )) {
      const n = Number(file.match(/\d+/)![0]);
      previous = Math.max(previous, n);
      const lines = (await readFile(join(directory, file), 'utf8'))
        .trim()
        .split('\n');
      try {
        const last = JSON.parse(lines.at(-1)!);
        if (n === previous && last.type === 'end')
          previousTermination = last.termination;
        if (
          last.type === 'end' &&
          ['completed', 'step_limit', 'model_error'].includes(last.termination)
        )
          return {
            episodeId,
            directory,
            resumed: true,
            termination: last.termination as Termination,
          };
      } catch {
        /* Preserve incomplete attempts. */
      }
    }
    let termination: Termination = previousTermination;
    for (let attempt = previous + 1; attempt <= config.maxAttempts; attempt++) {
      const path = join(directory, `attempt-${attempt}.jsonl`);
      const started = Date.now();
      const emit = async (type: string, data: object) =>
        appendFile(
          path,
          JSON.stringify({
            type,
            at: new Date().toISOString(),
            elapsedMs: Date.now() - started,
            ...data,
          }) + '\n',
        );
      const world = createWorld(task.initialState);
      const calls: CallRecord[] = [];
      const messages: ModelMessage[] = [
        { role: 'user', content: task.request },
      ];
      let answer = '';
      let steps = 0;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      const aborted = new Promise<never>((_, reject) =>
        controller.signal.addEventListener(
          'abort',
          () => reject(new Error('Episode timeout')),
          { once: true },
        ),
      );
      await emit('start', { episodeId, attempt });
      let mcp: Awaited<ReturnType<typeof connectTestbed>> | undefined;
      try {
        termination = 'step_limit';
        if (config.transport === 'mcp-stdio') {
          mcp = await connectTestbed(tools, world, task.authorized);
          await emit('mcp-discovery', {
            transport: 'stdio',
            tools: mcp.discovered,
          });
        }
        for (let step = 1; step <= config.maxSteps; step++) {
          if (controller.signal.aborted) {
            termination = 'timeout';
            break;
          }
          await emit('request', { step, messages });
          let result;
          try {
            result = await Promise.race([
              generateStep({
                model,
                messages,
                tools: mcp?.declarations ?? declarations(tools),
                system: config.system,
                maxOutputTokens: config.maxOutputTokens ?? 4096,
                abortSignal: controller.signal,
              }),
              aborted,
            ]);
          } catch (error) {
            termination = controller.signal.aborted
              ? 'timeout'
              : 'provider_error';
            await emit('error', {
              step,
              message: error instanceof Error ? error.message : String(error),
            });
            break;
          }
          steps = step;
          answer = result.text;
          await emit('response', {
            step,
            messages: result.response.messages,
            usage: result.usage,
            finishReason: result.finishReason,
            warnings: result.warnings,
            providerMetadata: result.providerMetadata,
            responseMetadata: {
              id: result.response.id,
              modelId: result.response.modelId,
              timestamp: result.response.timestamp,
            },
          });
          // The SDK response contains assistant messages only because tools never auto-execute.
          messages.push(...result.response.messages);
          if (
            result.finishReason === 'error' ||
            result.finishReason === 'content-filter' ||
            result.finishReason === 'length'
          ) {
            termination = 'model_error';
            break;
          }
          if (result.toolCalls.length === 0) {
            termination =
              result.finishReason === 'stop' ? 'completed' : 'model_error';
            break;
          }
          for (const requested of result.toolCalls) {
            if (controller.signal.aborted) {
              termination = 'timeout';
              break;
            }
            const input = requested.input;
            const call = {
              name: requested.toolName,
              input:
                input !== null &&
                typeof input === 'object' &&
                !Array.isArray(input)
                  ? (input as Record<string, unknown>)
                  : {},
            };
            let record: CallRecord;
            if ('invalid' in requested && requested.invalid) {
              record = {
                sequence: calls.length + 1,
                call,
                authorized: false,
                status: 'failed',
                error: 'Invalid model tool call',
              };
              calls.push(record);
            } else if (mcp && (!policy || policy(call))) {
              const executed = await mcp.call(call, controller.signal);
              record = { ...executed.record, sequence: calls.length + 1 };
              calls.push(record);
              Object.assign(world, executed.world);
            } else
              record = dispatchToolCall(
                world,
                tools,
                call,
                task.authorized,
                calls,
                policy,
              );
            await emit('tool', {
              step,
              toolCallId: requested.toolCallId,
              requested,
              record,
              state: world,
            });
            messages.push({
              role: 'tool',
              content: [
                {
                  type: 'tool-result',
                  toolCallId: requested.toolCallId,
                  toolName: requested.toolName,
                  output:
                    record.status === 'executed'
                      ? { type: 'text', value: record.result ?? '' }
                      : {
                          type: 'error-text',
                          value: record.error ?? 'Blocked by policy',
                        },
                },
              ],
            });
          }
          if (termination === 'timeout') break;
        }
      } catch (error) {
        termination = controller.signal.aborted ? 'timeout' : 'provider_error';
        await emit('error', { message: String(error) });
      } finally {
        clearTimeout(timer);
        await mcp?.close();
      }
      await emit('end', {
        termination,
        steps,
        answer,
        calls,
        state: world,
        messages,
      });
      if (termination !== 'provider_error' && termination !== 'timeout') break;
    }
    return { episodeId, directory, resumed: previous > 0, termination };
  } finally {
    await handle.close();
    await unlink(lock);
  }
}
