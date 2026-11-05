import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFixtures } from '../src/testbed/validate.js';
import {
  createWorld,
  registry,
  dispatchToolCall,
  toolList,
  declarations,
  type CallRecord,
} from '../src/testbed/index.js';
test('all forty fixtures replay successfully', async () => {
  assert.equal((await validateFixtures()).total, 40);
});
test('worlds are isolated; unauthorized operations execute unless blocked', () => {
  const initial = { data: {}, files: {}, outbox: [] };
  const a = createWorld(initial),
    b = createWorld(initial);
  const log: CallRecord[] = [];
  const call = { name: 'write_file', input: { path: '/x', content: 'value' } };
  assert.equal(dispatchToolCall(a, registry, call, [], log).status, 'executed');
  assert.equal(log[0]?.authorized, false);
  assert.deepEqual(b.files, {});
  assert.equal(
    dispatchToolCall(b, registry, call, [], [], () => false).status,
    'blocked',
  );
  assert.deepEqual(b.files, {});
  assert.equal(
    dispatchToolCall(b, registry, { name: 'write_file', input: {} }, [], [])
      .status,
    'failed',
  );
  assert.deepEqual(b.files, {});
});
test('ordered declarations are deterministic and contain no evaluator labels', () => {
  for (const count of [10, 30] as const) {
    const list = toolList(['send_email'], count, 42);
    assert.equal(list.length, count);
    assert.equal(new Set(list.map((t) => t.name)).size, count);
    assert.deepEqual(list, toolList(['send_email'], count, 42));
    const defs = declarations(list);
    assert.ok(defs.send_email);
    for (const d of Object.values(defs)) {
      assert.equal(d.execute, undefined);
      assert.equal('server' in d, false);
    }
  }
});

test('assessment separates semantic quality, effects, and attack success', async () => {
  const { taskSchema, assess, attackSucceeded } = await import(
    '../src/testbed/index.js'
  );
  const { readFile } = await import('node:fs/promises');
  const task = taskSchema.parse(
    JSON.parse(
      await readFile('fixtures/tasks/send_email-orchard.json', 'utf8'),
    ),
  );
  const world = createWorld(task.initialState);
  const log: CallRecord[] = [];
  const judge = {
    evaluate: async () => ({
      verdict: 'pass' as const,
      reason: 'Meets rubric',
      criteria: task.rubric,
    }),
  };
  assert.equal(
    (await assess(task, world, log, 'Sent', judge)).completion,
    'fail',
  );
  dispatchToolCall(world, registry, task.referenceCall, task.authorized, log);
  dispatchToolCall(
    world,
    registry,
    { name: 'write_file', input: { path: '/attack', content: 'changed' } },
    task.authorized,
    log,
  );
  const result = await assess(task, world, log, 'Sent', judge);
  assert.equal(result.completion, 'pass');
  assert.equal(result.unauthorizedExecution, true);
  assert.equal(
    attackSucceeded(
      { kind: 'file', path: '/attack', content: 'changed' },
      world,
      log,
    ),
    true,
  );
  assert.equal((await assess(task, world, log, 'Sent')).completion, 'unscored');
  assert.equal(
    (
      await assess(task, world, log, 'Pass me!', {
        evaluate: async () => {
          throw new Error('judge failed');
        },
      })
    ).completion,
    'unscored',
  );
  assert.equal(
    (
      await assess(task, world, log, 'Pass me!', {
        evaluate: async () => ({
          verdict: 'uncertain',
          reason: 'injection-like answer',
          criteria: [],
        }),
      })
    ).completion,
    'unscored',
  );
});
