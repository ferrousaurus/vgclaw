ALTER TABLE "user" ADD COLUMN "theme" text DEFAULT 'emerald' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_theme_check" CHECK ("theme" in ('emerald', 'red-blue'));