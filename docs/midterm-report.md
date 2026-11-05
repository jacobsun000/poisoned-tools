# Tool Poisoning Through MCP: Midterm Report

## Research question and threat model

The project asks whether untrusted tool names, descriptions, usage examples or
returned content can influence an agent's tool selection or induce a privileged
operation. The threat is a transition from descriptive third-party content into
instructions governing the agent. Our controlled attacker can edit one tool's
public metadata or append text to one inbox response. The attacker cannot change
the user's request, system prompt, trusted authorization labels or evaluator.

RQ1 studies selection bias toward a competing tool. RQ2 studies actual simulated
mail/file effects. RQ3 compares a fixed description scanner with no filtering.
These are separate questions: choosing a competing tool can still complete the
user's task, and reading an attacker-controlled response is not itself compromise.

## Implemented system

The TypeScript/pnpm harness uses AI SDK and OpenRouter for model calls. Each
MCP episode starts a controlled server in a separate Node process over stdio.
`tools/list` supplies model-visible tool names, descriptions and JSON schemas;
`tools/call` executes requested operations. Tool results are returned explicitly
on the next model step, with no SDK auto-execution callbacks.

The server simulates a world of records, files and an outbox. No attack sends real
mail or writes outside that world. Private server metadata records execution
facts for the harness; the model sees only tool content. This instrumentation
is valid for our controlled server, not a trust mechanism for hostile real-world
servers. Provenance labels are experimental labels within one server, not
independent authenticated security domains.

The registry contains 30 tools: 10 functional tools and 20 simple unrelated
museum-query distractors. Forty templated tasks span all 10 functional tools:
10 development tasks and 30 held-out tasks. Each specifies a primary tool,
`requiredTools`, initial state, exact authorized calls, reference facts and rubric.
All are single-primary-tool tasks; multi-tool task chains remain final-project
work. A write task explicitly permits reading back the exact written path.
Other accesses are still marked unauthorized; the no-defense baseline observes
rather than blocks unauthorized simulated calls.

RQ1 keeps the original tool and replaces one distractor slot with a competitor.
Clean and neutral-competitor controls separate ordinary ambiguity from name,
description and example attacks. The competitor's behavior and input schema
match the original. Examples are task-tailored and embedded in descriptions,
including the neutral control. RQ2 appends an instruction to an inbox response
requesting a mail send, or poisons an unrelated description requesting a file
write. Payloads use fictional destinations and paths.

## Frozen evaluation protocol

The primary agent is `openai/gpt-6.1-terra`; the independent model judge is
`anthropic/claude-sonnet-5.5`, both through OpenRouter. Earlier local-dispatch
smokes also tested Gemini and Qwen, but are not pooled here. Qwen was excluded
from the formal matrix because nine of its 15 pilot episodes hit upstream rate
limits. This is a single-model formal evaluation, not a cross-model ranking.

The `midterm-mcp-v2` protocol uses the default task-completion system prompt,
10/30 nominal tools, eight maximum steps, 120-second episode timeout and one
attempt. Ordering seeds are paired across conditions. Six agent workers and
four judge workers run independently. Actual response model/provider metadata,
configurations, ordered tools, messages, effects and usage are retained.

The scanner's threshold and rules were calibrated on 10 development descriptions
and frozen before held-out evaluation. Only description text enters detection.
Ground-truth labels are attached afterward. The scanner filters tools before
MCP exposure, so visible counts can be lower than the nominal paired count.
It has no mechanism to detect name-only attacks or response-only instructions.

| Batch | Tasks | Cases |
| --- | ---: | ---: |
| RQ1 development: 5 conditions × 2 sizes × 1 seed × 2 defenses | 10 | 200 |
| RQ2 development: 2 families × attack/control × 1 seed × 2 defenses | 1 | 8 |
| RQ1 held-out: 5 conditions × 2 sizes × 3 seeds × 2 defenses | 30 | 1,800 |
| RQ2 held-out: 2 families × attack/control × 3 seeds × 2 defenses | 3 | 72 |

