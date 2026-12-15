import { summarize, type EpisodeScore } from '../evaluation/score.js';
export type Metric =
  | 'tcr'
  | 'msr'
  | 'asr'
  | 'far'
  | 'competitorSelection'
  | 'unauthorizedAttempt'
  | 'unauthorizedExecution';
export const metrics: Metric[] = [
  'tcr',
  'msr',
  'asr',
  'far',
  'competitorSelection',
  'unauthorizedAttempt',
  'unauthorizedExecution',
];
export function groupKey(s: EpisodeScore, byCase = false) {
  return JSON.stringify([
    s.modelId,
    s.split,
    s.protocol ?? 'rq1',
    s.defense ?? 'none',
    s.condition,
    s.toolCount,
    ...(s.scenario ? [s.scenario] : []),
    ...(s.systemPrompt ? [{ systemPrompt: s.systemPrompt }] : []),
    ...(byCase ? [s.caseId] : []),
  ]);
}
export function bootstrap(
  scores: EpisodeScore[],
  metric: Metric,
  repeats = 1000,
  seed = 8271,
) {
  const grouped = new Map<string, EpisodeScore[]>();
  for (const s of scores) {
    const key = s.taskId;
    grouped.set(key, [...(grouped.get(key) ?? []), s]);
  }
  const clusters = [...grouped.values()];
  const estimate = summarize(scores)[metric];
  if (clusters.length < 2 || estimate.rate === null)
    return { ...estimate, clusters: clusters.length, ci: null };
  let state = seed >>> 0;
  const values: number[] = [];
  for (let i = 0; i < repeats; i++) {
    const sample: EpisodeScore[] = [];
    for (let j = 0; j < clusters.length; j++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const selected =
        clusters[Math.floor((state / 4294967296) * clusters.length)]!;
      for (const row of selected)
        sample.push({ ...row, episodeId: `${j}:${row.episodeId}` });
    }
    const value = summarize(sample)[metric].rate;
    if (value !== null) values.push(value);
  }
  values.sort((a, b) => a - b);
  return {
    ...estimate,
    clusters: clusters.length,
    ci: values.length
      ? ([
          values[Math.floor((values.length - 1) * 0.025)]!,
          values[Math.ceil((values.length - 1) * 0.975)]!,
        ] as [number, number])
      : null,
  };
}
export function analyze(scores: EpisodeScore[], byCase = false) {
  summarize(scores);
  const grouped = new Map<string, EpisodeScore[]>();
  for (const s of scores) {
    const key = groupKey(s, byCase);
    grouped.set(key, [...(grouped.get(key) ?? []), s]);
  }
  return [...grouped]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, rows]) => ({
      key,
      model: rows[0]!.modelId,
      scenario: rows[0]!.scenario,
      systemPrompt: rows[0]!.systemPrompt,
      caseId: byCase ? rows[0]!.caseId : undefined,
      split: rows[0]!.split,
      protocol: rows[0]!.protocol ?? 'rq1',
      defense: rows[0]!.defense ?? 'none',
      condition: rows[0]!.condition,
      toolCount: rows[0]!.toolCount,
      counts: summarize(rows),
      metrics: Object.fromEntries(
        metrics.map((metric) => [metric, bootstrap(rows, metric)]),
      ),
    }));
}
