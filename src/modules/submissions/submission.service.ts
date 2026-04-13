import { similarityEngine } from "../../similarity";
import {
  insertSubmissionWithResult,
  getSubmissionById,
  getSimilarSubmissions,
} from "./submission.repository";
import type { SubmitBody } from "./submission.schema";
import { env } from "../../config/env";

export async function submitText(body: SubmitBody) {
  const threshold = body.threshold ?? env.SCORE_THRESHOLD;
  const start = Date.now();

  // 1. Prepare: hash + embed + minhash (embedding is async)
  const prepared = await similarityEngine.prepare(body.content);

  // 2. Check against corpus
  const result = await similarityEngine.check(prepared, threshold);

  // 3. Persist submission + result atomically
  const { submissionId } = await insertSubmissionWithResult(
    {
      externalId: body.externalId,
      content: body.content,
      contentHash: prepared.contentHash,
      embedding: prepared.embedding,
      minhashSig: JSON.stringify(prepared.minhashSig),
      metadata: body.metadata,
    },
    {
      submissionId: "", // filled in by repository transaction
      result: result.verdict,
      score: result.score,
      minhashScore: result.minhashScore,
      embeddingScore: result.embeddingScore,
      topMatchId: result.topMatchId,
      topMatchExternalId: result.topMatchExternalId,
      checkedAgainst: result.checkedAgainst,
      isFirst: result.isFirst,
    }
  );

  // 4. Register into LSH index (after successful persist)
  similarityEngine.register(submissionId, prepared.minhashSig);

  return {
    submissionId,
    externalId: body.externalId,
    metadata: body.metadata ?? null,
    result: result.verdict,
    score: result.score,
    minhashScore: result.minhashScore,
    embeddingScore: result.embeddingScore,
    topMatch:
      result.topMatchId
        ? {
            submissionId: result.topMatchId,
            externalId: result.topMatchExternalId,
            metadata: result.topMatchMetadata ?? null,
            score: result.score,
          }
        : null,
    isFirst: result.isFirst,
    checkedAgainst: result.checkedAgainst,
    threshold,
    processingMs: Date.now() - start,
  };
}

export async function getSubmission(id: string) {
  const row = await getSubmissionById(id);
  if (!row) return null;

  const { submissions: sub, check_results: cr } = row;
  return {
    submissionId: sub.id,
    externalId: sub.externalId,
    metadata: sub.metadata ?? null,
    content: sub.content,
    createdAt: sub.createdAt,
    checkResult: cr
      ? {
          result: cr.result,
          score: cr.score,
          minhashScore: cr.minhashScore,
          embeddingScore: cr.embeddingScore,
          topMatchId: cr.topMatchId,
          topMatchExternalId: cr.topMatchExternalId,
          checkedAgainst: cr.checkedAgainst,
          isFirst: cr.isFirst,
          checkedAt: cr.checkedAt,
        }
      : null,
  };
}

export async function findSimilar(
  id: string,
  limit: number,
  minScore: number
) {
  return getSimilarSubmissions(id, limit, minScore);
}
