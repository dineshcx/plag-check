import { pgTable, uuid, text, integer, timestamp, index, customType, boolean, jsonb } from "drizzle-orm/pg-core";

// pgvector custom column type
const vector = (name: string, config: { dimensions: number }) =>
  customType<{ data: number[]; driverData: string }>({
    dataType() {
      return `vector(${config.dimensions})`;
    },
    toDriver(value: number[]): string {
      return `[${value.join(",")}]`;
    },
    fromDriver(value: string): number[] {
      return value
        .replace("[", "")
        .replace("]", "")
        .split(",")
        .map(Number);
    },
  })(name);

export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").notNull().unique(),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }).notNull(),
    minhashSig: text("minhash_sig").notNull(), // JSON array of uint32 values
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("content_hash_idx").on(t.contentHash),
    index("external_id_idx").on(t.externalId),
  ]
);

export const checkResults = pgTable("check_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id")
    .notNull()
    .references(() => submissions.id),
  result: text("result", { enum: ["pass", "review", "fail"] }).notNull(),
  score: integer("score"), // null = first submission
  minhashScore: integer("minhash_score"),
  embeddingScore: integer("embedding_score"),
  topMatchId: uuid("top_match_id").references(() => submissions.id),
  topMatchExternalId: text("top_match_external_id"),
  checkedAgainst: integer("checked_against").notNull().default(0),
  isFirst: boolean("is_first").notNull().default(false),
  checkedAt: timestamp("checked_at").notNull().defaultNow(),
});

export type Submission = typeof submissions.$inferSelect;
export type NewSubmission = typeof submissions.$inferInsert;
export type CheckResult = typeof checkResults.$inferSelect;
export type NewCheckResult = typeof checkResults.$inferInsert;
