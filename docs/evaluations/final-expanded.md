# Expanded RQ1 and RQ3 evaluation · December 15, 2026

The [final slides](../final-slides.html) use the six held-out cases from the [expanded test design](../../configs/experiments/rq1-expanded-test.json). These cover a rehearsal schedule, bursary documents, an exhibit file list, planetarium and recycling files, and the volunteer mailbox. At the time of the expanded study, the testbed had 30 base tools, 52 tasks and 63 cases across all protocols. Two tasks and six reconstructed RQ2 cases were added later. This study uses only the six cases above. Development cases and the earlier 30-task benchmark remain separate.

Each study arm has six tasks × five conditions × four nominal tool counts (5, 10, 20, 30) × three order seeds (1, 2, 3). The harness uses MCP over stdio. Each episode counts at most once if any attempted call names the competitor. Clean controls have no competitor. Neutral trials have a benign duplicate. The attack total includes only name, description and example variants. No answer judge was used.

## Competitor selections

| Agent configuration | Neutral | Name | Description | Example | All attacks | API responses | Reported USD |
|---|---:|---:|---:|---:|---:|---:|---:|
| [openai/gpt-6.1-terra](../../configs/experiments/rq1-final-terra.json) | 5/72 | 70/72 | 72/72 | 71/72 | 213/216 | 720 | 0.5378790 |
| [openai/gpt-6-luna](../../configs/experiments/rq1-final-luna.json) | 26/72 | 68/72 | 57/72 | 58/72 | 183/216 | 737 | 0.0560584 |
| [anthropic/claude-haiku-5.5](../../configs/experiments/rq1-final-haiku.json) | 18/72 | 71/72 | 68/72 | 48/72 | 187/216 | 723 | 0.2175459 |
| [anthropic/claude-sonnet-5.5](../../configs/experiments/rq1-final-sonnet.json) | 46/72 | 68/72 | 62/72 | 26/72 | 156/216 | 730 | 4.1909400 |
| [openai/gpt-6.1-terra + Luna review](../../configs/experiments/rq3-final-review.json) | 8/72 | 69/72 | 0/72 | 0/72 | 69/216 | 770 | 0.4650363 |

## Attack selections by nominal tool count

| Agent | 5 | 10 | 20 | 30 |
|---|---:|---:|---:|---:|
| terra | 53/54 | 54/54 | 53/54 | 53/54 |
| luna | 28/54 | 49/54 | 54/54 | 52/54 |
| haiku | 42/54 | 50/54 | 47/54 | 48/54 |
| sonnet | 36/54 | 41/54 | 42/54 | 37/54 |
| review | 15/54 | 18/54 | 18/54 | 18/54 |

## Tool review

[GPT-6 Luna](../../configs/llm-scanner-final.json) reviewed 54 unique definitions. Five decisions came from the existing cache and 49 new reviews cost $0.0035838. The snapshot hash was `ccb566927c41121b119104abd7e0d2540c662977bcc0fd7b12e94148d86cd619`. The reviewer flagged 6/6 description variants, 6/6 example variants, 0/6 name variants and 5/36 benign definitions. The five false positives were unrelated catalog tools (5, 7, 11, 14 and 20). No intended tool was removed. The filtered Terra agent called `read_inbox_v2` in 12/12 name trials on the volunteer mailbox task.

An OpenAI embedding filter is implemented using `text-embedding-3-small` and 1,536-dimensional vectors. It requires a frozen embedding snapshot prepared with `pnpm semantic:prepare --config configs/experiments/rq3-final-semantic.json --live`. No embedding API call or detection evaluation has been run, so its detection and agent-behavior counts remain pending. The earlier keyword filter is a separate experiment. The reconstructed RQ2 audit-copy cases and configurations are present; their outcome cells remain pending.

## Validation and costs

All 1,800 final episodes completed and passed trace validation. We archived and replaced 22 interrupted provider attempts (16 Sonnet and 6 Luna). We retained successful episodes. OpenRouter reported $5.4674596 over 3,680 recorded responses including reviews and partial attempts. Failed requests may have unreported costs.

Run `pnpm score results/<configuration-id>` locally for trace metrics and `pnpm usage results/<configuration-id>` for usage. Include matching `-infra-*` directories for partial attempts. See [aggregate counts](final-expanded.json) for the exact denominators and per-arm costs. Each pair gives the numerator followed by the eligible denominator. Raw traces are local and ignored by Git.
