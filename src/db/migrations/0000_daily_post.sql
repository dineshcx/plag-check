CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "check_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"result" text NOT NULL,
	"score" integer,
	"minhash_score" integer,
	"embedding_score" integer,
	"top_match_id" uuid,
	"top_match_external_id" text,
	"checked_against" integer DEFAULT 0 NOT NULL,
	"is_first" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"content" text NOT NULL,
	"content_hash" text NOT NULL,
	"embedding" vector(1536) NOT NULL,
	"minhash_sig" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "submissions_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_results" ADD CONSTRAINT "check_results_top_match_id_submissions_id_fk" FOREIGN KEY ("top_match_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "content_hash_idx" ON "submissions" USING btree ("content_hash");--> statement-breakpoint
CREATE INDEX "external_id_idx" ON "submissions" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "embedding_hnsw_idx" ON "submissions" USING hnsw ("embedding" vector_cosine_ops);