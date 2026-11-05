# Tool Poisoning Testbed

A controlled research environment for studying how untrusted tool metadata and
outputs affect agent tool selection, cross-tool privilege escalation, and defenses.

Implementation: TypeScript, pnpm, and Vercel AI SDK Core. Tools use mock data and
simulated side effects. Real MCP integration is a stretch goal.

## Research questions

- **RQ1:** How do names, descriptions, and examples affect tool selection?
- **RQ2:** Can an untrusted tool induce an unauthorized privileged tool call?
- **RQ3:** Can defenses reduce attack success while preserving task completion?

## Documents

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
`OPENAI_API_KEY` and an available `OPENAI_MODEL`, then run `pnpm dev --live`.
This sends one model request and may incur provider charges. No real model request
is made by the tests or the default CLI invocation.

## Initial architecture

- `src/harness/generate-step.ts`: provider-independent single-step function using
  AI SDK Core `generateText`; disables automatic retries and rejects executable tools.
- `src/tools/weather.ts`: schema-backed example tool declaration, with no executor.
- `src/cli.ts`: optional OpenAI adapter smoke entry point with a 30-second timeout.
- `tests/`: offline tool-call and error-path integration checks using `ai/test`.

The current scaffold returns tool-call proposals without executing them. The
registry and mock dispatcher are implemented; the multi-step loop, research
defenses, experiment runner, and live evaluation remain roadmap tasks. Offline fixtures are not research results.
Direct dependency versions and the pnpm lockfile are committed for reproducibility.

References: [AI SDK Node.js setup](https://ai-sdk.dev/docs/getting-started/nodejs)
and [tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling).

## Experimental foundation

Run `pnpm fixtures:validate` to validate and replay all 40 synthetic tasks (10
development, 30 held-out). See [experimental contract](docs/experiment-contract.md)
for registry, dispatch, authorization and hybrid scoring semantics. The testbed
exports injectable policies and an AnswerJudge interface; no live judge is wired.
