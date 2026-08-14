-- 004-template-file-hash.sql
-- G6: content-hash idempotency for template processing + template metadata cols.
-- Idempotent: ADD COLUMN IF NOT EXISTS is a no-op when the column already exists.
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS source_file TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS source_row INTEGER;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS file_hash TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS template_id BIGINT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS template_version INTEGER;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS import_batch_id BIGINT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS employee_ref TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS bin_code TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS metadata_json TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prod_tx_identity ON productivity_transactions(source_type, source_id, file_hash, is_void);
