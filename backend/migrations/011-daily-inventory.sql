-- 011-daily-inventory.sql
-- Daily Report Inventory (Panji): upload file matrix report -> semua nilai
-- per metrik x tanggal + MTD tersimpan -> dashboard rangkuman terupdate.
CREATE TABLE IF NOT EXISTS report_daily_inventory_uploads (
  id BIGSERIAL PRIMARY KEY,
  file_name TEXT NOT NULL,
  file_path TEXT,
  file_hash TEXT NOT NULL UNIQUE,
  period TEXT,
  metric_count INTEGER DEFAULT 0,
  uploaded_by BIGINT,
  created_at TEXT DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_daily_inventory (
  id BIGSERIAL PRIMARY KEY,
  upload_id BIGINT NOT NULL REFERENCES report_daily_inventory_uploads(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  metric_date TEXT,
  is_mtd INTEGER DEFAULT 0,
  value DOUBLE PRECISION,
  UNIQUE (upload_id, metric, metric_date)
);
CREATE INDEX IF NOT EXISTS idx_rdi_upload ON report_daily_inventory (upload_id);
CREATE INDEX IF NOT EXISTS idx_rdi_metric_date ON report_daily_inventory (metric, metric_date);
