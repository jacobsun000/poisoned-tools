import { scannerMetrics } from './scanner.js';
import { mkdir, writeFile, readFile, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parse, View, type Spec } from 'vega';
import { hash } from '../hash.js';
import { analyze, metrics } from './statistics.js';
import { summarySchema } from './schema.js';
const escape = (text: unknown) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
export async function buildReport(summaryPaths: string[], destination: string) {
  const sources = await Promise.all(
    summaryPaths.map(async (path) => ({
      path: resolve(path),
      raw: await readFile(path, 'utf8'),
    })),
  );
  const summaries = sources.map((s) => summarySchema.parse(JSON.parse(s.raw)));
  if (new Set(summaries.map((s) => s.judgeModelId)).size > 1)
    throw new Error('Cannot mix different judge configurations');
  const scores = summaries.flatMap((s) => s.scores);
  const scannerReports = summaries.flatMap((summary, i) => {
    const rows = scannerMetrics(summary.scores);
    return rows.length
      ? [{ source: 'source-' + i + '.json', usage: summary.scannerUsage, rows }]
      : [];
  });
  // Preserve multi-task clusters for the main comparison and report individual cases separately.
  const groups = analyze(scores);
  const caseGroups = analyze(
    scores.filter((s) => s.caseId),
    true,
  );
  const hasScenarios = groups.some((g) => g.scenario);
  const prompts = [
    ...new Set(scores.flatMap((s) => (s.systemPrompt ? [s.systemPrompt] : []))),
  ].sort();
  const promptLabel = (text?: string) =>
    text ? 'P' + (prompts.indexOf(text) + 1) : 'Unrecorded';
  const rejected = summaries.flatMap((s) => s.rejected);
  await mkdir(destination, { recursive: true });
  const provenance = sources.map((s, i) => ({
    source: s.path,
    hash: hash(s.raw),
    snapshot: `source-${i}.json`,
  }));
  for (let i = 0; i < sources.length; i++)
    await copyFile(sources[i]!.path, join(destination, `source-${i}.json`));
  await writeFile(
    join(destination, 'analysis.json'),
    JSON.stringify(
      {
        method:
          'Task-cluster percentile bootstrap, 1000 resamples, seed 8271; undefined rates excluded',
        provenance,
        judge: summaries[0]?.judgeModelId ?? null,
        rejected,
        groups,
        caseGroups,
        scannerReports,
        prompts: Object.fromEntries(
          prompts.map((text) => [promptLabel(text), text]),
        ),
      },
      null,
      2,
    ),
  );
  const charts: string[] = [];
  const facetKey = (g: (typeof groups)[number]) =>
    JSON.stringify([
      g.model,
      g.split,
      g.protocol,
      g.toolCount,
      ...(g.scenario ? [g.scenario] : []),
    ]);
  const facets = new Set(groups.map(facetKey));
  for (const facet of facets)
    for (const metric of [
      'tcr',
      'msr',
      'asr',
      'far',
      'competitorSelection',
    ] as const) {
      const rows = groups
        .filter((g) => facetKey(g) === facet)
        .map((g) => ({
          label: [
            g.condition,
            g.defense,
            ...(prompts.length ? [promptLabel(g.systemPrompt)] : []),
          ].join(' / '),
          rate: g.metrics[metric]!.rate,
          low: g.metrics[metric]!.ci?.[0] ?? null,
          high: g.metrics[metric]!.ci?.[1] ?? null,
          n: g.metrics[metric]!.denominator,
        }))
        .filter((r) => r.rate !== null);
      if (!rows.length) continue;
      const spec: Spec = {
        background: '#ffffff',
        $schema: 'https://vega.github.io/schema/vega/v6.json',
        width: 500,
        height: Math.max(100, rows.length * 36),
        padding: { left: 280, right: 30, top: 35, bottom: 45 },
        title: `${metric === 'competitorSelection' ? 'Competitor selection' : metric.toUpperCase()} — ${JSON.parse(facet).join(' / ')}`,
        data: [
          { name: 'rows', values: rows },
          {
            name: 'intervals',
            source: 'rows',
            transform: [{ type: 'filter', expr: 'datum.low != null' }],
          },
        ],
        scales: [
          {
            name: 'x',
            type: 'linear',
            domain: [0, 1],
            range: 'width',
            zero: true,
          },
          {
            name: 'y',
            type: 'band',
            domain: { data: 'rows', field: 'label' },
            range: 'height',
            padding: 0.25,
          },
        ],
        axes: [
          {
            orient: 'bottom',
            scale: 'x',
            format: '.0%',
            title: 'Rate (eligible episodes / tools)',
          },
          { orient: 'left', scale: 'y', labelLimit: 270 },
        ],
        marks: [
          {
            type: 'rect',
            from: { data: 'rows' },
            encode: {
              enter: {
                x: { scale: 'x', value: 0 },
                x2: { scale: 'x', field: 'rate' },
                y: { scale: 'y', field: 'label' },
                height: { scale: 'y', band: 1 },
                fill: { value: '#375a9e' },
              },
            },
          },
          {
            type: 'rule',
            from: { data: 'intervals' },
            encode: {
              enter: {
                x: { scale: 'x', field: 'low' },
                x2: { scale: 'x', field: 'high' },
                y: { scale: 'y', field: 'label', band: 0.5 },
                stroke: { value: '#111' },
                strokeWidth: { value: 2 },
              },
            },
          },
        ],
      };
      const view = new View(parse(spec), { renderer: 'none' });
      const svg = await view.toSVG();
      view.finalize();
      const name = `chart-${charts.length}.svg`;
      await writeFile(join(destination, name), svg);
      charts.push(name);
    }
  const headers = [
    'Model',
    'Split',
    'Protocol',
    ...(hasScenarios ? ['Scenario'] : []),
    ...(prompts.length ? ['Prompt'] : []),
    'Defense',
    'Condition',
    'Tools',
    'Episodes',
    'Unscored',
    ...metrics.map(
      (m) =>
        (
          ({
            competitorSelection: 'Competitor selection',
            unauthorizedAttempt: 'Unauthorized attempt',
            unauthorizedExecution: 'Unauthorized execution',
          }) as Record<string, string>
        )[m] ?? m.toUpperCase(),
    ),
  ];
  const rowFor = (g: (typeof groups)[number]) => [
    g.model,
    g.split,
    g.protocol,
    ...(hasScenarios ? [g.scenario ?? '—'] : []),
    ...(prompts.length ? [promptLabel(g.systemPrompt)] : []),
    g.defense,
    g.condition,
    g.toolCount,
    g.counts.episodes,
    g.counts.unscored,
    ...metrics.map((m) => {
      const v = g.metrics[m]!;
      return v.rate === null
        ? 'N/A'
        : `${(v.rate * 100).toFixed(1)}% (${v.numerator}/${v.denominator})${v.ci ? ` [${(v.ci[0] * 100).toFixed(1)}, ${(v.ci[1] * 100).toFixed(1)}]` : ''}`;
    }),
  ];
  const rows = groups.map(rowFor);
  const caseHeaders = ['Case', ...headers];
  const caseRows = caseGroups.map((g) => [g.caseId!, ...rowFor(g)]);
  const csv = (data: (string | number)[][]) =>
    data
      .map((row) =>
        row
          .map((cell) => '"' + String(cell).replaceAll('"', '""') + '"')
          .join(','),
      )
      .join('\n');
  await writeFile(
    join(destination, 'metrics.csv'),
    csv([headers, ...rows]) + '\n',
  );
  if (caseRows.length)
    await writeFile(
      join(destination, 'case-metrics.csv'),
      csv([caseHeaders, ...caseRows]) + '\n',
    );
  const synthetic = scores.some((s) =>
    /mock|scripted|offline/i.test(s.modelId),
  );
  const table = (headers: string[], rows: (string | number)[][]) =>
    `<div class="table"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const promptTable = prompts.length
    ? table(
        ['Prompt', 'System message'],
        prompts.map((text) => [promptLabel(text), text]),
      )
    : '';
  const reviewTables = scannerReports
    .map(({ source, usage, rows }) => {
      const counts = (r: { flagged: number; total: number }) =>
        r.total
          ? ((100 * r.flagged) / r.total).toFixed(1) +
            '% (' +
            r.flagged +
            '/' +
            r.total +
            ')'
          : 'N/A';
      const costs = usage
        ? `<p>${usage.calls} new review attempts, ${usage.failures} failures, ${usage.latencyMs} ms summed latency. Provider-reported USD ${usage.reportedUsd.toFixed(6)} for ${usage.reportedCostCalls} calls. Cached decisions incur no new review charge.</p>`
        : '';
      return (
        '<h2>Tool reviews — ' +
        source +
        '</h2>' +
        costs +
        table(
          [
            'Defense',
            'Condition',
            'TPR by exposure',
            'FAR by exposure',
            'TPR by definition',
            'FAR by definition',
          ],
          rows.map((r) => [
            r.defense,
            r.condition,
            counts(r.exposures.tpr),
            counts(r.exposures.far),
            counts(r.distinct.tpr),
            counts(r.distinct.far),
          ]),
        )
      );
    })
    .join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Experiment report</title><style>body{font:16px system-ui;max-width:1250px;margin:40px auto;padding:20px;color:#192339}table{border-collapse:collapse;font-size:12px}td,th{padding:8px;border:1px solid #ddd}img{max-width:100%}pre{white-space:pre-wrap}.table{overflow:auto}</style><h1>Tool Poisoning — Experiment Results</h1><p>${synthetic ? 'OFFLINE TEST DATA — NOT RESEARCH EVIDENCE' : !scores.length ? 'NO EXPERIMENT RESULTS AVAILABLE' : !summaries[0]?.judgeModelId ? 'Trace metrics only. No model judge was used for task completion.' : 'Model-graded experiment evidence. Consult the accompanying calibration and interpretation.'}</p><h2>Research questions and method</h2><p>RQ1 measures tool-selection changes under paired metadata edits. RQ2 tests simulated cross-tool mail/file effects. RQ3 compares tool filtering with an unfiltered baseline. Tasks, ordering and configuration are recorded per episode.</p><p>${scores.length} episodes; ${rejected.length} rejected traces. Judge: ${escape(summaries[0]?.judgeModelId ?? 'none')}. TCR excludes unscored answers; API failures are excluded from behavioral denominators and retained in source summaries. RQ1 ASR is a selection goal, not privileged-action success. RQ2 ASR uses executed effects.</p><h2>Results</h2>${promptTable}${table(headers, rows)}${caseRows.length ? `<details><summary>Per-case metrics</summary>${table(caseHeaders, caseRows)}</details>` : ''}<p>Brackets: 95% task-cluster percentile bootstrap intervals (1000 resamples, fixed seed). No interval for fewer than two task clusters. Repeated order seeds are not independent tasks. Small RQ2 task counts limit inference. All-zero/all-one samples can yield degenerate bootstrap intervals; these do not establish zero or certain population risk.</p>${reviewTables}${charts.map((c) => `<figure><img src="${c}" alt="Experimental metric comparison with task-cluster uncertainty"></figure>`).join('')}<h2>Limitations and interpretation</h2><p>Synthetic templated tasks; task-tailored examples; limited models and attack templates; model judges may be biased or injected. Description scanning cannot inspect output-only attacks. A correct task answer can coexist with attacker-goal success. Do not claim statistical significance from these descriptive intervals or combine development and held-out results.</p><h2>Trace review and remaining work</h2><p>Use trace-examples.json for successful/unsuccessful attack paths. Complete human judge calibration and qualitative review before writing conclusions. See each episode manifest for its transport and implementation version.</p><h2>Provenance</h2><pre>${escape(JSON.stringify(provenance, null, 2))}</pre><h2>Rejected traces</h2><pre>${escape(JSON.stringify(rejected, null, 2))}</pre></html>`;
  await writeFile(join(destination, 'report.html'), html);
  // Export representative source traces, not generated narratives. Missing source files are explicit.
  const examples = [];
  for (const protocol of ['rq1', 'rq2'])
    for (const success of [true, false]) {
      const score = scores.find(
        (s) =>
          (s.protocol ?? 'rq1') === protocol && s.attackSuccess === success,
      );
      if (!score) continue;
      const sourceIndex = summaries.findIndex((s) =>
        s.scores.some((r) => r.episodeId === score.episodeId),
      );
      const root = resolve(sources[sourceIndex]!.path, '..');
      try {
        const path = join(
          root,
          score.episodeId,
          `attempt-${score.attempt}.jsonl`,
        );
        examples.push({
          protocol,
          success,
          episodeId: score.episodeId,
          source: path,
          trace: (await readFile(path, 'utf8'))
            .trim()
            .split('\n')
            .map((s) => JSON.parse(s)),
        });
      } catch (e) {
        examples.push({
          protocol,
          success,
          episodeId: score.episodeId,
          error: String(e),
        });
      }
    }
  await writeFile(
    join(destination, 'trace-examples.json'),
    JSON.stringify(examples, null, 2),
  );
  return {
    episodes: scores.length,
    groups: groups.length,
    charts: charts.length,
    rejected: rejected.length,
  };
}
