import { eq, sql } from "drizzle-orm";
import { db } from "../../db/client";
import { submissions, checkResults } from "../../db/schema";
import type { NewSubmission, NewCheckResult } from "../../db/schema";

export async function insertSubmissionWithResult(
  sub: NewSubmission,
  result: NewCheckResult
) {
  return await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(submissions)
      .values(sub)
      .returning({ id: submissions.id });

    const [insertedResult] = await tx
      .insert(checkResults)
      .values({ ...result, submissionId: inserted!.id })
      .returning();

    return { submissionId: inserted!.id, result: insertedResult! };
  });
}

export async function getSubmissionById(id: string) {
  const rows = await db
    .select()
    .from(submissions)
    .leftJoin(checkResults, eq(checkResults.submissionId, submissions.id))
    .where(eq(submissions.id, id))
    .limit(1);

  return rows[0] ?? null;
}

export async function getSimilarSubmissions(
  submissionId: string,
  limit: number,
  minScore: number
) {
  const sub = await db
    .select({ embedding: submissions.embedding })
    .from(submissions)
    .where(eq(submissions.id, submissionId))
    .limit(1);

  if (!sub[0]) return [];

  const vectorStr = `[${sub[0].embedding.join(",")}]`;

  const rows = await db.execute<{
    id: string;
    external_id: string;
    metadata: Record<string, unknown> | null;
    content: string;
    created_at: string;
    score: number;
  }>(
    sql`
      SELECT s.id, s.external_id, s.metadata, s.content, s.created_at,
             ROUND((1 - (s.embedding <=> ${vectorStr}::vector)) * 10000) AS score
      FROM submissions s
      WHERE s.id != ${submissionId}
        AND ROUND((1 - (s.embedding <=> ${vectorStr}::vector)) * 10000) >= ${minScore}
      ORDER BY s.embedding <=> ${vectorStr}::vector
      LIMIT ${limit}
    `
  );

  return rows.rows;
}

export async function getTotalCount(): Promise<number> {
  const result = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(submissions);
  return parseInt(result[0]!.count, 10);
}
