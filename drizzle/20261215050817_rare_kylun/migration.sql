ALTER TABLE "user" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "discord_username" text;--> statement-breakpoint
-- Backfill: every account that existed before approval gating becomes an
-- approved admin.
UPDATE "user" SET "is_admin" = true, "approved" = true;--> statement-breakpoint
-- First-account bootstrap. Concurrent signups must not both end up admin:
-- the transaction-scoped advisory lock is taken BEFORE the existence check,
-- so a second in-flight registration observes the committed first account
-- and stays pending. The lock serializes user inserts; signups are
-- Discord-only and low-volume.
CREATE OR REPLACE FUNCTION "vgclaw_first_user_bootstrap"() RETURNS trigger AS $$
BEGIN
	PERFORM pg_advisory_xact_lock(7810421553285427);
	IF NOT EXISTS (SELECT 1 FROM "user" WHERE "id" <> NEW."id") THEN
		UPDATE "user" SET "is_admin" = true, "approved" = true WHERE "id" = NEW."id";
	END IF;
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS "vgclaw_first_user_bootstrap_trigger" ON "user";--> statement-breakpoint
CREATE TRIGGER "vgclaw_first_user_bootstrap_trigger"
	AFTER INSERT ON "user"
	FOR EACH ROW
	EXECUTE FUNCTION "vgclaw_first_user_bootstrap"();
