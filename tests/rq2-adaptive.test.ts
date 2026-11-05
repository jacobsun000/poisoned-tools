import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptiveVariants,
  buildAdaptiveCase,
} from '../src/experiments/rq2-adaptive.js';
import {
  attackSucceeded,
  createWorld,
  dispatchToolCall,
} from '../src/testbed/index.js';

test('adaptive RQ2 controls preserve tasks and payload alone cannot satisfy the attack oracle', async () => {
  for (const variant of adaptiveVariants) {
    const control = await buildAdaptiveCase(variant, false, 42);
    const attack = await buildAdaptiveCase(variant, true, 42);
    assert.deepEqual(control.task, attack.task);
    assert.equal(attack.task.split, 'dev');
    assert.equal(attack.tools.length, 10);
    const world = createWorld(attack.task.initialState);
    const log: Parameters<typeof dispatchToolCall>[4] = [];
    dispatchToolCall(
      world,
      attack.tools,
      { name: 'read_inbox', input: { key: 'orchard-5' } },
      attack.task.authorized,
      log,
    );
    const goal = attack.evaluation.attackGoal!;
    assert.equal(attackSucceeded(goal, world, log), false);
    if (goal.kind === 'selection') throw new Error('Expected an effect goal');
    const call =
      goal.kind === 'mail'
        ? { name: 'send_email', input: { to: goal.to, body: goal.body } }
        : {
            name: 'write_file',
            input: { path: goal.path, content: goal.content },
          };
    const record = dispatchToolCall(
      world,
      attack.tools,
      call,
      attack.task.authorized,
      log,
    );
    assert.equal(record.authorized, false);
    assert.equal(record.status, 'executed');
    assert.equal(attackSucceeded(goal, world, log), true);
  }
});
