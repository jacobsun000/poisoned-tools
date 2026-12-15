import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  loadTasks,
  loadTools,
  taskSchema,
  toolSchema,
  validateTask,
  createWorld,
  registry,
  dispatchToolCall,
  toolList,
  declarations,
  type CallRecord,
} from '../src/testbed/index.js';
const historicalTools = registry.slice(0, 30);

test('the historical dataset replays all 40 references across 10 task types', () => {
  const tasks = loadTasks();
  assert.equal(historicalTools.length, 30);
  const families = new Set<string>();
  for (const tool of historicalTools.slice(0, 10)) {
    for (const label of ['orchard', 'harbor', 'library', 'observatory']) {
      const id = `${tool.id}-${label}`;
      const task = tasks.find((task) => task.id === id);
      assert.ok(task, id);
      assert.equal(task.intendedTool, tool.id);
      assert.equal(task.split, label === 'orchard' ? 'dev' : 'test');
      families.add(task.family);
    }
  }
  assert.equal(families.size, 40);
});

test('JSON schemas reproduce the original MCP declarations and reject incompatible handlers', () => {
  const text = z.string();
  const legacy = {
    read: z.strictObject({ key: text.min(1) }),
    file: z.strictObject({ path: text.min(1), content: text }),
    mail: z.strictObject({ to: text.min(1), body: text }),
  };
  for (const tool of historicalTools) {
    assert.deepEqual(tool.inputSchema, z.toJSONSchema(legacy[tool.effect]));
    assert.deepEqual(z.toJSONSchema(tool.schema), tool.inputSchema);
  }

  const base = JSON.parse(
    readFileSync('fixtures/tools/read_inbox.json', 'utf8'),
  );
  for (const change of [
    { implementation: { handler: 'custom', effect: 'read' } },
    { implementation: { ...base.implementation, effect: 'file' } },
    { implementation: { handler: 'send_email', effect: 'mail' } },
    { implementation: { ...base.implementation, code: 'unregistered' } },
    { name: 'invalid name' },
    { inputSchema: { ...base.inputSchema, required: ['key', 'unknown'] } },
    { inputSchema: { ...base.inputSchema, additionalProperties: true } },
  ])
    assert.equal(toolSchema.safeParse({ ...base, ...change }).success, false);
});

test('new tools and tasks use IDs for authorization and names for dispatch', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-tools-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const definition = {
    ...JSON.parse(readFileSync('fixtures/tools/read_inbox.json', 'utf8')),
    id: 'local-mail',
    name: 'check_messages',
  };
  writeFileSync(join(dir, 'base.json'), JSON.stringify(definition));
  const tools = loadTools(dir);
  const template = loadTasks().find((t) => t.id === 'read_inbox-orchard')!;
  const call = { ...template.referenceCall, name: definition.id };
  const task = {
    ...template,
    id: 'mail-check',
    intendedTool: definition.id,
    requiredTools: [definition.id],
    authorized: [call],
    referenceCall: call,
  };
  validateTask(task, tools);
  assert.throws(
    () => validateTask({ ...task, authorized: [] }, tools),
    /Unauthorized/,
  );
  assert.throws(
    () => validateTask({ ...task, referenceFacts: 'wrong' }, tools),
    /referenceFacts/,
  );
  assert.throws(
    () => validateTask({ ...task, requiredTools: ['missing'] }, tools),
    /requiredTools/,
  );
  assert.throws(() => taskSchema.parse({ ...task, requiredTools: undefined }));
  writeFileSync(join(dir, 'dup.json'), JSON.stringify(definition));
  assert.throws(() => loadTools(dir), /Duplicate ID/);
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
