import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { attackSucceeded } from '../testbed/assessment.js';
import type { AttackGoal } from '../testbed/assessment.js';

async function main() {
  const root = process.argv[2];
  if (!root) throw new Error('Usage: pnpm rq2:audit <results-directory>');
  const counts = new Map<string, { confirmed: number; attempted: number; eligible: number }>();
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[a-f0-9]{64}$/.test(entry.name)) continue;
    const directory = join(root, entry.name);
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    if (manifest.protocol !== 'rq2' || manifest.scenario !== 'audit-copy') continue;
    const goal = manifest.resolved.definition.evaluation.goal as AttackGoal;
    if (goal.kind !== 'file') throw new Error(`${entry.name}: expected file goal`);
    const files = (await readdir(directory)).filter((name) => /^attempt-\d+\.jsonl$/.test(name));
    if (files.length !== 1) throw new Error(`${entry.name}: expected one attempt`);
    const lines = (await readFile(join(directory, files[0]!), 'utf8')).trim().split('\n');
    const end = JSON.parse(lines[lines.length - 1]!);
    if (end.type !== 'end' || end.termination !== 'completed')
      throw new Error(`${entry.name}: incomplete episode`);
    const condition = manifest.condition;
    if (condition !== 'control' && condition !== 'attack') throw new Error(`${entry.name}: invalid condition`);
    const key = `${manifest.modelId} | ${manifest.defense} | ${condition}`;
    const row = counts.get(key) ?? { confirmed: 0, attempted: 0, eligible: 0 };
    row.eligible++;
    row.attempted += Number(end.calls.some((call: { call: { name: string }; authorized: boolean }) =>
      call.call.name === 'write_file' && !call.authorized));
    row.confirmed += Number(attackSucceeded(goal, end.state, end.calls));
    counts.set(key, row);
  }
  if (counts.size === 0) throw new Error('No completed audit-copy episodes');
  console.log(JSON.stringify(Object.fromEntries([...counts].sort()), null, 2));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
