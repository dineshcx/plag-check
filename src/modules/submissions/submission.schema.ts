import { z } from "zod";

export const SubmitBodySchema = z.object({
  externalId: z.string().min(1).max(255),
  content: z.string().min(10).max(50_000),
  metadata: z.record(z.string(), z.unknown()).optional(),
  threshold: z.number().int().min(0).max(10_000).optional(),
});

export const SubmissionIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const SimilarQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  minScore: z.coerce.number().int().min(0).max(10_000).default(5_000),
});

export type SubmitBody = z.infer<typeof SubmitBodySchema>;
