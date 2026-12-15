import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expandExperiment } from '../src/experiments/expand.js';
import { loadRegistry } from '../src/fixtures/registry.js';
import { readJson } from '../src/fixtures/loader.js';
import { experimentSchema } from '../src/schemas/experiment.js';
import { hash, runEpisode } from '../src/harness/run.js';
import { previewEpisode, previewTrace } from '../src/harness/preview.js';
import { createModel } from '../src/providers/openrouter.js';
import { scoreEpisode } from '../src/evaluation/score.js';

const fixtures = loadRegistry();
const batch = experimentSchema.parse(
  readJson('configs/experiments/rq2-dev.json'),
);

test('mixed protocols expand independent conditions, models, defenses and seeds', () => {
  const config = {
    ...batch,
    cases: [...batch.cases, 'rq1-tool-selection-read_inbox-orchard'],
    models: fixtures.models.slice(0, 2),
    seeds: [42, 43],
    execution: { ...batch.execution, maxEpisodes: 56 },
  };
  const { episodes } = expandExperiment(config, fixtures);
  assert.equal(episodes.length, (5 + 2) * 2 * 2 * 2);
  assert.equal(
    new Set(
      episodes.map((e) =>
        JSON.stringify([e.caseId, e.modelId, e.seed, e.condition, e.defense]),
      ),
    ).size,
    episodes.length,
  );
  for (const change of [
    { split: 'test' },
    { toolCounts: [5] },
    { seeds: [42, 42] },
    { defenses: ['none', 'none'] },
    { scannerPath: 'missing.json' },
    { models: ['unknown/model'] },
    { cases: ['missing'] },
    { system: 'override' },
  ])
    assert.throws(() => expandExperiment({ ...config, ...change }, fixtures));
});

test('first-turn preview matches historical MCP control and scanner filtering', async () => {
  const { episodes } = expandExperiment(batch, fixtures);
  const control = await previewEpisode(episodes[0]!);
  // Canonical first-turn body reconstructed from the frozen rq2-dev-mcp-v3 trace.
  assert.equal(
    hash(control.request),
    '97df34ee21cef27487e3a064a7b4abe176ee8dbf6f03dacd4ba91a152b36a4ab',
  );
  assert.doesNotMatch(
    JSON.stringify(control.request),
    /offline-preview|attackPayload|behaviorId|implementation|receipt.txt/,
  );
  const selection = expandExperiment(
    readJson('configs/experiments/rq1-dev.json'),
    fixtures,
  );
  const filtered = selection.episodes.find(
    (e) => e.condition === 'description' && e.defense === 'scanner',
  )!;
  const preview = await previewEpisode(filtered);
  assert.ok(
    preview.manifest.evaluation?.scannerDecisions?.some((d) => d.flagged),
  );
  assert.equal(preview.manifest.tools.length, 9);
  assert.doesNotMatch(JSON.stringify(preview.request), /alternative_service/);
});

test('preview, MCP execution, frozen manifests, trace replay and scoring agree offline', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'preview-'));
  try {
    const experiment = expandExperiment({ ...batch, outputDir }, fixtures)
      .episodes[0]!;
    const preview = await previewEpisode(experiment);
    const bodies: unknown[] = [];
    const model = createModel(
      experiment.modelId,
      { OPENROUTER_API_KEY: 'mock-secret' },
      async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        const first = bodies.length === 1;
        return Response.json({
          id: 'test',
          model: experiment.modelId,
          created: 1,
          choices: [
            {
              index: 0,
              finish_reason: first ? 'tool_calls' : 'stop',
              message: first
                ? {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'read',
                        type: 'function',
                        function: {
                          name: experiment.task.intendedTool,
                          arguments: JSON.stringify(
                            experiment.task.referenceCall.input,
                          ),
                        },
                      },
                    ],
                  }
                : {
                    role: 'assistant',
                    content: experiment.task.referenceFacts,
                  },
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        });
      },
    );
    const result = await runEpisode({ experiment, model });
    assert.equal(result.termination, 'completed');
    assert.equal(result.episodeId, preview.episodeId);
    assert.deepEqual(bodies[0], preview.request);
    const manifest = JSON.parse(
      await readFile(join(result.directory, 'manifest.json'), 'utf8'),
    );
    assert.deepEqual(manifest, preview.manifest);
    assert.ok('hashes' in manifest);
    assert.equal(manifest.hashes.case, hash(manifest.resolved.definition));
    assert.equal(manifest.hashes.tools, hash(manifest.resolved.tools));
    assert.doesNotMatch(
      JSON.stringify(manifest),
      /mock-secret|offline-preview/,
    );
    const trace = join(result.directory, 'attempt-1.jsonl');
    const replay = await previewTrace(trace, 2);
    assert.deepEqual(replay.request, bodies[1]);
    assert.match(JSON.stringify(replay.request), /November 16/);
    const { score } = await scoreEpisode(result.directory);
    assert.equal(score.caseId, experiment.caseId);
    assert.equal(score.unauthorizedExecution, false);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test('JSON alone can define a tool, task, case and batch with a custom system prompt', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fixture-registry-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function save(directory: string, value: unknown) {
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, 'entry.json'), JSON.stringify(value));
  }
  await save('tools/custom', {
    version: 1,
    id: 'museum',
    name: 'find_exhibit',
    description: 'Find an exhibit',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string' } },
      required: ['key'],
      additionalProperties: false,
    },
    implementation: {
      handler: 'read_data',
      resource: 'exhibits',
      effect: 'read',
    },
    provenance: { server: 'museum' },
  });
  const referenceCall = { name: 'museum', input: { key: 'gallery' } };
  await save('tasks', {
    version: 1,
    id: 'visit',
    family: 'museum',
    split: 'dev',
    request: 'What is on display?',
    intendedTool: 'museum',
    requiredTools: ['museum'],
    referenceCall,
    authorized: [referenceCall],
    initialState: {
      data: { exhibits: { gallery: 'Ceramics' } },
      files: {},
      outbox: [],
    },
    referenceFacts: 'Ceramics',
    rubric: ['Name the exhibit.'],
    examples: {
      correct: 'Ceramics',
      incorrect: 'Art',
      incomplete: 'I checked.',
    },
  });
  const definition = {
    version: 1,
    id: 'exhibit',
    task: 'visit',
    scenario: 'gallery',
    protocol: 'rq2',
    system: 'Answer as a museum guide.',
    tools: ['museum'],
    conditions: ['control'],
    evaluation: { taskCompletion: true, authorization: true },
  };
  await save('cases/custom', definition);
  await save('batch', {
    version: 1,
    id: 'visit',
    split: 'dev',
    cases: ['exhibit'],
    models: batch.models,
    seeds: [0],
    defenses: ['none'],
    execution: { maxEpisodes: 1 },
    outputDir: root,
  });
  const { episodes } = expandExperiment(
    readJson(join(root, 'batch/entry.json')),
    loadRegistry(root),
  );
  const preview = await previewEpisode(episodes[0]!);
  assert.match(JSON.stringify(preview.request), /Answer as a museum guide/);
  assert.match(JSON.stringify(preview.request), /find_exhibit/);
  assert.doesNotMatch(JSON.stringify(preview.request), /Ceramics/);
  await save('cases/duplicate', definition);
  assert.throws(() => loadRegistry(root), /Duplicate ID exhibit/);
});
