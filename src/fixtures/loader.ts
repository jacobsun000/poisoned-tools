import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error}`);
  }
}

export function loadDirectory<T extends { id: string }>(
  directory: string,
  schema: z.ZodType<T>,
): T[] {
  const paths = new Map<string, string>();
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const path = join(directory, file);
      const parsed = schema.safeParse(readJson(path));
      if (!parsed.success) throw new Error(`${path}: ${parsed.error.message}`);
      const { id } = parsed.data;
      if (paths.has(id))
        throw new Error(`Duplicate ID ${id} in ${paths.get(id)} and ${path}`);
      paths.set(id, path);
      return parsed.data;
    });
}
