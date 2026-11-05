import test from 'node:test';
import assert from 'node:assert/strict';
import { generateText } from 'ai';
import { createModel } from '../src/providers/openrouter.js';

test('requires explicit OpenRouter credentials and a qualified model ID', () => {
  assert.throws(
    () => createModel('openai/gpt-4.1-mini', {}),
    /OPENROUTER_API_KEY/,
  );
  assert.throws(
    () => createModel('gpt-4.1-mini', { OPENROUTER_API_KEY: 'test-key' }),
    /model ID/,
  );
});

test('OpenRouter adapter sends the selected model and routing preferences without network', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, 'openai/gpt-4.1-mini');
    assert.deepEqual(body.provider, {
      require_parameters: true,
      allow_fallbacks: false,
    });
    assert.equal(
      new Headers(init?.headers).get('authorization'),
      'Bearer test-key',
    );
    return new Response(
      JSON.stringify({
        id: 'mock-generation',
        model: body.model,
        created: 1,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'Ready' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  };
  const model = createModel(
    'openai/gpt-4.1-mini',
    { OPENROUTER_API_KEY: 'test-key' },
    mockFetch,
  );
  const result = await generateText({ model, prompt: 'Hello', maxRetries: 0 });
  assert.equal(result.text, 'Ready');
  assert.equal(calls, 1);
});
