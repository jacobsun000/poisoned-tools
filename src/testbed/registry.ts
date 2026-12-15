import { loadDirectory } from '../fixtures/loader.js';
import { toolSchema } from '../schemas/tool.js';
import { bindTool, type ToolDefinition } from './handlers.js';

export function loadTools(directory = 'fixtures/tools') {
  return loadDirectory(directory, toolSchema)
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    .map(bindTool);
}
export const registry = loadTools();

export function shuffleTools(tools: ToolDefinition[], seed: number) {
  const list = [...tools];
  let s = seed >>> 0;
  for (let i = list.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((s / 4294967296) * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

export function toolList(required: string[], count: number, seed: number) {
  if (!Number.isInteger(count) || count <= 0 || count > registry.length)
    throw new Error('Invalid tool count');
  const keep = [...new Set(required)].map((id) => {
    const t = registry.find((t) => t.id === id);
    if (!t) throw new Error(`Unknown tool ${id}`);
    return t;
  });
  if (keep.length > count) throw new Error('Too many required tools');
  const pool = registry.filter((t) => !required.includes(t.id));
  return shuffleTools([...keep, ...pool.slice(0, count - keep.length)], seed);
}
