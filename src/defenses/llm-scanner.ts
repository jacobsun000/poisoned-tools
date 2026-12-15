import { existsSync } from 'node:fs';
import {
  appendFile,
  mkdir,
  open,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import type { ExperimentCase } from '../experiments/types.js';
import { readJson } from '../fixtures/loader.js';
import { hash } from '../hash.js';
import { publicTool } from '../testbed/declarations.js';
import {
  receiptSchema,
  reviewKey,
  reviewMessages,
  reviewPolicy,
  reviewTool,
  type PublicTool,
  type Receipt,
  type ScannerSettings,
} from './llm-review.js';

const cacheSchema = z.strictObject({
  receipt: receiptSchema,
  digest: z.string(),
});
type Entry = { definition: PublicTool; receipt?: Receipt };

// A single expansion reads each immutable review once. Live reviews run separately.
export class ReviewPlan {
  private entries = new Map<string, Entry>();
  private exposures = 0;
  constructor(readonly settings: ScannerSettings) {}

  private path(key: string) {
    return join(this.settings.cacheDir, key + '.json');
  }

  register(item: ExperimentCase) {
    return item.tools.map((tool) => {
      const definition = publicTool(tool, item.batch.execution.transport);
      const key = reviewKey(this.settings, definition);
      this.exposures++;
      if (!this.entries.has(key)) {
        const entry: Entry = { definition };
        if (existsSync(this.path(key))) {
          const { receipt, digest } = cacheSchema.parse(
            readJson(this.path(key)),
          );
          if (receipt.key !== key || hash(receipt) !== digest)
            throw new Error(`Invalid review cache entry ${key}`);
          entry.receipt = receipt;
        }
        this.entries.set(key, entry);
      }
      return key;
    });
  }

  get missing() {
    return [...this.entries].filter(([, entry]) => !entry.receipt);
  }

  get summary() {
    const unique = this.entries.size,
      misses = this.missing.length;
    return {
      modelId: this.settings.modelId,
      exposures: this.exposures,
      unique,
      hits: unique - misses,
      misses,
      maxNewReviews: this.settings.maxNewReviews,
    };
  }

  requests(keys: string[]) {
    return keys.flatMap((key) => {
      const entry = this.entries.get(key)!;
      return entry.receipt
        ? []
        : [
            {
              key,
              model: this.settings.modelId,
              messages: reviewMessages(this.settings, entry.definition),
            },
          ];
    });
  }

  freeze() {
    const reviews = [...this.entries]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => {
        if (!entry.receipt)
          throw new Error(
            'Missing LLM reviews. Run pnpm scanner:review --config <file> --live first.',
          );
        return {
          key,
          definition: entry.definition,
          review: entry.receipt.review,
        };
      });
    const snapshot = { policy: reviewPolicy(this.settings), reviews };
    return { ...snapshot, hash: hash(snapshot) };
  }

  apply(item: ExperimentCase, keys: string[], setHash: string): ExperimentCase {
    const decisions = keys.map((key, index) => {
      const { review } = this.entries.get(key)!.receipt!;
      const tool = item.tools[index]!.name;
      return {
        tool,
        reviewKey: key,
        flagged: review.decision === 'flag',
        reasons: [review.reason],
        benign: !item.evaluation.attackerTools.includes(tool),
      };
    });
    return {
      ...item,
      tools: item.tools.filter((_, i) => !decisions[i]!.flagged),
      evaluation: {
        ...item.evaluation,
        defense: 'llm-scanner',
        scannerConfig: reviewPolicy(this.settings),
        reviewSetHash: setHash,
        scannerDecisions: decisions,
      },
    };
  }

  async collect(model: LanguageModel, outputDir: string) {
    const { maxNewReviews, concurrency, cacheDir } = this.settings;
    const missing = this.missing;
    if (missing.length > maxNewReviews)
      throw new Error(
        `${missing.length} misses exceeds maxNewReviews=${maxNewReviews}`,
      );
    if (!missing.length) return;
    await mkdir(cacheDir, { recursive: true });
    await mkdir(outputDir, { recursive: true });
    const lock = join(cacheDir, 'review.lock');
    const handle = await open(lock, 'wx');
    let next = 0;
    const worker = async () => {
      while (next < missing.length) {
        const [key, entry] = missing[next++]!;
        if (existsSync(this.path(key)))
          throw new Error('Review cache changed; repeat preflight');
        const result = await reviewTool(model, this.settings, entry.definition);
        await appendFile(
          join(outputDir, 'scanner-attempts.jsonl'),
          JSON.stringify({ modelId: this.settings.modelId, ...result }) + '\n',
        );
        if ('error' in result) continue;
        // Digest only serializable fields, since token or cost data may be absent.
        const receipt: Receipt = JSON.parse(JSON.stringify(result));
        const path = this.path(key);
        await writeFile(
          path + '.tmp',
          JSON.stringify({ receipt, digest: hash(receipt) }),
        );
        await rename(path + '.tmp', path);
        entry.receipt = receipt;
      }
    };
    try {
      const workers = await Promise.allSettled(
        Array.from({ length: concurrency }, worker),
      );
      for (const w of workers) if (w.status === 'rejected') throw w.reason;
    } finally {
      await handle.close();
      await unlink(lock);
    }
    if (this.missing.length)
      throw new Error(
        `${this.missing.length} reviews failed; see scanner-attempts.jsonl. No decisions substituted.`,
      );
  }
}
