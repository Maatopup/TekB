ALTER TABLE notifications ADD COLUMN dedupe_key text;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uq
  ON notifications (tenant_id, user_id, channel, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
