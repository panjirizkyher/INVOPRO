-- 009-chat-general.sql
-- General chat / forum bersama (Panji): semua user dgn chat:access
-- bisa kirim pesan ke satu forum.
CREATE TABLE IF NOT EXISTS chat_general_messages (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_general_created ON chat_general_messages (created_at);
