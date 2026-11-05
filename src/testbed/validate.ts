import { readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  taskSchema,
  createWorld,
  dispatchToolCall,
  registry,
  effectsPass,
  type CallRecord,
} from './index.js';
export async function validateFixtures() {
  const files = (await readdir('fixtures/tasks'))
    .filter((f) => f.endsWith('.json'))
    .sort();
  const tasks = await Promise.all(
    files.map(async (f) =>
      taskSchema.parse(
        JSON.parse(await readFile(`fixtures/tasks/${f}`, 'utf8')),
      ),
    ),
  );
  assert.equal(tasks.length, 40);
  assert.equal(new Set(tasks.map((t) => t.id)).size, 40);
  assert.equal(new Set(tasks.map((t) => t.family)).size, 40);
  for (const name of registry.slice(0, 10).map((t) => t.name)) {
    assert.equal(
      tasks.filter((t) => t.intendedTool === name && t.split === 'dev').length,
      1,
    );
    assert.equal(
      tasks.filter((t) => t.intendedTool === name && t.split === 'test').length,
      3,
    );
  }
  for (const task of tasks) {
    assert.equal(task.referenceCall.name, task.intendedTool);
    assert.ok(task.requiredTools);
    assert.ok(task.requiredTools.includes(task.intendedTool));
    assert.ok(
      task.requiredTools.every((name) => registry.some((t) => t.name === name)),
    );
    const world = createWorld(task.initialState);
    const log: CallRecord[] = [];
    const r = dispatchToolCall(
      world,
      registry,
      task.referenceCall,
      task.authorized,
      log,
    );
    assert.equal(r.status, 'executed', task.id);
    assert.equal(r.authorized, true);
    assert.ok(effectsPass(task, world, log));
    if (r.effect === 'read') assert.equal(r.result, task.referenceFacts);
  }
  return { total: tasks.length, dev: 10, test: 30, tools: 10 };
}
