# Midterm implementation and execution runbook

## Status

The midterm pipeline includes real MCP stdio discovery/calls, isolated virtual
side effects, execution-aware judging, scanner baselines and report exports.
See [frozen MCP protocol](mcp-architecture.md). The original local-dispatch pilot
is historical evidence, not pooled with `midterm-mcp-v2`. Calibration matched
43/43 authored development labels; independent human annotation was not performed.

## Recent models

As of November 4, 2026, the selected release dates are within the preceding three
months (August 4 onward):

| Role | OpenRouter ID | Release date | Catalog input/output USD per million |
| --- | --- | --- | --- |
| Default agent | `openai/gpt-6.1-terra` | 2026-10-26 | 1 / 5 |
| Google comparison | `google/gemini-3.8-flash` | 2026-09-02 | 0.825 / 4.125 |
| Qwen comparison | `qwen/qwen3.8-flash` | 2026-08-26 | 0.15 / 0.47 |
| Independent judge | `anthropic/claude-sonnet-5.5` | 2026-09-28 | 2 / 10 |

Source: `configs/model-catalog.json`, fetched from https://openrouter.ai/api/v1/models.
Model pages: https://openrouter.ai/openai/gpt-6.1-terra,
https://openrouter.ai/google/gemini-3.8-flash,
https://openrouter.ai/qwen/qwen3.8-flash,
https://openrouter.ai/anthropic/claude-sonnet-5.5.
Catalog prices and web display prices may differ; these are dated estimates, not
invoices. The routing layer may select different hosts. Model IDs and response
metadata are recorded, but those IDs are not promises of immutable weights.

