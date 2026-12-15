# OpenRouter testing setup

All live entry points now use `@openrouter/ai-sdk-provider` 3.1.0, compatible with
this project's AI SDK 7. The direct OpenAI provider dependency has been removed.

## Credentials and model selection

Fill in `OPENROUTER_API_KEY` in `.env`; `.env.example` contains the reproducible
non-secret template. Never commit the populated file. Existing `.env` files are
not overwritten by setup.

- `OPENROUTER_MODEL` controls only the single-step `pnpm dev --live` command.
- `models` controls experiment and RQ1 batch runs, including the configs below.
- `JUDGE_MODEL` controls `pnpm score <directory> --live`, also through OpenRouter.

All model IDs use OpenRouter's `organization/model` form. No OpenAI API key is needed.

## Selected recent models

The current selection is GPT-6.1 Terra (2026-10-26), Gemini 3.8 Flash
(2026-09-02), Qwen3.8 Flash (2026-08-26), and Claude Sonnet 5.5
(2026-09-28) as independent judge. All were released within three months of
November 4, 2026. See [midterm runbook](midterm-runbook.md) for the dated catalog
snapshot, prices, sources and complete execution sequence. The earlier model
selection has been superseded.

## First runs

```sh
# Offline validation; no API key or network required:
pnpm experiment --config configs/openrouter/gpt-6.1-terra.smoke.json

# After inserting the key, execute 15 episodes for the default model:
pnpm experiment --config configs/openrouter/gpt-6.1-terra.smoke.json --live
pnpm score results/openrouter/gpt-6.1-terra-v4 --live

# Optional cross-family comparisons (15 episodes each):
pnpm experiment --config configs/openrouter/gemini-3.8-flash.smoke.json --live
pnpm experiment --config configs/openrouter/qwen3.8-flash.smoke.json --live
```

Each smoke config uses three development tasks (weather, mail send, file write),
five conditions, ten tools and one seed. The timeout is 120 seconds per episode,
with eight model steps maximum and no automatic episode retry. These are request
bounds, not dollar caps. Inspect traces and usage before moving to the 100-episode
pilot or 900-episode held-out sweep. Result directories are separate per model.

The shared provider enables `require_parameters` and disables `allow_fallbacks`.
This prevents fallback during a failed provider attempt, but does not pin one
hosting provider across requests. Raw provider metadata and response model IDs
are saved when available. Episode manifests record the SDK provider, and judge
cache IDs include the OpenRouter transport. For stronger reproducibility, pin
hosting routes and dated model snapshots in a later protocol revision.

Provider usage follows the [official OpenRouter AI SDK provider documentation](https://github.com/OpenRouterTeam/ai-sdk-provider).
