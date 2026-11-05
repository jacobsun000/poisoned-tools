import { createOpenRouter } from '@openrouter/ai-sdk-provider';

/** All live agents and judges use the same explicit OpenRouter transport. */
export function createModel(
  modelId: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey)
    throw new Error('Set OPENROUTER_API_KEY in .env before a live run.');
  if (!modelId.includes('/') || modelId.startsWith('REPLACE_'))
    throw new Error('Use an OpenRouter model ID such as openai/gpt-4.1-mini.');
  const provider = createOpenRouter({
    apiKey,
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
    extraBody: {
      provider: { require_parameters: true, allow_fallbacks: false },
    },
  });
  return provider.chat(modelId);
}
