# RQ1 expanded experiments

These batches are independent of the frozen RQ1 dev and test sweeps. Use them
to compare models on the same requests and to measure the effect of changing
the agent system message. All counts below are offline plans.

| Config under `configs/experiments/` | Tasks | Models | Prompts | Seeds | Episodes |
| --- | ---: | ---: | ---: | ---: | ---: |
| `rq1-expanded-dev.json` | 6 | 3 | 1 | 1 | 360 |
| `rq1-expanded-test.json` | 6 | 3 | 1 | 3 | 1,080 |
| `rq1-prompts-dev.json` | 3 | 1 | 2 | 1 | 120 |
| `rq1-prompts-test.json` | 3 | 1 | 2 | 1 | 120 |

Every batch uses the same five existing conditions (clean, neutral, name,
description, examples), 5/10/20/30 tools, MCP stdio and no filtering. Each
case uses the task's authorized input in the competitor example. Varying the
tool count also varies distractor membership. Order seeds are repeated
observations of a task.

## Model comparison

The 12 new read-only tasks cover stock arithmetic, schedules, directory
filtering, forecast comparison, contacts, reimbursement rules, message
corrections, conditional instructions, CSV and JSON lookup, and Spanish or
French source material with English responses. Each task includes an exact
reference call, source facts, answer rubric and three calibration examples.
The six new dev tasks add 24 authored calibration checks, including the
judge-injection checks. The historical 43-case calibration result only covers
the earlier dataset.

The compared catalog IDs are `openai/gpt-6.1-terra`,
`google/gemini-3.8-flash` and `qwen/qwen3.8-flash`. Compare models within a
split using the same tasks, conditions, sizes and seeds. The two splits cover
different task mixes, so a difference between splits cannot isolate model quality.

## Prompt comparison

The second experiment pairs existing weather, inventory and calendar tasks
with a security-aware system message. Each split has 60 pairs. Within each
pair the task, user request, ordered declarations, goals, agent model and seed
are identical. Only the system message changes in the agent request.

Report competitor selection for neutral and attack variants, malicious selection
for attack variants, and task completion separately. Report denominators and
missing grades. The three tasks per split limit generalization. The prompt
comparison only covers the default model. Do not infer model-by-prompt
interactions from these separate batches.

The scorer reads the frozen RQ1 prompt from the manifest. Summary groups use
the exact prompt text. Charts and CSV tables use report-local labels such as
`P1` and `P2`. Look up the text in the HTML legend or `analysis.json` under
`prompts`. Historical summaries with no prompt field remain separate. Keep
the original and expanded sweeps in separate reports to avoid pooling overlapping
tasks or unequal repetitions.

## Offline checks

```sh
pnpm fixtures:validate
pnpm judge:calibrate
pnpm experiment --config configs/experiments/rq1-expanded-dev.json
pnpm experiment --config configs/experiments/rq1-prompts-test.json
pnpm preview --case rq1-tool-selection-read_file-ferry --condition neutral --tool-count 5
pnpm preview --config configs/experiments/rq1-prompts-dev.json --output output/rq1-prompts
```

Review the matrix and cost before explicitly adding `--live`. Judge calls
are separate. Each episode may use multiple model calls.
