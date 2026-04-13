import { Elysia, t, NotFoundError } from "elysia";
import { submitText, getSubmission, findSimilar } from "./submission.service";

export const submissionRoutes = new Elysia({ prefix: "/submissions" })
  .post(
    "/",
    async ({ body, set }) => {
      try {
        return await submitText(body);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unknown error";
        if (message.includes("unique")) {
          set.status = 409;
          return { message: "externalId already exists" };
        }
        throw err;
      }
    },
    {
      body: t.Object({
        externalId: t.String({ minLength: 1, maxLength: 255 }),
        content: t.String({ minLength: 10, maxLength: 50_000 }),
        metadata: t.Optional(t.Record(t.String(), t.Unknown())),
        threshold: t.Optional(t.Integer({ minimum: 0, maximum: 10_000 })),
      }),
      detail: { summary: "Submit text for plagiarism check" },
    }
  )
  .get(
    "/:id",
    async ({ params }) => {
      const result = await getSubmission(params.id);
      if (!result) throw new NotFoundError("Submission not found");
      return result;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "Get submission by ID" },
    }
  )
  .get(
    "/:id/similar",
    async ({ params, query }) => {
      const exists = await getSubmission(params.id);
      if (!exists) throw new NotFoundError("Submission not found");

      const limit = query.limit ?? 10;
      const minScore = query.minScore ?? 5_000;
      const results = await findSimilar(params.id, limit, minScore);
      return { submissionId: params.id, similar: results };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      query: t.Object({
        limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
        minScore: t.Optional(t.Integer({ minimum: 0, maximum: 10_000 })),
      }),
      detail: { summary: "Get similar submissions" },
    }
  );
