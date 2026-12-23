import type { ExperimentCase } from '../experiments/types.js';
import { connectTestbed } from '../mcp/client.js';
import { evaluationMetadataSchema } from '../evaluation/metadata.js';
import { hash } from '../hash.js';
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
  toolSnapshot,
  createWorld,
  declarations,
  dispatchToolCall,
  type TaskDefinition,
  type ToolDefinition,
  type CallRecord,
  type Call,
} from '../testbed/index.js';

import { runConfigSchema, type RunConfig } from '../schemas/run.js';
export { hash, runConfigSchema, type RunConfig };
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
export interface ExperimentRun {
  experiment: ExperimentCase;
  model: LanguageModel;
}

function resolveRun(input: RunOptions | ExperimentRun): RunOptions {
  if (!('experiment' in input)) return input;
  const { experiment: item, model } = input;
  return {
    model,
    task: item.task,
    tools: item.tools,
    evaluation: item.evaluation,
    outputDir: item.batch.outputDir,
    config: runConfigSchema.parse({
      ...item.batch.execution,
      modelId: item.modelId,
      system: item.system,
      seed: item.seed,
    }),
  };
}

export function snapshotCase({
  definition,
  tools,
  system,
  task,
}: ExperimentCase['resolved']) {
  return { definition, system, task, tools: tools.map(toolSnapshot) };
}

function provenance(item: ExperimentCase) {
  const {
    caseId,
    scenario,
    protocol,
    condition,
    defense,
    modelId,
    seed,
    batch,
    scanner,
  } = item;
  const { definition, tools } = snapshotCase(item.resolved);
  return {
    version: 4,
    caseId,
    scenario,
    protocol,
    condition,
    defense,
    modelId,
    seed,
    referenceEffect: tools.find((t) => t.id === item.task.intendedTool)!.effect,
    resolved: { definition, tools },
    batch,
    ...(scanner ? { scanner } : {}),
    hashes: {
      case: hash(definition),
      task: hash(item.task),
      tools: hash(tools),
      config: hash(batch),
      scanner: hash(scanner ?? null),
      ...(item.evaluation.reviewSetHash
        ? { reviews: item.evaluation.reviewSetHash }
        : {}),
    },
  };
}

export function prepareEpisode(input: RunOptions | ExperimentRun) {
  if (
    'experiment' in input &&
    input.experiment.defense === 'semantic-scanner' && input.experiment.pendingEmbeddings
  ) throw new Error('Missing frozen OpenAI embeddings');
  if (
    'experiment' in input &&
    input.experiment.defense === 'llm-scanner' &&
    (input.experiment.pendingReviews ||
      !input.experiment.evaluation.reviewSetHash)
  )
    throw new Error('Missing frozen LLM reviews');
  const options = resolveRun(input);
  const { task, tools, model, policy } = options;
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
    ...toolSnapshot(t),
    schema: t.inputSchema,
  }));
  const manifest = {
    ...('experiment' in input ? provenance(input.experiment) : { version: 1 }),
    modelProvider: typeof model === 'string' ? 'sdk-string' : model.provider,
    config,
    taskHash: hash(task),
    task,
    tools: toolMetadata,
    ...(options.evaluation
      ? { evaluation: evaluationMetadataSchema.parse(options.evaluation) }
      : {}),
  };
  return { manifest, config, options, episodeId: hash(manifest) };
}

export async function runEpisode(input: RunOptions | ExperimentRun) {
  const { manifest, config, options, episodeId } = prepareEpisode(input);
  const { task, tools, model, outputDir, policy } = options;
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
