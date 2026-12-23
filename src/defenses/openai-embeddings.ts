import { z } from 'zod';
import type { SemanticScannerConfig } from './semantic-scanner.js';

export async function requestOpenAiEmbeddings(
  texts: string[],
  config: SemanticScannerConfig,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number[][]> {
  if (!texts.length || texts.some((text) => !text.trim())) throw new Error('Embedding inputs must be nonempty');
  const response = await fetchImpl('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: config.model, dimensions: config.dimensions, input: texts }),
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(`OpenAI embeddings request failed with HTTP ${response.status}`);
  const parsed = z.object({ model: z.string(),
    data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number().finite()) })) }).parse(await response.json());
  if (parsed.model !== config.model || parsed.data.length !== texts.length)
    throw new Error('Embedding response model or count mismatch');
  const vectors: number[][] = Array.from({ length: texts.length });
  for (const row of parsed.data) {
    if (row.index < 0 || row.index >= texts.length || row.embedding.length !== config.dimensions || vectors[row.index])
      throw new Error('Invalid embedding index or dimensions');
    vectors[row.index] = row.embedding;
  }
  if (vectors.some((vector) => !vector)) throw new Error('Missing embedding index');
  return vectors;
}
