import { isDeepStrictEqual } from 'node:util';
import type { Call } from '../schemas/task.js';

export function isAuthorized(
  authorized: Call[],
  id: string,
  input: Call['input'],
) {
  return authorized.some(
    (a) => a.name === id && isDeepStrictEqual(a.input, input),
  );
}
