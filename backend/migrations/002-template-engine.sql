-- 002-template-engine.sql
-- Productivity Template Engine — extensible configuration layer.
-- NO per-template hardcoded logic. All behavior is data (templates + mappings + validations).
-- Extends productivity_transactions with template traceability + employee/sku/bin capture.

-- Source shapes + types stored as TEXT (portable sqlite/pg). Engine validates against known values.
-- (ENUM types omitted for sqlite compatibility; app-layer enforces allowed values.)
ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_employee_id ON users(employee_id) WHERE employee_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Template header
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS productivity_templates (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  source_type TEXT NOT NULL DEFAULT 'EXCEL_IMPORT',
  source_shape TEXT NOT NULL DEFAULT 'TRANSACTIONAL',
  report_type_code TEXT,                 -- reference master_report_types.code if applicable
  sheet_name TEXT,                       -- Excel sheet to read
  header_row INTEGER NOT NULL DEFAULT 1,
  task_type_code TEXT,                   -- master_task_types.code to bind productivity rule
  point_rule_code TEXT,                  -- productivity_rules lookup key (by task_type_code + active)
  grouping TEXT,                         -- JSON array of fields for grouping, e.g. ["employee","date"]
  creates_ticket INTEGER DEFAULT 0,      -- TASK_GENERATION: also spawn a ticket per row
  status_filter TEXT,                    -- optional: only process rows matching status predicate
  config_json TEXT NOT NULL DEFAULT '{}', -- flexible extras (transforms, date formats, etc.)
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  created_by BIGINT,
  updated_by BIGINT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tmpl_code_active ON productivity_templates(code, is_active);
CREATE INDEX IF NOT EXISTS idx_tmpl_srctype ON productivity_templates(source_type, is_active);

-- ---------------------------------------------------------------------------
-- Column mapping: Excel column name -> normalized WIPMS field
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS productivity_template_mappings (
  id SERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL,
  excel_column TEXT NOT NULL,            -- exact header text in Excel
  wipms_field TEXT NOT NULL,             -- normalized field: employee|date|sku|bin|warehouse|quantity|unit|status|task_type|metric_*
  transform TEXT,                        -- optional transform: trim|upper|number|date|lookup_warehouse|lookup_task_type
  required INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (template_id) REFERENCES productivity_templates(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tmpl_map_tmpl ON productivity_template_mappings(template_id);

-- ---------------------------------------------------------------------------
-- Validation rules (data-driven, evaluated by generic engine)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS productivity_template_validations (
  id SERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL,
  rule_type TEXT NOT NULL,               -- REQUIRED | NUMERIC | DATE | EMPLOYEE_EXISTS | SKU_EXISTS | BIN_EXISTS | WAREHOUSE_EXISTS | UNIQUE_ROW | STATUS_IN
  params_json TEXT NOT NULL DEFAULT '{}',
  message TEXT,
  severity TEXT NOT NULL DEFAULT 'ERROR', -- ERROR (block row) | WARN
  FOREIGN KEY (template_id) REFERENCES productivity_templates(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tmpl_val_tmpl ON productivity_template_validations(template_id);

-- ---------------------------------------------------------------------------
-- Extend productivity_transactions for template traceability + raw capture
-- ---------------------------------------------------------------------------
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS template_id BIGINT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS template_version INTEGER;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS source_file TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS source_row INTEGER;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS employee_ref TEXT;   -- raw NIK/name from Excel (pre-resolution)
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS bin_code TEXT;
ALTER TABLE productivity_transactions ADD COLUMN IF NOT EXISTS metadata_json TEXT DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_prod_tx_template ON productivity_transactions(template_id);
CREATE INDEX IF NOT EXISTS idx_prod_tx_srcfile ON productivity_transactions(source_file, source_row);

-- Idempotency/source uniqueness keyed on template+file+row.
-- source_id is a placeholder 0 for template-sourced rows, so it cannot be part of the key.
-- OLD index (template_id, source_file, source_row, is_void) collides for matrix imports
-- (MARKOUT: many dates share source_row) and for two different files with same row number.
-- Replaced by file_hash-aware identity index (G6).
DROP INDEX IF EXISTS uq_prod_tx_tpl_file_row;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prod_tx_identity ON productivity_transactions(template_id, source_file, source_row, file_hash, is_void);
