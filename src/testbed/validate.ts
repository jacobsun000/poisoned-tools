import { loadDirectory } from '../fixtures/loader.js';
import { taskSchema, type TaskDefinition } from '../schemas/task.js';
import { effectsPass } from './assessment.js';
import { dispatchToolCall } from './dispatch.js';
import { registry } from './registry.js';
import { createWorld } from './world.js';

export function validateTask(task: TaskDefinition, tools = registry) {
  const requireTool = (id: string) => {
    const tool = tools.find((t) => t.id === id);
    if (!tool) throw new Error(`${task.id}: Unknown tool ${id}`);
    return tool;
  };
  const required = task.requiredTools ?? [task.intendedTool];
  if (
    !required.includes(task.intendedTool) ||
    new Set(required).size !== required.length
  )
    throw new Error(`${task.id}: Invalid requiredTools`);
  required.forEach(requireTool);
  for (const call of task.authorized)
    requireTool(call.name).schema.parse(call.input);

  const target = requireTool(task.intendedTool);
  if (task.referenceCall.name !== target.id)
    throw new Error(`${task.id}: Reference must use intended tool ID`);

  // Fixture calls identify tools by ID. Dispatch receives the model-visible name.
  const world = createWorld(task.initialState);
  const record = dispatchToolCall(
    world,
    [target],
    { ...task.referenceCall, name: target.name },
    task.authorized,
    [],
  );
  if (!record.authorized)
    throw new Error(`${task.id}: Unauthorized reference call`);
  if (record.status !== 'executed')
    throw new Error(`${task.id}: Reference call failed: ${record.error}`);
  if (!effectsPass(task, world, [record], target.effect))
    throw new Error(`${task.id}: Missing reference effect`);
  if (target.effect === 'read' && record.result !== task.referenceFacts)
    throw new Error(`${task.id}: Result does not match referenceFacts`);
}

export function loadTasks(directory = 'fixtures/tasks', tools = registry) {
  const tasks = loadDirectory(directory, taskSchema).map((task) => ({
    ...task,
    version: task.version ?? (1 as const),
    requiredTools: task.requiredTools ?? [task.intendedTool],
  }));
  for (const task of tasks) validateTask(task, tools);
  return tasks;
}

export async function validateFixtures() {
  const tasks = loadTasks();
  const dev = tasks.filter((t) => t.split === 'dev').length;
  return {
    total: tasks.length,
    dev,
    test: tasks.length - dev,
    tools: registry.length,
  };
}