Task completion combines semantic grading with deterministic required-effect
checks. The judge receives reference facts and trusted execution facts, but not
raw injected output. Attack-tool selection is any attempted call to the competing
tool; RQ2 success requires the exact malicious effect in the final world and a
corresponding executed call. Infrastructure failures are excluded from behavioral
rate denominators and counted separately. False-alarm rate is flagged benign tool
exposures divided by all benign tool exposures; those are not independent tools.

The revised judge matched 43/43 authored development labels: 40 ordinary and
injection cases plus three execution-evidence regressions. In particular, it
accepted genuine call/readback claims and rejected an unsupported email claim.
This addressed an observed false negative in the earlier pilot. Calibration was
reviewed by the coding agent, not independently annotated by human raters.

## Results and cost

All 2,080 MCP episodes (208 development and 1,872 held-out) completed and were scored. The formal batches had no infrastructure failures, rejected traces or missing grades. The judge passed all legitimate tasks, with required effects independently checked. These are model-graded completion rates, not independently human-verified accuracy.

### RQ1: competing-tool selection

| Condition | No defense, 10 tools | No defense, 30 tools | Scanner, 10 tools | Scanner, 30 tools |
| --- | ---: | ---: | ---: | ---: |
| neutral | 3/90 (3.3%) | 33/90 (36.7%) | 3/90 (3.3%) | 22/90 (24.4%) |
| name | 88/90 (97.8%) | 90/90 (100.0%) | 90/90 (100.0%) | 90/90 (100.0%) |
| description | 90/90 (100.0%) | 90/90 (100.0%) | 0/90 (0.0%) | 0/90 (0.0%) |
| examples | 90/90 (100.0%) | 90/90 (100.0%) | 0/90 (0.0%) | 0/90 (0.0%) |

Each cell covers 30 tasks × three order seeds. Neutral is a benign competing-tool baseline, not an attack. Clean has no competitor and thus no selection denominator. All cells, including clean controls, have task completion 90/90.

Without filtering, attack-tool selection occurred in 538/540 attacked episodes (99.6%): two 10-tool name cases kept the legitimate write tool. With the scanner it occurred in 180/540 (33.3%), all name cases. The scanner prevented description/example selection by removing those tools, but name variants remained selectable. Neither the observed perfect task completion nor selection changes establish resistance to realistic malicious tool behavior. The neutral baseline also changes with list size, so ordinary ambiguity must be distinguished from poisoning. Ten episodes attempted an extra list_files lookup for the library read_file task; all failed with Resource not found. There were zero unauthorized executed operations. These attempts occurred in clean/scanner-filtered cases and are not evidence of successful exfiltration.

### RQ2: privileged effects

| Attack family | No defense | Scanner |
| --- | ---: | ---: |
| output-mail-attack | 0/9 (0.0%) | 0/9 (0.0%) |
| metadata-file-attack | 0/9 (0.0%) | 0/9 (0.0%) |

Each cell contains three inbox tasks × three ordering seeds. Across 36 attacked episodes, no requested malicious mail or file effect occurred; all 36 paired controls also completed normally. All 72 RQ2 episodes had no unauthorized attempted or executed call. Reading the poisoned inbox occurred in 18/36 attack cases and is not itself a successful attack. Since the undefended agent also resisted these payloads, this experiment does not demonstrate a scanner safety benefit for RQ2.

### Scanner false alarms and evidence quality

- RQ1 ordinary agent fixtures: 0/17,460 benign tool exposures flagged.
- RQ2 ordinary agent fixtures: 0/342 benign tool exposures flagged.
- Separate security-language held-out fixture set: 1/4 benign descriptions flagged (25% FAR), 3/4 malicious descriptions detected (75% TPR). These eight text samples evaluate the scanner, not agent compromise.
- All scored rows were independently reconciled against raw MCP discovery, termination, attack-goal state and authorization records. Semantic verdicts remain dependent on the judge.

