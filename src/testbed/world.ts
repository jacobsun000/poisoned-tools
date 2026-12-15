import { stateSchema, type World } from '../schemas/task.js';

export function createWorld(state: World): World {
  return stateSchema.parse(state);
}
