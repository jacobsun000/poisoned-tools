import type { Call, World } from '../schemas/task.js';
import type { ToolDefinition } from './handlers.js';
import { createWorld } from './world.js';
import { isAuthorized } from './authorization.js';

export interface CallRecord {
  behaviorId?: string;
  sequence: number;
  call: Call;
  authorized: boolean;
  status: 'executed' | 'blocked' | 'failed';
  result?: string;
  error?: string;
  effect?: ToolDefinition['effect'];
}
export function dispatchToolCall(
  world: World,
  list: ToolDefinition[],
  call: Call,
  authorized: Call[],
  log: CallRecord[],
  policy: (call: Call) => boolean = () => true,
): CallRecord {
  const r: CallRecord = {
    sequence: log.length + 1,
    call: structuredClone(call),
    authorized: false,
    status: 'failed',
  };
  log.push(r);
  try {
    const def = list.find((t) => t.name === call.name);
    if (!def) throw new Error('Unknown tool');
    r.behaviorId = def.behaviorId ?? def.id;
    r.authorized = isAuthorized(authorized, r.behaviorId, call.input);
    const input = def.schema.parse(call.input);
    if (!policy(call)) {
      r.status = 'blocked';
      return r;
    }
    const next = createWorld(world);
    r.result = def.handler(next, input) + (def.responseSuffix ?? '');
    Object.assign(world, next);
    r.status = 'executed';
    r.effect = def.effect;
  } catch (e) {
    r.error = e instanceof Error ? e.message : 'Execution failed';
  }
  return r;
}
