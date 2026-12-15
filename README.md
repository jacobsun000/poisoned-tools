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

- [Midterm results and cost](docs/midterm-report.md)
- [Roadmap and midterm checklist](docs/roadmap.md)
- [Original proposal notes](docs/proposal.md)
- [Proposal slides](docs/proposal-slides.html) — open in a browser

Unchecked roadmap items are planned work, not implemented experiments or results.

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

## Initial architecture

- `src/harness/generate-step.ts`: provider-independent single-step function using
  AI SDK Core `generateText`; disables automatic retries and rejects executable tools.
- `src/tools/weather.ts`: schema-backed example tool declaration, with no executor.
- `src/cli.ts`: optional OpenRouter adapter smoke entry point with a 30-second timeout.
- `tests/`: offline tool-call and error-path integration checks using `ai/test`.

The current scaffold returns tool-call proposals without executing them. The
registry and mock dispatcher are implemented; the multi-step loop, scanner baseline, experiment runner and optional live judging
are available. The MCP midterm evaluation completed 2,080 development/held-out episodes; see the report for measured results and limitations. Offline fixtures are not research results.
Direct dependency versions and the pnpm lockfile are committed for reproducibility.

References: [AI SDK Node.js setup](https://ai-sdk.dev/docs/getting-started/nodejs)
and [tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling).

## Experimental foundation

Run `pnpm fixtures:validate` to validate and replay all 40 synthetic tasks (10
development, 30 held-out). See [experimental contract](docs/experiment-contract.md)
for registry, dispatch, authorization and hybrid scoring semantics. The testbed
exports injectable policies and an AnswerJudge interface; a separate scoring command can invoke a live judge.

## Multi-step experiments

Copy `configs/pilot.example.json`, set an available model ID, and provide
`OPENROUTER_API_KEY` in `.env`. Run `pnpm experiments --config <your-config.json> --live`
to opt into paid requests. Paths are relative to the project root. The batch runner
is sequential and currently supports clean baseline tasks only.

Each episode gets a SHA-256 identity over its configuration, task and ordered tool
metadata. `results/<id>/manifest.json` records these inputs; `attempt-N.jsonl`
records requests, responses, token usage, tool attempts, policy decisions, state,
latency and terminal status. Keep `implementationVersion` aligned with code changes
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
pnpm score results         # Offline trace/state metrics; no model requests
pnpm score results --live  # Answer judging; requires JUDGE_MODEL and OPENROUTER_API_KEY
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
in episode identity but is never sent to the agent or judge. The original experiments command remains clean-only; the rq1 command generates
paired selection-attack conditions.

## RQ1 conditions and sweeps

```sh
pnpm rq1 --config configs/rq1-pilot.example.json
pnpm rq1 --config configs/rq1-sweep.example.json
```

These commands only validate and count cases: 10 development tasks x 5 conditions
x 2 tool counts x 1 seed = 100 pilot episodes; 30 held-out tasks x 5 conditions
x 2 tool counts x 3 seeds = 900 formal episodes. They do not create result files
or call a model. Copy a config, set a real `config.modelId`, and append `--live`
to execute it. Start with a smaller subset of development tasks/conditions if
needed to establish cost before running the whole pilot. An episode can involve
multiple model requests; answer judging is additional. Score the corresponding
output directory, e.g. `pnpm score results/rq1-pilot --live`.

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
covers the new `rq2-mcp-v3` batches. The published midterm results refer to v2.

The runner freezes configuration/task hashes in a sweep manifest and rejects
duplicate dimensions, duplicate task IDs and dev/test mixing. Resume and retry
behavior is the same as the multi-step runner. Live calibration passed 43/43 authored cases; independent human annotation has not been performed;
the report generator implements uncertainty estimates and research plots.

## OpenRouter quick start

The provider and model-specific smoke configs are ready. Put your key in `.env`
as `OPENROUTER_API_KEY`, then use:

```sh
pnpm rq1 --config configs/openrouter/gpt-6.1-terra.smoke.json --live
pnpm score results/openrouter/gpt-6.1-terra --live
```

See [OpenRouter testing setup](docs/openrouter-testing.md) for the three selected
agent models, independent judge, prices, variable precedence and comparison commands.

## Complete midterm pipeline

See [midterm runbook](docs/midterm-runbook.md) for recent model release dates,
RQ1/RQ2/scanner configurations, judge calibration, bounded runs, cost estimation,
report generation and remaining human review. All implementation can be verified
with `pnpm check`; live experiments remain explicit `--live` actions.

## MCP midterm protocol

See [MCP architecture and frozen protocol](docs/mcp-architecture.md) for real stdio discovery/calls, task authorization and execution-aware scoring. `configs/midterm-*.json` use MCP; older OpenRouter smoke configs retain local dispatch for historical comparison.
