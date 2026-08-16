-- 010-chat-clear.sql
-- Bersihkan chat (Panji): soft delete per user (hidden_by = CSV user ids
-- yang menyembunyikan pesan), hard delete forum oleh admin, retensi otomatis.
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS hidden_by TEXT;
ALTER TABLE chat_general_messages ADD COLUMN IF NOT EXISTS hidden_by TEXT;
