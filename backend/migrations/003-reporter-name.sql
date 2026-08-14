-- 003-reporter-name.sql
-- Free-text reporter name on tickets (Panji: pelapor diisi manual, tidak harus user terdaftar).
-- Idempotent: ADD COLUMN IF NOT EXISTS is a no-op when the column already exists.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS reporter_name TEXT;
