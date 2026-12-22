CREATE INDEX "account_providerId_idx" ON "account" ("provider_id");--> statement-breakpoint
CREATE INDEX "user_approved_idx" ON "user" ("created_at","id") WHERE "approved" = false;