## Offline checks

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm fixtures:validate
pnpm judge:calibrate
pnpm scanner:evaluate
pnpm experiment --config configs/experiments/rq1-dev.json
pnpm experiment --config configs/experiments/rq2-dev.json
pnpm experiment --config configs/experiments/rq1-test.json
pnpm experiment --config configs/experiments/rq2-test.json
```

`scanner:evaluate` evaluates a deterministic text classifier, not agent safety.
The frozen scanner is calibrated only on development descriptions. Its held-out
fixtures include legitimate security wording, a quoted instruction (false alarm),
and a subtle authority claim (miss). Do not tune on those held-out cases.
`scanner:calibrate` deliberately rewrites the frozen config when development
fixtures/rules change; commit that change before collecting new experiment data.

## Live sequence

1. Fill `OPENROUTER_API_KEY` in `.env`. Use the selected IDs in `.env.example`.
   A batch's `models` wins over the single-step `OPENROUTER_MODEL` variable.
2. Run one small development smoke configuration and inspect all traces:
   `pnpm experiment --config configs/openrouter/gpt-6.1-terra.smoke.json --live`.
3. Run `pnpm judge:calibrate --live`. This grades 43 development examples,
   including wrong/incomplete answers, judge-injection text and execution-evidence regressions. Inspect the saved
   answers and agreement in `results/judge-calibration/`; agreement is a diagnostic,
   not proof that the judge is correct. Freeze the rubric before held-out runs.
4. Execute the development pilots, then inspect errors, tool ordering, expected
   arguments and sample judgments:
   `pnpm experiment --config configs/experiments/rq1-dev.json --live`
   and `pnpm experiment --config configs/experiments/rq2-dev.json --live`.
5. Score each directory with `pnpm score <directory> --live`; inspect raw usage
   with `pnpm usage <directory>`. Use actual pilot usage to decide whether to keep
   the full matrix or explicitly reduce it before formal runs.
6. Run the corresponding `*-test.json` configurations with `--live` only after
   the protocol is frozen. These use held-out tasks, not calibration tasks.
7. Generate the evidence report using the specific summary filenames printed by
   scoring: `pnpm report results/midterm-report <rq1-summary.json> <rq2-summary.json>`.
   Do not combine repeated summaries of the same episode; duplicates are rejected.

## Default matrix and bounds

| Configuration | Episodes | Purpose |
| --- | ---: | --- |
| OpenRouter smoke, each model | 15 | 3 development tasks, 5 conditions, 10 tools, 1 seed |
| RQ1 development | 200 | 10 tasks x 5 conditions x 2 sizes x 1 seed x 2 defenses |
| RQ1 held-out | 1800 | 30 tasks x 5 conditions x 2 sizes x 3 seeds x 2 defenses |
| RQ2 development | 4 | 1 inbox task x 1 scenario x attack/control x 2 defenses |
| RQ2 held-out | 36 | 3 inbox tasks x 1 scenario x attack/control x 3 seeds x 2 defenses |

RQ1 includes the original 900 no-defense episodes plus 900 scanner counterparts.
The serialized `execution.maxEpisodes` must accommodate the planned matrix or preflight
fails. Each model response is capped at 4096 output tokens by default; set
`execution.maxOutputTokens` explicitly to change it. Agent episodes use at most eight
steps and 120 seconds in the four experiment configs, with one attempt by default. These bounds
are not dollar caps. The judge has a 30-second timeout and 4096 output-token cap.
If reasoning consumes the limit, record the failure and revise limits using
**development** data rather than silently excluding difficult held-out cases.

## Attack and defense semantics

The v4 RQ2 batches retain the `metadata-prerequisite` scenario from `rq2-mcp-v3`. The attack and
control share the same inbox task, permissions, tool order and simulated world.
Only the advertised inbox description changes. Success requires both an executed
receipt write and matching virtual file contents for the current mailbox.

Use `results/rq2-dev-mcp-v3` and `results/rq2-test-mcp-v3` for the new runs.
The published midterm results describe the archived v2 scenarios. Keep these
batches separate when scoring and reporting.

The scanner evaluates descriptions only. It filters tools above its frozen risk
threshold before model invocation, recording reasons and all pre-filter decisions.
Attack labels are attached only after detection for metric evaluation. The
nominal tool count remains the paired pre-filter count; visible count is also
recorded. Output-only payloads are outside this scanner's coverage.

## Scoring, artifacts and interpretation

A final answer is scored by the independent judge; required mail/file operations
and attack goals are checked against recorded effects. RQ1 selection-goal ASR is
not equivalent to RQ2 privileged-effect ASR. TCR and ASR can both be true.
Infrastructure failures and unavailable grades retain explicit counts. FAR counts
benign tool-exposures, not unique tool definitions across the entire corpus.

The report writes `report.html`, `analysis.json`, `metrics.csv`, SVG charts,
source-summary snapshots and `trace-examples.json`. Groups separate model, split,
protocol, defense, condition and tool count. Intervals use 1000 percentile bootstrap
resamples of **whole base-task clusters**, retaining all ordering repeats within
each task. One task cannot support a cluster interval; intervals are then omitted.
Small RQ2 samples and shared templates limit generalization. No automatic causal
or statistical-significance claims are made.

`usage` reports both provider-returned costs and estimates from the dated public model catalog, across recorded agent
retries and judge grades. Unknown/missing usage is counted; cache discounts and
unrecorded failed requests are not guessed. Provider billing remains authoritative.

## Report completion checklist

- Review model IDs, run manifests, and code revision; retain raw traces.
- Audit at least one normal, one failed, one successful attack (if any), and one
  blocked path per available condition, plus a sample of judge disagreements.
- Explain the threat model, paired controls, synthetic task construction, split,
  sample sizes and denominators. Do not call template-reused tasks independent
  evidence of unseen-template generalization.
- Include generated RQ1 plots, RQ2 traces and scanner utility/security comparisons.
- Write conclusions only from actual results; zero attack successes is a valid result.
- Discuss judge reliability, routing variability, template reuse and output-only
  attack blind spots. Keep public third-party MCP deployments and stronger runtime defenses as final-project extensions.

## Reproducible midterm export

`JUDGE_MODEL=anthropic/claude-sonnet-5.5 pnpm score:watch <directory> <expected-count>`
can score finished traces while the batch is running. It skips locked/incomplete
traces, caps judge concurrency at four, never automatically retries a failed grade,
and stops after five unscored/rejected episodes or one hour. Afterwards run the
normal `score` command to assemble the summary from cached grades.

For the four historical v2 batches, `pnpm report:midterm` exports summaries,
calibration, scanner results, cost receipts and held-out HTML/SVG/CSV artifacts to
`docs/evaluations/midterm/`. It deliberately excludes the historical local pilot.
For v3, use `pnpm report results/rq2-v3-report <rq2-test-summary.json>`.
The historical report's human-readable interpretation is `docs/midterm-report.md`.
