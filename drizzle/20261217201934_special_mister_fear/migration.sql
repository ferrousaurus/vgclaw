UPDATE "user" SET "theme" = 'emerald';--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT "user_theme_check", ADD CONSTRAINT "user_theme_check" CHECK ("theme" in ('emerald', 'red-blue'));