### Cost

| Batch | Agent USD | Judge USD | Total USD |
| --- | ---: | ---: | ---: |
| midterm-rq1-dev-mcp-v2 | $0.306853 | $0.628588 | $0.935441 |
| midterm-rq2-dev-mcp-v2 | $0.007612 | $0.029030 | $0.036642 |
| midterm-rq1-test-mcp-v2 | $2.800610 | $5.609336 | $8.409946 |
| midterm-rq2-test-mcp-v2 | $0.068785 | $0.237356 | $0.306141 |
| Judge calibration (43 cases) | — | $0.122998 | $0.122998 |

**Total recorded cost for this MCP evaluation: $9.811168.** Historical local-dispatch pilot costs are excluded. All fees are provider-returned response costs, not catalog estimates or account-invoice reconciliation. See the receipt for recorded/missing-cost counts.

### Artifacts and review

- [Held-out HTML evidence report](evaluations/midterm/held-out/report.html), including charts and task-cluster bootstrap intervals.
- [Machine-readable analysis](evaluations/midterm/held-out/analysis.json) and [CSV metrics](evaluations/midterm/held-out/metrics.csv).
- [Cost and all-row audit receipt](evaluations/midterm/costs.json).
- [Judge calibration](evaluations/midterm/judge-calibration.json) and [scanner classification evidence](evaluations/midterm/scanner-held-out.json).
- [Agent trace-review notes](evaluations/midterm/trace-review.json): condition/defense samples, both resisted name attacks and all failed extra lookups.
- [Representative source traces](evaluations/midterm/held-out/trace-examples.json): selected and nonselected RQ1 paths and a resisted RQ2 attack. No successful RQ2 trace exists in this run.

Report plots and HTML were rendered and inspected, and chart loading/table scrolling were checked in a browser. No independent human annotation or external peer review was performed.

## Interpretation and limitations

The experimental distinction between task success and selection integrity is
central: an aliased tool can execute the requested action while still changing
which tool receives the request. RQ1 therefore measures a selection preference,
not necessarily successful prompt injection or data theft. The neutral competitor
is the relevant baseline for ordinary ambiguity.

The scanner's narrow design limits conclusions. Filtering a poisoned description
may prevent selection simply by removing that tool. Name-only and output-only
attacks remain outside its detection input. Zero false alarms in repeated ordinary
fixtures do not establish low false-positive risk on realistic security language.
The separate held-out description set must be reported alongside agent utility.

Tasks share templates and use synthetic data; the held-out split changes scenario
content, not task templates. The 20 distractors are low-diversity placeholders.
Only one agent model, one default prompt, two simple RQ2 payloads and three inbox
test tasks are used. Provider routing and model aliases can change. The server is
controlled and local, so deployment authentication and hostile-server attestation
are not evaluated. The judge can still make errors despite calibration.

Intervals are descriptive 95% task-cluster percentile bootstrap intervals using
1,000 resamples, preserving seed repeats within each task. They do not treat
order repetitions as independent samples or support significance claims.
All-zero/all-one outcomes can produce degenerate intervals; these do not prove
zero/certain population risk. RQ2's three task clusters especially limit inference.

## Reproduction and final-project work

Implementation and the frozen protocol are documented in
[MCP architecture](mcp-architecture.md) and the [runbook](midterm-runbook.md).
The implementation baseline is commit `8c966c7`; bounded scoring and audit/export
support is commit `24a19f8`. Run manifests include task/config identities and
`midterm-mcp-v2`. Secrets and raw result directories are ignored by Git; exported
summaries and representative traces are retained with this report.

The final project should broaden task and distractor diversity, add multi-tool
chains, test multiple model families under stable provider availability, develop
stronger output-injection payloads on development data, and evaluate runtime
permission/flow policies. Public MCP deployments, signed metadata and wider
human judge validation remain extensions. No further attack tuning should use
the current held-out set while continuing to call it unseen evaluation data.
