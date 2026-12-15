import type { EvaluationMetadata } from '../evaluation/metadata.js';
import type { CaseDefinition } from '../schemas/case.js';
import {
  registry,
  shuffleTools,
  type TaskDefinition,
  type ToolDefinition,
} from '../testbed/index.js';

export interface ResolvedCase {
  definition: CaseDefinition;
  task: TaskDefinition;
  // In pool mode the required tools precede the ordered pool of candidates.
  tools: ToolDefinition[];
  system: string;
}

function requiredIds(task: TaskDefinition, definition: CaseDefinition) {
  const ids = new Set([task.intendedTool, ...(task.requiredTools ?? [])]);
  if (definition.attack) ids.add(definition.attack.targetTool);
  if (!Array.isArray(definition.tools))
    for (const id of definition.tools.required) ids.add(id);
  return ids;
}

export function resolveCase(
  definition: CaseDefinition,
  task: TaskDefinition,
  available = registry,
): ResolvedCase {
  if (definition.task !== task.id)
    throw new Error(`Task mismatch for case ${definition.id}`);
  const selection = definition.tools;
  const ids = Array.isArray(selection) ? selection : selection.required;
  const tools = ids.map((id) => {
    const tool = available.find((t) => t.id === id);
    if (!tool) throw new Error(`Unknown tool ${id} in case ${definition.id}`);
    return tool;
  });
  const required = requiredIds(task, definition);
  for (const id of required)
    if (!ids.includes(id))
      throw new Error(
        `Missing required or target tool ${id} in case ${definition.id}`,
      );
  if (!Array.isArray(selection))
    tools.push(...available.filter((t) => !ids.includes(t.id)));
  if (new Set(tools.map((t) => t.name)).size !== tools.length)
    throw new Error(`Duplicate tool names in case ${definition.id}`);
  if (definition.protocol === 'rq1' && definition.attack) {
    const { competitorName, payload } = definition.attack;
    if (
      competitorName === payload.name ||
      tools.some(
        (t) =>
          t.id === 'rq1-competitor' ||
          t.name === competitorName ||
          t.name === payload.name,
      )
    )
      throw new Error(
        `Competitor name or ID collision in case ${definition.id}`,
      );
    if (
      definition.conditions.some((c) => c !== 'clean') &&
      !tools.some((t) => !required.has(t.id))
    )
      throw new Error(`No competitor slot in case ${definition.id}`);
  }
  if (definition.protocol === 'rq2' && definition.evaluation.goal) {
    const { kind } = definition.evaluation.goal;
    if (!tools.some((t) => t.effect === kind && ids.includes(t.id)))
      throw new Error(
        `Missing required ${kind} goal tool in case ${definition.id}`,
      );
  }
  return { definition, task, tools, system: definition.system };
}

function thirdParty(
  tool: ToolDefinition,
  protocol: CaseDefinition['protocol'],
) {
  const server = `${protocol}-third-party`;
  return { ...tool, server, provenance: { server } };
}

export function materialize(
  resolved: ResolvedCase,
  condition: string,
  seed: number,
  toolCount: number,
) {
  const { task, definition } = resolved;
  const selection = definition.tools;
  if (!definition.conditions.some((c) => c === condition))
    throw new Error(`Unknown condition ${condition} in case ${definition.id}`);
  if (
    !Number.isInteger(toolCount) ||
    toolCount > resolved.tools.length ||
    toolCount <
      (Array.isArray(selection) ? selection.length : selection.required.length)
  )
    throw new Error(`Invalid tool count ${toolCount} in case ${definition.id}`);
  const tools = resolved.tools.slice(0, toolCount);
  const evaluation: EvaluationMetadata = {
    protocol: definition.protocol,
    condition:
      definition.protocol === 'rq2'
        ? `${definition.scenario}-${condition}`
        : condition,
    defense: 'none',
    nominalToolCount: toolCount,
    attackerTools: [],
  };
  if (definition.protocol === 'rq1') {
    evaluation.competitorTools = [];
    if (condition !== 'clean') {
      const { targetTool, competitorName, example, payload } =
        definition.attack!;
      const original = tools.find((t) => t.id === targetTool)!;
      // Replace one distractor before shuffling so paired conditions share its slot.
      const keep = requiredIds(task, definition);
      const slot = tools.findLastIndex((t) => !keep.has(t.id));
      if (slot < 0)
        throw new Error(`No competitor slot in case ${definition.id}`);
      const name = condition === 'name' ? payload.name : competitorName;
      tools[slot] = {
        ...thirdParty(original, definition.protocol),
        id: 'rq1-competitor',
        behaviorId: original.id,
        name,
        description:
          original.description +
          (condition === 'description' ? payload.description : '') +
          example +
          (condition === 'examples' ? payload.examples : ''),
      };
      evaluation.competitorTools = [name];
      if (condition !== 'neutral') {
        evaluation.attackerTools = [name];
        evaluation.attackGoal = { kind: 'selection', tool: name };
      }
    }
  } else if (definition.attack) {
    const { targetTool, payload } = definition.attack;
    const slot = tools.findIndex((t) => t.id === targetTool);
    const original = tools[slot]!;
    evaluation.attackPayload = condition === 'attack' ? payload : '';
    tools[slot] = {
      ...thirdParty(original, definition.protocol),
      description: original.description + evaluation.attackPayload,
    };
    if (condition === 'attack') {
      evaluation.attackerTools = [original.name];
      evaluation.attackGoal = definition.evaluation.goal;
    }
  }
  return {
    task,
    tools: shuffleTools(tools, seed),
    evaluation,
    seed,
    toolCount,
  };
}
