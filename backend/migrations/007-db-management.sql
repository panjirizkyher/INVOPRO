-- 007-db-management.sql
-- Database Management (Panji): mapping file upload -> import_jobs supaya
-- file lama bisa dibersihkan (hapus dari disk + rows terkait).
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS stored_file TEXT;
