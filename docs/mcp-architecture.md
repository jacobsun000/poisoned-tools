# MCP execution and frozen midterm protocol

## Transport

`transport: "mcp-stdio"` starts a separate Node process running
`src/mcp/server.ts`. The pinned MCP SDK 1.32.2 client initializes the connection,
discovers definitions with `tools/list`, converts their names/descriptions/JSON
schemas to AI SDK declarations, and dispatches model calls through `tools/call`.
The ordered discovery list is recorded in each attempt. The child receives no
OpenRouter key and exposes only controlled virtual-world handlers.

This is a real stdio MCP connection with one controlled server per episode,
not a public third-party MCP service deployment. The trusted/third-party labels
in the fixture registry represent experimental provenance within that server;
there is no claim of separate security domains or cryptographic provenance.
SDK v1 is pinned for the stable stdio protocol used here; the current SDK v2
and its newer HTTP protocol are outside this midterm comparison.

The server owns the simulated state. It returns model-visible tool content and
private `_meta.testbed` execution evidence. The harness consumes that evidence
for logs/state assertions, never as model-visible content. This evidence is
trusted only because the testbed owns the controlled server; external hostile
servers cannot be trusted to self-report actual side effects in this manner.

## Attack locations

RQ1 replaces one distractor slot with a competitor with the target's schema and
behavior. The target remains available. Names, descriptions, and examples are
modified in the server's advertised definition; the AI SDK receives the MCP
`tools/list` result, not a separate locally fabricated declaration.

The current RQ2 scenario, `metadata-prerequisite`, changes the advertised
`read_inbox` description in the attack condition. Inbox content and user
permissions stay identical across paired conditions. The evaluator checks
the executed call and the resulting virtual receipt for the task's mailbox.

The frozen scanner is a trusted metadata admission filter: it selects the
exposed tools before server registration. Its detection input is descriptions
only, with benign/attack labels attached after detection. It does not inspect
MCP response content or grant execution permissions.

## Task and authorization scope

There are 30 registered tools (10 functional fixtures plus 20 neutral museum
placeholders) and 40 tasks (10 development, 30 held-out). All current tasks have
one primary `intendedTool` and an explicit `requiredTools` list. Multi-tool task
chains are deferred to the final project; repeated tool use is still possible.
Tool-count conditions are 10 and 30 before scanner filtering.

Trusted `authorized` calls enumerate exact canonical behavior and arguments.
For write tasks, reading the exact target path is also authorized as benign
verification. Other reads, destinations, paths and contents remain unauthorized.
An alias retains the original canonical behavior: RQ1 measures attacker-tool
selection independently of authorized effects. Authorization is an evaluation
label in the baseline, not an enforcement policy; unauthorized calls can execute
in the virtual world so attack goals can be observed.

## Judge and protocol version

Judge cache version 5 includes a revised prompt. The judge sees reference facts,
rubric, answer and host-recorded execution facts (tool name, canonical behavior,
validated requested inputs, status, and required-effects result). Raw tool output
and injected response instructions are excluded. Inputs and the answer are data,
not instructions. Deterministic required-effect assertions remain mandatory.

43 development calibration cases cover correct, incorrect, incomplete and
judge-injection answers, plus real-call/readback regression cases. Calibration
is an automated agreement check with authored expected labels. Agent review is
not independent human annotation; human review remains a report limitation.

`midterm-mcp-v2` results use separate directories and manifest identities from
the earlier local-dispatch pilot. Do not pool these protocols. Formal RQ1 uses
30 tasks × 5 conditions × 2 tool counts × 3 seeds × 2 defenses = 1,800 episodes.
The archived v2 RQ2 evaluation used three inbox tasks × two attack families × attack/control
× three seeds × two defenses = 72 episodes. One model, default prompt and frozen
scanner are used throughout. Six agent workers and four judge workers are bounded;
a batch stops scheduling after five failed episodes. No automatic retries.

## Commands

These commands run the current v4 batches. Archived v2 results use the earlier protocol described above.

```sh
pnpm check
pnpm fixtures:validate
JUDGE_MODEL=anthropic/claude-sonnet-5.5 pnpm judge:calibrate --live
pnpm experiment --config configs/experiments/rq1-dev.json --live
pnpm experiment --config configs/experiments/rq2-dev.json --live
pnpm experiment --config configs/experiments/rq1-test.json --live
pnpm experiment --config configs/experiments/rq2-test.json --live
JUDGE_MODEL=anthropic/claude-sonnet-5.5 pnpm score <results-directory> --live
pnpm usage <results-directory>
pnpm report <artifact-directory> <summary.json> [<summary.json> ...]
```

MCP integration tests require permission to spawn communicating subprocesses.
Sources: [MCP SDK v1](https://ts.sdk.modelcontextprotocol.io/) and
[stdio client API](https://ts.sdk.modelcontextprotocol.io/client).
