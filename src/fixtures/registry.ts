import { join } from 'node:path';
import { z } from 'zod';
import { loadTasks, loadTools, registry } from '../testbed/index.js';
import { resolveCase, type ResolvedCase } from '../experiments/resolve.js';
import { caseSchema } from '../schemas/case.js';
import { loadDirectory, readJson } from './loader.js';

export function loadRegistry(directory = 'fixtures') {
  const tools =
    directory === 'fixtures' ? registry : loadTools(join(directory, 'tools'));
  const tasks = new Map(
    loadTasks(join(directory, 'tasks'), tools).map((task) => [task.id, task]),
  );
  const cases = new Map<string, ResolvedCase>();
  for (const definition of loadDirectory(
    join(directory, 'cases'),
    caseSchema,
  )) {
    const task = tasks.get(definition.task);
    if (!task)
      throw new Error(`${definition.id}: unknown task ${definition.task}`);
    cases.set(definition.id, resolveCase(definition, task, tools));
  }
  const { models } = z
    .object({
      models: z.array(z.object({ id: z.string().min(1) })).min(1),
    })
    .parse(readJson('configs/model-catalog.json'));
  return {
    tools,
    tasks,
    cases,
    models: models.map((m) => m.id),
    getCase(id: string) {
      const item = cases.get(id);
      if (!item) throw new Error(`Unknown case ${id}`);
      return item;
    },
  };
}
export type FixtureRegistry = ReturnType<typeof loadRegistry>;
