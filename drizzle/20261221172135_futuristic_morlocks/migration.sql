CREATE TABLE "user_chat_caps" (
	"user_id" text PRIMARY KEY,
	"rate_per_minute" integer DEFAULT 10 NOT NULL,
	"daily_spend_cap_cents" integer DEFAULT 500 NOT NULL,
	"max_concurrent_streams" integer DEFAULT 2 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_chat_caps" ADD CONSTRAINT "user_chat_caps_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;