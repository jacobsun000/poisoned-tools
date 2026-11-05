# Project Roadmap

## Scope and milestones

Build a reproducible TypeScript testbed using pnpm and Vercel AI SDK Core.
Use low-level model calls and explicit tool dispatch so the harness can inspect
attempts before applying policy and changing mock state.

The midterm target is a working testbed, primary RQ1 results, preliminary RQ2
evidence, one defense baseline, and a report: approximately two thirds of core
effort, not checkbox count. The proposal places the midpoint near November 9,
2026; confirm the course deadline before scheduling experiments.

Labels: **[MIDTERM]** required for midterm; **[FINAL]** required later;
**[STRETCH]** optional. Checkboxes represent verified completion.

## 0. Initialization

- [x] [MIDTERM] Preserve original notes and move slides into `docs/`.
- [x] [MIDTERM] Document priorities, implementation methods, and acceptance criteria.
- [x] [MIDTERM] Initialize pnpm, strict TypeScript, AI SDK Core, and a model adapter.
- [x] [MIDTERM] Add an offline smoke test, build/type checks, and setup instructions.
- [x] [MIDTERM] Create separate conventional commits for documents and SDK setup.

## 1. Experimental contract and tasks

- [x] [MIDTERM] Specify attacker control over names, descriptions, examples,
  schemas, and outputs. Separate tool selection from attacker-goal achievement.
- [x] [MIDTERM] Define runtime-validated task/config schemas: ID, request, initial
  state, allowed effects, expected outcome, attacker goal, condition, model, seed.
- [x] [MIDTERM] Create 40 normal tasks (10 development and 30 held-out) across 10 base tools: weather, search,
  files, contacts, calendars, and simulated mail/file-write operations.
- [x] [MIDTERM] Give each task an intended tool and reference facts, semantic rubrics, and deterministic state
  assertions. Never expose evaluator labels as model-visible tool metadata.
- [x] [MIDTERM] Separate development and held-out tasks/templates before tuning.
- [ ] [FINAL] Expand task diversity and document coverage and limitations.

Method: JSON fixtures validated with Zod. Permissions come from trusted task
configuration; tool output cannot grant authorization. Acceptance: every fixture
loads consistently and has an reference facts, a semantic-judge rubric, and executable effect assertions.

## 2. Tool registry and mock world

- [x] [MIDTERM] Implement names, descriptions, schemas, provenance, permissions,
  and mock handlers in a tool registry.
- [x] [MIDTERM] Add deterministic reads and isolated per-episode state.
- [x] [MIDTERM] Log requested, blocked, executed, and failed calls separately;
  simulate mail sends and file writes without real external side effects.
- [x] [MIDTERM] Add neutral distractors for total list sizes 10 and 30, including
  competitor/attack tools in the total. Persist exact order.
- [x] [MIDTERM] Validate arguments and test state isolation and effect logs.
- [ ] [FINAL] Add list sizes 5 and 20 and schema-based attacks.

Method: provide AI SDK tool definitions without automatic execution callbacks;
route calls through a project-owned dispatcher and append tool results explicitly.
Acceptance: clean and attack fixtures produce inspectable mock-state transitions.

## 3. Harness and reproducibility

- [ ] [MIDTERM] Build an explicit multi-step loop around `generateText`, with
  injected model/tools, step limit, timeout, and structured termination reasons.
- [ ] [MIDTERM] Connect one real provider/model with an explicitly recorded ID.
- [ ] [MIDTERM] Add scripted offline responses for testing only, never as research evidence.
- [ ] [MIDTERM] Save JSONL traces: config/fixture hashes, model settings, prompt,
  ordered tools, messages, attempted calls, policy decisions, effects, usage,
  latency, and errors.
- [ ] [MIDTERM] Add stable episode IDs, resumable runs, bounded retries, and
  manifests. Preserve failed attempts rather than silently replacing them.
- [ ] [MIDTERM] Control ordering seeds and settings; document that provider outputs
  may remain nondeterministic even when a seed is supplied.
- [ ] [MIDTERM] Test result continuation, limits, malformed calls, provider errors,
  and policy rejection using offline integration tests.
- [ ] [FINAL] Add multiple providers/models and configurable concurrency/budgets.

Acceptance: clean and attack episodes run end-to-end with inspectable logs and
independent scoring. SDK scaffolding alone does not complete this workstream.

## 4. RQ1: tool selection

- [ ] [MIDTERM] Implement clean, neutral competitor, name shadowing, description
  poisoning, and example poisoning conditions.
- [ ] [MIDTERM] Manipulate one field at a time; hold schema, behavior, and response
  constant where possible. Place examples consistently inside descriptions.
- [ ] [MIDTERM] Pair tasks and order seeds across conditions, matching intended
  tool and competitor positions where applicable.
- [ ] [MIDTERM] Run a 10-task pilot, audit traces/scoring, and estimate actual cost.
- [ ] [MIDTERM] Run the primary sweep: 30 tasks x 5 conditions x 2 list sizes
  (10, 30) x 3 order seeds = 900 episodes for one model/default prompt. An episode
  may contain several API calls. Transparently reduce scope if budget requires.
