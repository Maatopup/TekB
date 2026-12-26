CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS email_verification_tokens_hash_uq
  ON email_verification_tokens (token_hash);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS email_verification_tokens_user_idx
  ON email_verification_tokens (user_id, created_at);--> statement-breakpoint

DELETE FROM whatsapp_messages -- Collapse any duplicate deliveries before adding the unique guard.
 WHERE message_id IS NOT NULL
   AND rowid NOT IN (
     SELECT MIN(rowid) FROM whatsapp_messages
      WHERE message_id IS NOT NULL
      GROUP BY tenant_id, message_id
   );--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_message_uq
  ON whatsapp_messages (tenant_id, message_id)
  WHERE message_id IS NOT NULL;


CREATE INDEX IF NOT EXISTS notifications_channel_status_created_idx
  ON notifications (channel, status, created_at);
