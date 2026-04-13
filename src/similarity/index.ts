import { createHash } from "crypto";
import { db } from "../db/client";
import { submissions } from "../db/schema";
import { LshIndex, buildSignature, jaccardEstimate } from "./minhash";
import { embedText, cosineSimilarity } from "./embedding";
import { computeHybridScore, getVerdict } from "./scorer";
import { env } from "../config/env";
import { sql } from "drizzle-orm";

export interface SimilarityResult {
  score: number | null;
  minhashScore: number | null;
  embeddingScore: number | null;
  verdict: "pass" | "review" | "fail";
  topMatchId: string | null;
  topMatchExternalId: string | null;
  topMatchMetadata: Record<string, unknown> | null;
  isFirst: boolean;
  checkedAgainst: number;
}

export interface PreparedSubmission {
  contentHash: string;
  embedding: number[];
  minhashSig: number[];
}

export class SimilarityEngine {
  private lshIndex = new LshIndex();
  private initialized = false;

  async init(): Promise<void> {
    // Load all existing minhash signatures into the LSH index
    const existing = await db
      .select({ id: submissions.id, minhashSig: submissions.minhashSig })
      .from(submissions);

    for (const row of existing) {
      const sig: number[] = JSON.parse(row.minhashSig);
      this.lshIndex.add(row.id, sig);
    }

    this.initialized = true;
    console.log(`LSH index warmed with ${this.lshIndex.size} submissions`);
  }

  async prepare(content: string): Promise<PreparedSubmission> {
    const contentHash = createHash("sha256").update(content).digest("hex");
    const [embedding, minhashSig] = await Promise.all([
      embedText(content),
      Promise.resolve(buildSignature(content)),
    ]);
    return { contentHash, embedding, minhashSig };
  }

  async check(
    prepared: PreparedSubmission,
    threshold = env.SCORE_THRESHOLD
  ): Promise<SimilarityResult> {
    if (!this.initialized) throw new Error("SimilarityEngine not initialized");

    const total = this.lshIndex.size;

    // First submission — nothing to compare against
    if (total === 0) {
      return {
        score: null,
        minhashScore: null,
        embeddingScore: null,
        verdict: "pass",
        topMatchId: null,
        topMatchExternalId: null,
        topMatchMetadata: null,
        isFirst: true,
        checkedAgainst: 0,
      };
    }

    // Exact match shortcut via SHA-256
    const exactMatch = await db
      .select({ id: submissions.id, externalId: submissions.externalId, metadata: submissions.metadata })
      .from(submissions)
      .where(sql`${submissions.contentHash} = ${prepared.contentHash}`)
      .limit(1);

    if (exactMatch.length > 0) {
      return {
        score: 10_000,
        minhashScore: 10_000,
        embeddingScore: 10_000,
        verdict: "fail",
        topMatchId: exactMatch[0]!.id,
        topMatchExternalId: exactMatch[0]!.externalId,
        topMatchMetadata: exactMatch[0]!.metadata ?? null,
        isFirst: false,
        checkedAgainst: total,
      };
    }

    // ANN search via pgvector (top 10 candidates by cosine distance)
    const vectorStr = `[${prepared.embedding.join(",")}]`;
    const vectorCandidates = await db.execute<{
      id: string;
      external_id: string;
      minhash_sig: string;
      embedding: string;
      metadata: Record<string, unknown> | null;
      cosine_sim: number;
    }>(
      sql`
        SELECT id, external_id, minhash_sig, embedding, metadata,
               1 - (embedding <=> ${vectorStr}::vector) AS cosine_sim
        FROM submissions
        ORDER BY embedding <=> ${vectorStr}::vector
        LIMIT 10
      `
    );

    // Also get LSH candidates for MinHash re-scoring
    const lshCandidateIds = this.lshIndex.getCandidates(prepared.minhashSig);

    let bestScore = 0;
    let bestMinhash = 0;
    let bestEmbedding = 0;
    let bestMatchId: string | null = null;
    let bestMatchExternalId: string | null = null;
    let bestMatchMetadata: Record<string, unknown> | null = null;

    // Score all vector candidates
    for (const row of vectorCandidates.rows) {
      const cosineSim = Math.max(0, Math.min(1, row.cosine_sim));
      const embeddingScore = Math.round(cosineSim * 10_000);

      // Get minhash jaccard (from LSH index in memory)
      const storedSig = this.lshIndex.getSignature(row.id);
      const minhashJaccard = storedSig
        ? jaccardEstimate(prepared.minhashSig, storedSig)
        : 0;
      const minhashScore = Math.round(minhashJaccard * 10_000);

      const hybrid = computeHybridScore(minhashJaccard, cosineSim);

      if (hybrid > bestScore) {
        bestScore = hybrid;
        bestMinhash = minhashScore;
        bestEmbedding = embeddingScore;
        bestMatchId = row.id;
        bestMatchExternalId = row.external_id;
        bestMatchMetadata = row.metadata ?? null;
      }
    }

    // Also check any LSH candidates not already in vector results
    const vectorIds = new Set(vectorCandidates.rows.map((r) => r.id));
    const extraCandidateIds = [...lshCandidateIds].filter(
      (id) => !vectorIds.has(id)
    );

    if (extraCandidateIds.length > 0) {
      const extraRows = await db
        .select({
          id: submissions.id,
          externalId: submissions.externalId,
          metadata: submissions.metadata,
          embedding: submissions.embedding,
          minhashSig: submissions.minhashSig,
        })
        .from(submissions)
        .where(sql`id = ANY(${extraCandidateIds})`);

      for (const row of extraRows) {
        const storedSig: number[] = JSON.parse(row.minhashSig);
        const minhashJaccard = jaccardEstimate(prepared.minhashSig, storedSig);
        const cosineSim = cosineSimilarity(prepared.embedding, row.embedding);
        const hybrid = computeHybridScore(minhashJaccard, cosineSim);

        if (hybrid > bestScore) {
          bestScore = hybrid;
          bestMinhash = Math.round(minhashJaccard * 10_000);
          bestEmbedding = Math.round(cosineSim * 10_000);
          bestMatchId = row.id;
          bestMatchExternalId = row.externalId;
          bestMatchMetadata = row.metadata ?? null;
        }
      }
    }

    return {
      score: bestScore,
      minhashScore: bestMinhash,
      embeddingScore: bestEmbedding,
      verdict: getVerdict(bestScore, threshold),
      topMatchId: bestMatchId,
      topMatchExternalId: bestMatchExternalId,
      topMatchMetadata: bestMatchMetadata,
      isFirst: false,
      checkedAgainst: total,
    };
  }

  register(submissionId: string, minhashSig: number[]): void {
    this.lshIndex.add(submissionId, minhashSig);
  }
}

// Singleton
export const similarityEngine = new SimilarityEngine();
