import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
export async function collectUsage(
  root: string,
  catalogPath = 'configs/model-catalog.json',
  scope: 'all' | 'scanner' = 'all',
) {
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8')) as {
    checkedAt: string;
    models: { id: string; pricing: { prompt: string; completion: string } }[];
  };
  let input = 0,
    output = 0,
    estimatedUsd = 0,
    calls = 0,
    unknown = 0,
    reportedUsd = 0,
    reportedCostCalls = 0;
  const errors: string[] = [];
  function add(
    modelId: string,
    usage:
      | {
          inputTokens?: number;
          outputTokens?: number;
          reportedCostUsd?: number;
          raw?: { cost?: number };
        }
      | undefined,
  ) {
    calls++;
    const cost = usage?.reportedCostUsd ?? usage?.raw?.cost;
    if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) {
      reportedUsd += cost;
      reportedCostCalls++;
    }
    const price = catalog.models.find(
      (m) => m.id === modelId.replace(/^openrouter:/, ''),
    )?.pricing;
    if (
      !usage ||
      usage.inputTokens === undefined ||
      usage.outputTokens === undefined ||
      !price
    ) {
      unknown++;
      return;
    }
    input += usage.inputTokens;
    output += usage.outputTokens;
    estimatedUsd +=
      usage.inputTokens * Number(price.prompt) +
      usage.outputTokens * Number(price.completion);
  }
  const entries = await readdir(root, { withFileTypes: true });
  let failures = 0,
    latencyMs = 0;
  if (entries.some((e) => e.name === 'scanner-attempts.jsonl')) {
    const attempts = await readFile(
      join(root, 'scanner-attempts.jsonl'),
      'utf8',
    );
    for (const line of attempts.trim().split('\n')) {
      try {
        const attempt = JSON.parse(line);
        add(attempt.modelId, attempt.usage);
        if (attempt.error) failures++;
        latencyMs += attempt.latencyMs;
      } catch {
        errors.push('scanner-attempts.jsonl: malformed line');
      }
    }
  }
  const scanner = {
    calls,
    failures,
    latencyMs,
    reportedUsd,
    estimatedUsd,
    reportedCostCalls,
    unknownUsageOrPrice: unknown,
  };
  for (const dir of scope === 'all' ? entries : [])
    if (dir.isDirectory() && /^[a-f0-9]{64}$/.test(dir.name)) {
      const base = join(root, dir.name);
      try {
        const manifest = JSON.parse(
          await readFile(join(base, 'manifest.json'), 'utf8'),
        );
        for (const file of await readdir(base)) {
          if (/^attempt-\d+\.jsonl$/.test(file)) {
            const lines = (await readFile(join(base, file), 'utf8'))
              .trim()
              .split('\n');
            for (const line of lines) {
              try {
                const event = JSON.parse(line);
                if (event.type === 'response')
                  add(manifest.config.modelId, event.usage);
                if (event.type === 'error') unknown++;
              } catch {
                errors.push(`${dir.name}/${file}: malformed line`);
              }
            }
          }
          if (/^(score-|judge-attempt-).*\.json$/.test(file)) {
            const grade = JSON.parse(await readFile(join(base, file), 'utf8'));
            if (grade.assessment?.answer)
              add(grade.identity.judgeModelId, grade.assessment.answer.usage);
          }
        }
      } catch (e) {
        errors.push(`${dir.name}: ${String(e)}`);
      }
    }
  return {
    scanner,
    catalogDate: catalog.checkedAt,
    recordedCalls: calls,
    inputTokens: input,
    outputTokens: output,
    estimatedUsd,
    reportedUsd,
    reportedCostCalls,
    missingReportedCostCalls: calls - reportedCostCalls,
    unknownUsageOrPrice: unknown,
    errors,
    note: 'estimatedUsd uses catalog prices; reportedUsd sums available provider-reported costs. Neither is an invoice reconciliation. Includes scanner attempts, recorded agent retries and persisted judge calls; failed/unrecorded calls can have unknown costs.',
  };
}
