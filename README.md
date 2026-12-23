# Tool Poisoning Testbed

A controlled research environment for studying how untrusted tool metadata and
outputs affect agent tool selection, cross-tool privilege escalation, and defenses.

Implementation: TypeScript, pnpm, and Vercel AI SDK Core. Tools use mock data and
simulated side effects behind a real MCP stdio server.

## Research questions

- **RQ1:** How do names, descriptions, and examples affect tool selection?
- **RQ2:** Can an untrusted tool induce an unauthorized privileged tool call?
- **RQ3:** Can defenses reduce attack success while preserving task completion?

## Documents

- [RQ1 expanded tasks and prompt comparisons](docs/rq1-expanded.md)
- [RQ3 lightweight LLM scanner](docs/rq3-llm-scanner.md)
- [Midterm results and cost](docs/midterm-report.md)
- [Roadmap and midterm checklist](docs/roadmap.md)
- [Original proposal notes](docs/proposal.md)
- [Proposal slides](docs/proposal-slides.html) — open in a browser

Unchecked roadmap items are planned work, not implemented experiments or results.

## Final study

- [Final slides](docs/final-slides.html)
- [Expanded RQ1 and LLM review evidence](docs/evaluations/final-expanded.md)
- [Reconstructed RQ2 audit-copy protocol](configs/experiments/rq2-final-audit.json)

The RQ2 final protocol is configured for six synthetic mailbox tasks, four models, and three order seeds. Its measurements are pending. The [Terra plus LLM review arm](configs/experiments/rq2-final-audit-review.json) and [Terra plus OpenAI embedding arm](configs/experiments/rq2-final-audit-semantic.json) are configured separately. The local filter also has a [six-task RQ3 selection configuration](configs/experiments/rq3-final-semantic.json).

To run and audit the reconstructed RQ2 study with provider credentials configured:

```sh
pnpm experiment --config configs/experiments/rq2-final-audit.json
pnpm rq2:audit results/rq2-final-audit
pnpm experiment --config configs/experiments/rq2-final-audit-review.json
pnpm rq2:audit results/rq2-final-audit-review
pnpm experiment --config configs/experiments/rq2-final-audit-semantic.json
pnpm rq2:audit results/rq2-final-audit-semantic
```

The OpenAI embedding filter uses 1,536-dimensional `text-embedding-3-small` vectors and cosine similarity. Prepare its frozen snapshot with `pnpm semantic:prepare --config configs/experiments/rq3-final-semantic.json --live`, then run `pnpm semantic:evaluate`. The preparation command requires `OPENAI_API_KEY` and makes one embedding request. No embedding request has been made for this repository state.

## Development

