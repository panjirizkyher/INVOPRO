-- 005-ticket-source-provenance.sql
-- TEMPLATE ENGINE (PRD §I): SOURCE_KEY dedup on tickets + import_jobs metadata.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS source_template_id BIGINT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS source_row INTEGER;
CREATE INDEX IF NOT EXISTS idx_tickets_source ON tickets(source_template_id, source_row);
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS template_id BIGINT;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS valid_rows INTEGER DEFAULT 0;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS invalid_rows INTEGER DEFAULT 0;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS processed_rows INTEGER DEFAULT 0;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS skipped_rows INTEGER DEFAULT 0;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS error_rows INTEGER DEFAULT 0;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS storage_policy TEXT;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS file_hash TEXT;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS dedup_strategy TEXT;
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS completed_at TEXT;
