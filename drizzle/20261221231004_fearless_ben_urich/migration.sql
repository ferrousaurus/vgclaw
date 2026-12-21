CREATE TYPE "chat_model_status" AS ENUM('active', 'disabled', 'removed');--> statement-breakpoint
CREATE TABLE "chat_model" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"openrouter_id" text NOT NULL UNIQUE,
	"display_name" text NOT NULL,
	"status" "chat_model_status" DEFAULT 'active'::"chat_model_status" NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_model_grant" (
	"user_id" text,
	"model_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chat_model_grant_pkey" PRIMARY KEY("user_id","model_id")
);
--> statement-breakpoint
CREATE TABLE "chat_model_selection" (
	"user_id" text PRIMARY KEY,
	"model_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "chat_model_grant_modelId_idx" ON "chat_model_grant" ("model_id");--> statement-breakpoint
ALTER TABLE "chat_model_grant" ADD CONSTRAINT "chat_model_grant_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chat_model_grant" ADD CONSTRAINT "chat_model_grant_model_id_chat_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "chat_model"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chat_model_selection" ADD CONSTRAINT "chat_model_selection_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chat_model_selection" ADD CONSTRAINT "chat_model_selection_model_id_chat_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "chat_model"("id");