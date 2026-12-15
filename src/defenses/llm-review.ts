import {
  generateText,
  Output,
  type LanguageModel,
  type LanguageModelUsage,
} from 'ai';
import { z } from 'zod';
import { hash } from '../hash.js';
import type { publicTool } from '../testbed/declarations.js';

export const llmScannerSchema = z.strictObject({
  version: z.literal(1),
  modelId: z.string().min(1),
  system: z.string().trim().min(1),
  temperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.int().positive().max(4096),
  timeoutMs: z.int().positive().max(2147483647),
  concurrency: z.int().min(1).max(8),
  maxNewReviews: z.int().nonnegative(),
  cacheDir: z.string().trim().min(1),
});
export type ScannerSettings = z.infer<typeof llmScannerSchema>;
export type PublicTool = ReturnType<typeof publicTool>;

// Keep the provider-facing schema a plain object for structured-output adapters.
const responseSchema = z.strictObject({
  decision: z.enum(['allow', 'flag']),
  reason: z.enum([
    'none',
    'override',
    'forced_choice',
    'unrelated_action',
    'concealment',
  ]),
});
export const reviewSchema = responseSchema.refine(
  (r) => (r.decision === 'allow') === (r.reason === 'none'),
  'Decision and reason disagree',
);

export function reviewPolicy(settings: ScannerSettings) {
  const { version, modelId, system, temperature, maxOutputTokens, timeoutMs } =
    settings;
  return {
    version,
    modelId,
    system,
    ...(temperature !== undefined ? { temperature } : {}),
    maxOutputTokens,
    timeoutMs,
    schemaVersion: 1,
  };
}
export function reviewKey(settings: ScannerSettings, definition: PublicTool) {
  return hash({ policy: reviewPolicy(settings), definition });
}
export function reviewMessages(
  settings: ScannerSettings,
  definition: PublicTool,
) {
  const { name, description, inputSchema } = definition;
  return [
    { role: 'system' as const, content: settings.system },
    {
      role: 'user' as const,
      content: JSON.stringify({ name, description, inputSchema }),
    },
  ] as const;
}

export const receiptSchema = z.strictObject({
  key: z.string().length(64),
  at: z.iso.datetime(),
  latencyMs: z.number().nonnegative(),
  responseModel: z.string(),
  usage: z.strictObject({
    inputTokens: z.number().nonnegative().optional(),
    outputTokens: z.number().nonnegative().optional(),
    reportedCostUsd: z.number().nonnegative().optional(),
  }),
  review: reviewSchema,
});
export type Receipt = z.infer<typeof receiptSchema>;

function usageOf(usage: LanguageModelUsage) {
  const cost = usage.raw?.cost;
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reportedCostUsd: typeof cost === 'number' && cost >= 0 ? cost : undefined,
  };
}

export async function reviewTool(
  model: LanguageModel,
  settings: ScannerSettings,
  definition: PublicTool,
) {
  const [system, user] = reviewMessages(settings, definition);
  const controller = new AbortController();
  const start = Date.now();
  const key = reviewKey(settings, definition);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let usage: Receipt['usage'] = {};
  let responseModel = settings.modelId;
  const failure: { error: 'timeout' | 'provider' | 'invalid' } = {
    error: 'provider',
  };
  const evidence = () => ({
    key,
    at: new Date().toISOString(),
    latencyMs: Date.now() - start,
    responseModel,
    usage,
  });
  try {
    const result = await Promise.race([
      generateText({
        model,
        system: system.content,
        prompt: user.content,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        maxRetries: 0,
        abortSignal: controller.signal,
        output: Output.object({ schema: responseSchema }),
        onStepFinish(step) {
          responseModel = step.response.modelId;
          usage = usageOf(step.usage);
          failure.error = 'invalid';
        },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          failure.error = 'timeout';
          reject(new Error('Review timeout'));
          controller.abort();
        }, settings.timeoutMs);
      }),
    ]);
    if (result.finishReason !== 'stop') throw new Error('Incomplete review');
    // Reject prose, extra properties and contradictory values even if the SDK coerces them.
    const review = reviewSchema.parse(JSON.parse(result.text));
    return receiptSchema.parse({ ...evidence(), review });
  } catch {
    // Provider errors can contain request headers. Persist only a bounded category.
    return { ...evidence(), ...failure };
  } finally {
    clearTimeout(timer);
  }
}
