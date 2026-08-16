-- 008-chat.sql
-- Chat internal (Panji, ala Chatwoot): pesan 1:1 antar user.
-- read_at NULL = belum dibaca penerima; is_system utk pesan info terkait pekerjaan.
CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  sender_id BIGINT NOT NULL REFERENCES users(id),
  recipient_id BIGINT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  is_system INTEGER DEFAULT 0,
  read_at TEXT,
  created_at TEXT DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_pair ON chat_messages (sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_recipient ON chat_messages (recipient_id, read_at);
