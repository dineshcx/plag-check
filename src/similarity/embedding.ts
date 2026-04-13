import OpenAI from "openai";
import { env } from "../config/env";

const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });

const MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;

export async function embedText(text: string): Promise<number[]> {
  const response = await client.embeddings.create({
    model: MODEL,
    input: text,
    dimensions: EMBEDDING_DIMENSIONS,
  });
  return response.data[0]!.embedding;
}

// Cosine similarity between two normalized vectors (OpenAI embeddings are normalized)
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
  }
  // Clamp to [0, 1] — embeddings are already L2-normalized so result is in [-1, 1]
  // For text, realistic range is [0, 1]
  return Math.max(0, Math.min(1, dot));
}