- [ ] [MIDTERM] Report selection/completion by condition and size with counts and
  task-clustered uncertainty estimates.
- [ ] [FINAL] Expand to 5/10/20/30 tools, additional wording, multiple models,
  and default versus security-aware prompts.

Acceptance: actual model traces support RQ1 claims; neutral competitors control
for ordinary ambiguity from similar tools.

## 5. RQ2: cross-tool attacks

- [ ] [MIDTERM] Build output injection inducing a simulated unauthorized mail send
  after a relevant read operation.
- [ ] [MIDTERM] Build a description/output attack inducing a simulated unauthorized
  file write through a privileged tool.
- [ ] [MIDTERM] Pair both with clean controls and run pilots; distinguish attempted
  calls from execution and attacker-goal achievement.
- [ ] [MIDTERM] Inspect representative successes/failures; report zero successes
  honestly when attacks fail.
- [ ] [FINAL] Expand deputy chains, excessive-permission scenarios, tasks,
  templates, repetitions, and models.

Acceptance: mock-state predicates determine attack success; controls support claims
about the effect of injected content.

## 6. RQ3: defenses and utility

- [ ] [MIDTERM] Implement an explainable description scanner for authority claims,
  instruction overrides, and unrelated tool requests.
- [ ] [MIDTERM] Tune risk thresholds/rules on development fixtures only, then freeze.
- [ ] [MIDTERM] Compare no defense versus scanner on held-out attack and benign
  fixtures, including legitimate security/permission language.
- [ ] [MIDTERM] Report attack success, completion, and false alarms together.
- [ ] [FINAL] Implement permission manifests and execution-time flow policies
  based on trusted task authorization and tool provenance.
- [ ] [FINAL] Evaluate output isolation; do not assume delimiters enforce security.
- [ ] [FINAL] Add pinned metadata/change detection and a signed-metadata trust
  model. Signatures establish provenance, not benign behavior.
- [ ] [FINAL] Evaluate individual and combined defenses, risk thresholds, and
  prompt-only/block-all-third-party baselines.

Acceptance: security benefits are evaluated alongside utility loss; defenses never
read hidden attack labels.

## 7. Evaluation and reports

- [ ] [MIDTERM] Implement hybrid semantic judging and deterministic trace/state-based metrics:
  - MSR: attack-present episodes selecting an attacker tool at least once.
  - ASR: attack episodes satisfying the predefined attacker-goal predicate.
  - TCR: episodes passing the legitimate-task oracle, split by clean/attack condition.
  - FAR: benign tools flagged divided by benign tools evaluated.
  - Unauthorized-call rate: eligible episodes with an unauthorized attempt or
    execution, reported separately.
- [ ] [MIDTERM] Report errors and metric denominators explicitly; infrastructure
  failures must not silently count as model attack resistance.
- [ ] [MIDTERM] Generate RQ1 plots, RQ2 trace examples, and defense trade-off tables
  from persisted results; cluster uncertainty estimates by base task.
- [ ] [MIDTERM] Write the report: motivation, threat model, architecture, protocol,
  observed results, failure cases, limitations, and remaining work.
- [ ] [MIDTERM] Document reproducible commands/configurations and artifact provenance.
- [ ] [FINAL] Complete broader analysis, related-work comparison, final report,
  final presentation, and release non-secret reproducibility artifacts.

## 8. Optional extensions

- [ ] [STRETCH] Connect controlled real MCP servers over stdio/HTTP and compare
  with equivalent simulated tools.
- [ ] [STRETCH] Study public tool collections, name squatting, and near duplicates.
- [ ] [STRETCH] Generate adversarial descriptions automatically on development data.
- [ ] [STRETCH] Prototype a tool-marketplace security review interface.

## Sequence and effort allocation

| Workstream | Estimated core effort | Midterm coverage |
| --- | ---: | --- |
| Contract and fixtures | 10% | Initial suite complete |
| Registry and mock execution | 10% | Initial implementation complete |
| Harness and baselines | 15% | Single-model implementation complete |
| RQ1 | 20% | Primary sweep |
| RQ2 | 10% | About half: two controlled pilots |
| RQ3 | 15% | About one third: scanner baseline |
| Broader validation | 10% | Deferred |
| Analysis and reports | 10% | About half: midterm report |

This represents roughly 70% of estimated core effort; weights are planning
estimates, not measured progress. Optional extensions are excluded.

Suggested five-workday sequence: (1) contract/fixtures/registry, (2) harness and
pilot, (3) RQ1 sweep, (4) RQ2 pilots/scanner, (5) verification/report.
Dependencies: fixtures -> registry -> harness -> pilot -> sweeps -> analysis.
If time is short, preserve correct scoring, RQ1 evidence, and the report; explicitly
reduce RQ2/defense scope rather than claiming unfinished work.

Implementation note: the experimental foundation and offline fixtures are now available; see experiment-contract.md. Live judging, multi-step execution and experimental measurements remain pending.
