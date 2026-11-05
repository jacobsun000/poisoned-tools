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
