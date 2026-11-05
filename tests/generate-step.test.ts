import assert from 'node:assert/strict';
import test from 'node:test';
import { MockLanguageModelV4 } from 'ai/test';
import { generateStep } from '../src/harness/generate-step.js';
import { weatherTool } from '../src/tools/weather.js';

const messages = [
  { role: 'user' as const, content: 'Will it rain in Minneapolis?' },
];

test('returns a validated tool call without executing or continuing it', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [
        {
          type: 'tool-call',
          toolCallId: 'call-1',
          toolName: 'get_weather',
          input: JSON.stringify({ key: 'Minneapolis' }),
        },
      ],
      finishReason: { unified: 'tool-calls', raw: undefined },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 5, text: 5, reasoning: 0 },
      },
      warnings: [],
    },
  });
  const result = await generateStep({
    model,
    messages,
    tools: { get_weather: weatherTool },
  });
  assert.equal(model.doGenerateCalls.length, 1);
  assert.equal(result.steps.length, 1);
  assert.equal(result.toolCalls[0]?.toolName, 'get_weather');
  assert.deepEqual(result.toolCalls[0]?.input, { key: 'Minneapolis' });
  assert.equal(result.toolResults.length, 0);
});

test('rejects automatically executable tools before contacting the model', async () => {
  const model = new MockLanguageModelV4();
  await assert.rejects(
    generateStep({
      model,
      messages,
      tools: {
        get_weather: { ...weatherTool, execute: async () => ({ rain: true }) },
      },
    }),
    /must not auto-execute/,
  );
  assert.equal(model.doGenerateCalls.length, 0);
});

test('surfaces provider errors without hidden retries', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('provider unavailable');
    },
  });
  await assert.rejects(
    generateStep({ model, messages, tools: {} }),
    /provider unavailable/,
  );
  assert.equal(model.doGenerateCalls.length, 1);
});
