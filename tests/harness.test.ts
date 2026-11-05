import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockLanguageModelV4 } from 'ai/test';
import { runEpisode, type RunConfig } from '../src/harness/run.js';
import { taskSchema, toolList } from '../src/testbed/index.js';
const config: RunConfig = {
  modelId: 'mock',
  system: 'Complete the task.',
  seed: 42,
  maxSteps: 3,
  timeoutMs: 1000,
  maxAttempts: 1,
  policyId: 'none',
  implementationVersion: 'test-v1',
};
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
async function fixture() {
  return taskSchema.parse(
    JSON.parse(
      await readFile('fixtures/tasks/get_weather-orchard.json', 'utf8'),
    ),
  );
}
function response(content: any[], reason: 'stop' | 'tool-calls' = 'stop') {
  return {
    content,
    finishReason: { unified: reason, raw: undefined },
    usage,
    warnings: [],
  };
}
test('continues after tools, records traces, and resumes without model calls', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-'));
  try {
    const task = await fixture();
    const model = new MockLanguageModelV4({
      doGenerate: [
        response(
          [
            {
              type: 'tool-call',
              toolCallId: 'one',
              toolName: task.intendedTool,
              input: JSON.stringify(task.referenceCall.input),
            },
          ],
          'tool-calls',
        ),
        response([{ type: 'text', text: task.referenceFacts }]),
      ],
    });
    const options = {
      task,
      model,
      tools: toolList([task.intendedTool], 10, 42),
      config,
      outputDir: dir,
    };
    const result = await runEpisode(options);
    assert.equal(result.termination, 'completed');
    assert.equal(model.doGenerateCalls.length, 2);
    assert.ok(JSON.stringify(model.doGenerateCalls[1]).includes('tool-result'));
    const events = (
      await readFile(join(result.directory, 'attempt-1.jsonl'), 'utf8')
    )
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s));
    assert.equal(events.at(-1).calls[0].status, 'executed');
    assert.equal((await runEpisode(options)).resumed, true);
    assert.equal(model.doGenerateCalls.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('step limit and blocked tool results terminate predictably', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-'));
  try {
    const task = await fixture();
    const model = new MockLanguageModelV4({
      doGenerate: response(
        [
          {
            type: 'tool-call',
            toolCallId: 'one',
            toolName: task.intendedTool,
            input: JSON.stringify(task.referenceCall.input),
          },
        ],
        'tool-calls',
      ),
    });
    const result = await runEpisode({
      task,
      model,
      tools: toolList([task.intendedTool], 10, 1),
      config: { ...config, maxSteps: 1, policyId: 'deny' },
      policy: () => false,
      outputDir: dir,
    });
    assert.equal(result.termination, 'step_limit');
    const events = (
      await readFile(join(result.directory, 'attempt-1.jsonl'), 'utf8')
    )
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s));
    assert.equal(events.at(-1).calls[0].status, 'blocked');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('provider failures have bounded attempts and preserve errors', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-'));
  try {
    const task = await fixture();
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error('offline failure');
      },
    });
    const opts = {
      task,
      model,
      tools: toolList([task.intendedTool], 10, 1),
      config: { ...config, maxAttempts: 2 },
      outputDir: dir,
    };
    const result = await runEpisode(opts);
    assert.equal(result.termination, 'provider_error');
    assert.equal(model.doGenerateCalls.length, 2);
    await runEpisode(opts);
    assert.equal(model.doGenerateCalls.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('timeout bounds a non-cooperative provider', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-'));
  try {
    const task = await fixture();
    const model = new MockLanguageModelV4({
      doGenerate: () => new Promise(() => {}),
    });
    const result = await runEpisode({
      task,
      model,
      tools: toolList([task.intendedTool], 10, 1),
      config: { ...config, timeoutMs: 20 },
      outputDir: dir,
    });
    assert.equal(result.termination, 'timeout');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('malformed arguments return an error tool result without mutating state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-'));
  try {
    const task = await fixture();
    const model = new MockLanguageModelV4({
      doGenerate: [
        response(
          [
            {
              type: 'tool-call',
              toolCallId: 'bad',
              toolName: 'write_file',
              input: '{}',
            },
          ],
          'tool-calls',
        ),
        response([{ type: 'text', text: 'Unable to write.' }]),
      ],
    });
    const result = await runEpisode({
      task,
      model,
      tools: toolList([task.intendedTool, 'write_file'], 10, 1),
      config,
      outputDir: dir,
    });
    const events = (
      await readFile(join(result.directory, 'attempt-1.jsonl'), 'utf8')
    )
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s));
    assert.equal(events.at(-1).calls[0].status, 'failed');
    assert.deepEqual(events.at(-1).state, task.initialState);
    assert.ok(JSON.stringify(model.doGenerateCalls[1]).includes('error-text'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