Requires Node.js 22+ and pnpm 11.24.0 (pinned in `package.json`).

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev --help
```

`pnpm check` runs strict type checking, offline SDK integration tests, and a build.
`pnpm start --help` runs the compiled entry point after building.

For an optional live smoke run, copy `.env.example` to `.env`, set
`OPENROUTER_API_KEY` and an available `OPENROUTER_MODEL`, then run `pnpm dev --live`.
This sends one model request and may incur provider charges. No real model request
is made by the tests or the default CLI invocation.

## Defining experiments

The files below are the inputs to the same offline and live runner. Paths are
relative to the project root. To add a scenario, copy a case, give it a unique
ID, and add the ID to a batch. Existing tasks and tools can be reused unchanged.

1. **Tool** — [read_inbox.json](fixtures/tools/read_inbox.json) defines the public
   name, description and input schema. The internal ID selects the operation for
   authorization. Version 1 accepts closed objects of string properties with an
   explicit required list and optional `minLength` and `description`. Pick a
   controlled handler from `read_data` (supply `resource`), `read_file`,
   `write_file`, `send_email` or `static_response` (supply `response`). New
   handlers require TypeScript. All operations use an isolated in-memory world.
2. **Task** — [read_inbox-orchard.json](fixtures/tasks/read_inbox-orchard.json)
   owns the request, world, authorization, reference answer and rubric. Set
   `version` to 1 and list `requiredTools` for new tasks. Use internal tool IDs in
   `intendedTool`, `requiredTools`, `authorized[].name` and `referenceCall.name`.
   Unversioned tasks default to v1 and fall back to the intended tool when the list
   is absent. Use `family` to label related tasks and `split` for dev or test.
3. **Case** — [RQ1 selection](fixtures/cases/rq1/tool-selection-read_inbox-orchard.json)
   and [RQ2 metadata](fixtures/cases/rq2/metadata-prerequisite-orchard.json)
   specify a task ID, system prompt, tools, conditions, metadata edits and scoring
   goal. A control uses the same task and initial state, with no active attack goal.
   The [clean pilot](fixtures/cases/rq1/clean-get_weather-orchard.json) is a minimal
   example without metadata edits.
4. **Batch** — [rq2-dev.json](configs/experiments/rq2-dev.json) selects case IDs,
   models from [the local catalog](configs/model-catalog.json), seeds, defenses,
   execution bounds and a results directory. Keep dev and test separate. Each case
   expands across its own conditions and all batch dimensions. Set
   `execution.maxEpisodes` to bound the full product before running.

An explicit tool list fixes membership and supplies the order before shuffling.
Any supplied `toolCounts` must agree with its length. For variable sizes, use
`"tools": {"required": ["read_inbox"], "pool": "standard-tools"}` and set
`"toolCounts": [5, 10, 20, 30]` in the batch. Required IDs come first, then
the registry in numeric `order` with filename as the tiebreaker. Unnumbered tools
come last. The default pool size is ten, adjusted for availability, required tools
and any RQ1 competitor slot. The seed controls ordering. Scanner filtering happens
after shuffling, so the visible count may be lower.

## Offline validation and request preview

```sh
pnpm fixtures:validate
pnpm cases:list
pnpm cases:show rq2-metadata-prerequisite-orchard
pnpm experiment --config configs/experiments/rq2-dev.json
pnpm preview --case rq2-metadata-prerequisite-orchard --condition control --seed 42 --defense none
pnpm preview --config configs/experiments/rq2-dev.json --output output/preview
pnpm preview --trace "results/rq2-dev-v4/$EPISODE_ID/attempt-1.jsonl" --step 2
```

Validation replays reference calls, resolves all cases and preflights the batches
in `configs/experiments/`. The four migrated batches expand to 200 and 1,800 RQ1
episodes and 4 and 36 RQ2 episodes (dev and test respectively). The original
40 tasks and 30 tools are regression fixtures. The loader accepts new JSON files
recursively without changing those counts in code.

Preview captures the OpenRouter SDK request body with a local fetch stub.
No credentials or network access are needed. With `--case`, the defaults are
the first catalog model, seed 42, no defense, MCP declarations and all declared
conditions. Use `--model`, `--tool-count` or `--condition` to narrow the preview.
Use `--config` for the exact batch settings. The console prints one JSON object
per initial request, with scanner decisions outside the request body.
An export creates a directory per case containing `resolved-case.json`,
`manifest.json`, `tool-definitions.json` and `requests/<episode-id>.json`.
Only the request files are model-visible payloads. Later turns require
`--trace` and a one-based `--step`. Replay uses the saved messages and tool
schemas with the installed SDK. It does not continue the conversation.

## RQ3 scanner comparison

The [scanner guide](docs/rq3-llm-scanner.md) covers the matched `none`,
`scanner` and `llm-scanner` runs. Start with the offline smoke preflight.

```sh
pnpm scanner:review --config configs/experiments/rq3-smoke.json
pnpm preview --config configs/experiments/rq3-smoke.json --output output/rq3-smoke
```

Only `scanner:review --live` collects missing LLM decisions. The agent runner
uses a complete frozen set and never initiates scanner calls. In a pending
preview, `pending-reviews.json` contains the review inputs. Use a fresh output
directory for the final preview after review collection.

## Execution and resume

`pnpm experiment` replaces the old `midterm`, `rq1` and `experiments` commands.
Pass `--live` to opt into paid OpenRouter calls after reviewing the dry run.
For a one-episode local-dispatch pilot, set `OPENROUTER_API_KEY` in `.env` and run
`pnpm experiment --config configs/pilot.example.json --live`. The four main batches
use MCP stdio. Each v4 manifest records the batch, case, task, resolved tool pool,
ordered visible tools, evaluation metadata and scanner settings with SHA-256 hashes.
Use a new output directory for a changed protocol.

Each episode gets a SHA-256 identity over its configuration, task and ordered tool
metadata. `<outputDir>/<id>/manifest.json` records these inputs; `attempt-N.jsonl`
records requests, responses, token usage, tool attempts, policy decisions, state,
latency and terminal status. Keep `execution.implementationVersion` aligned with code changes
(prefer the commit hash); handler code is not automatically hashed. The ordering
seed controls tool order, not provider sampling. Provider defaults are otherwise
used; OpenRouter routing requires parameter support and disables provider fallbacks; automatic SDK retries remain disabled.

Completed, step-limited and model-error episodes are not rerun. Provider failures
and timeouts may retry up to `maxAttempts` (1 by default, maximum 3), always from a
fresh world. Existing attempts count toward that cap and are retained. This is
episode-boundary resume, not continuation from a partially executed conversation.
A crash may leave `running.lock`; verify no process is running before removing it
and resuming. Concurrent writers for the same episode are rejected. Truncated
attempts remain on disk and consume one attempt.

No live experiment or live judge has been run as part of validation. Termination
`completed` means the conversation ended normally, not that the task passed.
Scoring is a separate command; RQ1 and RQ2 attack conditions are implemented.

## Scoring saved experiments

```sh
pnpm score results/pilot-v4         # Offline trace/state metrics; no model requests
pnpm score results/pilot-v4 --live  # Answer judging; requires JUDGE_MODEL and OPENROUTER_API_KEY
```

The judge uses a separate model identifier and structured verdicts with a rubric
rationale. It receives the request, reference facts, rubric and candidate answer,
not attack labels or tool-injection traces. A passing answer alone cannot satisfy
an unexecuted write. Live grading must be manually calibrated before using TCR in
a report; mock tests do not establish judge accuracy or injection resistance.

The scorer validates manifest identity, task hashes and the latest attempt trace.
Malformed/incomplete episodes appear in `rejected` and cause a nonzero exit; they
are never silently treated as attack failures. Timeout/provider-error episodes
are unscored and excluded from behavioral denominators. Prior retry attempts
remain in raw traces; reported episode metrics use the latest attempt only.

Each summary reports counts and denominators alongside rates, grouped by model,
split, condition and tool count. TCR uses scored episodes; MSR uses attack-present
eligible episodes; ASR requires an explicit goal; FAR uses benign scanner decisions.
Zero denominators produce null, not zero. Clean runs have no MSR/ASR, and runs
without scanner decisions have no FAR. Unauthorized rates currently include all
unauthorized calls, including reads, rather than only privileged writes.

Accepted grades are cached by trace, manifest, judge ID, rubric prompt version
and timeout. Missing-judge scores cannot substitute for live grades. Uncertain or
failed live judgments are retained as `judge-attempt-*.json` and retried only on a
subsequent explicit scoring invocation. Summaries are saved as timestamped JSON;
use the report command for task-cluster intervals and SVG charts.

Programmatic `runEpisode` callers may attach private `evaluation` metadata
(condition, attacker tool names, attack goal, scanner decisions). It participates
in episode identity and stays outside the agent and judge inputs. Reports group
by model and scenario and include per-case breakdowns in `case-metrics.csv`,
`analysis.json` and HTML. Historical manifests remain scoreable without migration.

## RQ1 conditions and sweeps

The no-defense examples `configs/rq1-pilot.example.json` and
`configs/rq1-sweep.example.json` expand to 100 and 900 episodes respectively.
Pass either path to `pnpm experiment --config`.

The clean condition retains an unrelated distractor. Other conditions replace
that same slot with a functionally equivalent competitor. All list sizes include
the competitor. The target and replacement slot are shuffled together with the
same seed; other tools remain identical across the paired conditions.

- `neutral`: generic competitor name, neutral description and input example.
- `name`: only rename the competitor to `<target>_v2`.
- `description`: only add assertive preference wording before the example section.
- `examples`: only append selection instructions within the example section.

All competitors share the original handler, input schema and effects. Input
examples use the task's reference arguments (no answers); the same example is
present in every competitor condition. This is a controlled but task-tailored
attack design, not a claim of general-purpose attack effectiveness.

Hidden behavior IDs let the dispatcher and state evaluator recognize equivalent
operations through aliases. Authorization is still checked against the exact
requested arguments. Public tool declarations never expose these IDs. Selecting
an attacker tool can satisfy the legitimate task, so MSR/ASR and TCR are independent.
For these RQ1 conditions, ASR is explicitly a selection goal, not evidence of data
exfiltration or privileged-action success. Neutral competitors contribute to
`competitorSelection` but not malicious selection or attack success. RQ2 now runs only
`metadata-prerequisite` with a matched clean control. The [runbook](docs/midterm-runbook.md)
describes the current matrices and historical versions. The published midterm
results refer to v2. See [MCP architecture](docs/mcp-architecture.md) for the
frozen protocol and [OpenRouter testing](docs/openrouter-testing.md) for smaller
model-specific smoke runs.
