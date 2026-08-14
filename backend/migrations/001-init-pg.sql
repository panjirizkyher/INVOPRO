-- 005G — WIPMS PostgreSQL schema (production / 1000-user deployment)
-- Translation of src/db.js (SQLite) to PostgreSQL dialect.
-- Conventions:
--   INTEGER PRIMARY KEY AUTOINCREMENT -> BIGSERIAL PRIMARY KEY
--   REAL                              -> DOUBLE PRECISION
--   datetime('now') default           -> NOW()
--   TEXT dates                        -> TEXT (app stores ISO-8601 strings; queries compare as text)
--   is_active / deleted_at            -> included inline (replaces SQLite ALTER evolution)
-- Run with: psql "$DATABASE_URL" -f migrations/001-init-pg.sql
--
-- NOTE: table order matters for PostgreSQL — referenced tables (master data,
-- users, tickets) are created BEFORE tables that FK to them. SQLite tolerates
-- forward FK references; PostgreSQL does NOT.

-- ============ ROLES & PERMISSIONS (RBAC) ============
CREATE TABLE IF NOT EXISTS roles (
  id BIGSERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  description TEXT
);
CREATE TABLE IF NOT EXISTS permissions (
  id BIGSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id BIGINT NOT NULL,
  permission_id BIGINT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- ============ MASTER DATA (must exist before users/tickets FK) ============
CREATE TABLE IF NOT EXISTS warehouses (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, code TEXT, location TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS areas (
  id BIGSERIAL PRIMARY KEY, warehouse_id BIGINT, name TEXT NOT NULL, code TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);
CREATE TABLE IF NOT EXISTS zones (
  id BIGSERIAL PRIMARY KEY, area_id BIGINT, name TEXT, code TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT,
  FOREIGN KEY (area_id) REFERENCES areas(id)
);
CREATE TABLE IF NOT EXISTS racks (
  id BIGSERIAL PRIMARY KEY, zone_id BIGINT, name TEXT, code TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT,
  FOREIGN KEY (zone_id) REFERENCES zones(id)
);
CREATE TABLE IF NOT EXISTS bins (
  id BIGSERIAL PRIMARY KEY, rack_id BIGINT, bin_code TEXT, description TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT,
  FOREIGN KEY (rack_id) REFERENCES racks(id)
);
CREATE TABLE IF NOT EXISTS items (
  id BIGSERIAL PRIMARY KEY, sku TEXT UNIQUE, name TEXT, uom TEXT, description TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS master_departments (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS master_task_types (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, default_weight DOUBLE PRECISION DEFAULT 1, category TEXT,
  code TEXT, default_unit TEXT, requires_quantity INTEGER DEFAULT 0, allows_custom_name INTEGER DEFAULT 0,
  display_order INTEGER, is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS master_priorities (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, level INTEGER DEFAULT 1, color TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS master_report_types (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, category TEXT,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS master_status (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, order_seq INTEGER,
  is_active INTEGER DEFAULT 1, deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS sla_config (
  id BIGSERIAL PRIMARY KEY, task_type_id BIGINT UNIQUE, minutes INTEGER,
  is_active INTEGER DEFAULT 1, deleted_at TEXT,
  FOREIGN KEY (task_type_id) REFERENCES master_task_types(id)
);

-- ============ USERS ============
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_id BIGINT NOT NULL,
  department_id BIGINT,
  warehouse_id BIGINT,
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (department_id) REFERENCES master_departments(id),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);

-- ============ TICKETS ============
CREATE TABLE IF NOT EXISTS tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket_no TEXT UNIQUE NOT NULL,
  reporter_id BIGINT,
  reporter_name TEXT,
  department_id BIGINT,
  warehouse_id BIGINT,
  area_id BIGINT,
  task_type_id BIGINT,
  priority_id BIGINT,
  status_id BIGINT,
  pic_id BIGINT,
  description TEXT,
  custom_task TEXT,
  sla_minutes INTEGER,
  start_time TEXT,
  finish_time TEXT,
  processing_seconds INTEGER,
  created_at TEXT DEFAULT NOW(),
  updated_at TEXT DEFAULT NOW(),
  quantity DOUBLE PRECISION,
  unit TEXT,
  is_overdue INTEGER DEFAULT 0,
  source_template_id BIGINT,
  source_row INTEGER,
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  FOREIGN KEY (department_id) REFERENCES master_departments(id),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id),
  FOREIGN KEY (area_id) REFERENCES areas(id),
  FOREIGN KEY (task_type_id) REFERENCES master_task_types(id),
  FOREIGN KEY (priority_id) REFERENCES master_priorities(id),
  FOREIGN KEY (status_id) REFERENCES master_status(id),
  FOREIGN KEY (pic_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS ticket_images (
  id BIGSERIAL PRIMARY KEY, ticket_id BIGINT, user_id BIGINT, file_path TEXT, file_type TEXT, created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS ticket_comments (
  id BIGSERIAL PRIMARY KEY, ticket_id BIGINT, user_id BIGINT, text TEXT, image_path TEXT, mention_ids TEXT, created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS ticket_history (
  id BIGSERIAL PRIMARY KEY, ticket_id BIGINT, user_id BIGINT, action TEXT, from_val TEXT, to_val TEXT, created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

-- ============ DAILY REPORTS ============
CREATE TABLE IF NOT EXISTS daily_reports (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT, report_type_id BIGINT, date TEXT,
  qty DOUBLE PRECISION, unit TEXT, location TEXT, start_time TEXT, finish_time TEXT, duration_seconds INTEGER,
  note TEXT, image_path TEXT, created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (report_type_id) REFERENCES master_report_types(id)
);

-- ============ KPI ENGINE ============
CREATE TABLE IF NOT EXISTS kpi_rules (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  metric TEXT NOT NULL,
  target_value DOUBLE PRECISION,
  unit TEXT,
  period_type TEXT DEFAULT 'MONTHLY',
  scope TEXT DEFAULT 'GLOBAL',
  ref_id BIGINT,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  is_active INTEGER DEFAULT 1,
  version INTEGER DEFAULT 1,
  created_by BIGINT, updated_by BIGINT,
  created_at TEXT DEFAULT NOW(),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_kpi_rules_metric ON kpi_rules(metric, scope, ref_id, is_active);
CREATE TABLE IF NOT EXISTS kpi_results (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT,
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  metric TEXT NOT NULL,
  actual_value DOUBLE PRECISION,
  target_value_snapshot DOUBLE PRECISION,
  achievement_value DOUBLE PRECISION,
  rule_id BIGINT,
  rule_version INTEGER,
  calculated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (rule_id) REFERENCES kpi_rules(id),
  UNIQUE (user_id, period_type, period_key, metric)
);
CREATE INDEX IF NOT EXISTS idx_kpi_results_period ON kpi_results(period_type, period_key, metric);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT, type TEXT, ref_id BIGINT, message TEXT,
  is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ============ AUDIT ============
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT, action TEXT, table_name TEXT, record_id BIGINT,
  changes TEXT, ip_address TEXT, created_at TEXT DEFAULT NOW()
);

-- ============ CONFIG / SETTINGS ============
CREATE TABLE IF NOT EXISTS settings (
  id BIGSERIAL PRIMARY KEY, key TEXT UNIQUE, value TEXT, updated_by BIGINT, updated_at TEXT DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS config_history (
  id BIGSERIAL PRIMARY KEY, table_name TEXT, record_id BIGINT, field TEXT, old_val TEXT, new_val TEXT,
  changed_by BIGINT, created_at TEXT DEFAULT NOW()
);

-- ============ IMPORT JOB TRACKING ============
CREATE TABLE IF NOT EXISTS import_jobs (
  id BIGSERIAL PRIMARY KEY,
  import_type TEXT NOT NULL,
  filename TEXT,
  uploaded_by BIGINT,
  status TEXT DEFAULT 'PENDING',
  total_rows INTEGER DEFAULT 0,
  success_rows INTEGER DEFAULT 0,
  failed_rows INTEGER DEFAULT 0,
  created_at TEXT DEFAULT NOW(),
  completed_at TEXT,
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS import_errors (
  id BIGSERIAL PRIMARY KEY,
  import_job_id BIGINT,
  row_number INTEGER,
  field TEXT,
  error_code TEXT,
  message TEXT,
  raw_value TEXT,
  FOREIGN KEY (import_job_id) REFERENCES import_jobs(id)
);

-- ============ PRODUCTIVITY ENGINE ============
CREATE TABLE IF NOT EXISTS productivity_rules (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  task_type_id BIGINT,
  unit TEXT,
  points_per_unit INTEGER DEFAULT 0,
  base_points INTEGER DEFAULT 0,
  min_points INTEGER,
  max_points INTEGER,
  priority_multiplier TEXT,
  sla_bonus_percent DOUBLE PRECISION DEFAULT 0,
  sla_penalty_percent DOUBLE PRECISION DEFAULT 0,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER DEFAULT 1,
  created_by BIGINT,
  created_at TEXT DEFAULT NOW(),
  FOREIGN KEY (task_type_id) REFERENCES master_task_types(id)
);
CREATE INDEX IF NOT EXISTS idx_prod_rules_tt ON productivity_rules(task_type_id, effective_from, effective_to);
CREATE INDEX IF NOT EXISTS idx_prod_rules_active ON productivity_rules(is_active, effective_from);

CREATE TABLE IF NOT EXISTS productivity_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'TICKET',
  source_id BIGINT NOT NULL,
  ticket_id BIGINT,
  task_type_id BIGINT,
  warehouse_id BIGINT,
  area_id BIGINT,
  priority_id BIGINT,
  quantity DOUBLE PRECISION,
  unit TEXT,
  rule_id BIGINT NOT NULL,
  rule_version INTEGER,
  points_per_unit_snapshot INTEGER,
  base_points_snapshot INTEGER,
  priority_multiplier_applied INTEGER DEFAULT 100,
  sla_adjustment_percent DOUBLE PRECISION DEFAULT 0,
  points_earned INTEGER NOT NULL,
  calculation_note TEXT,
  work_started_at TEXT,
  work_completed_at TEXT,
  duration_seconds INTEGER,
  is_within_sla INTEGER,
  period_date TEXT,
  calculated_at TEXT DEFAULT NOW(),
  recalculated_at TEXT,
  is_void INTEGER DEFAULT 0,
  source_file TEXT,
  source_row INTEGER,
  file_hash TEXT,
  template_id BIGINT,
  template_version INTEGER,
  import_batch_id BIGINT,
  employee_ref TEXT,
  sku TEXT,
  bin_code TEXT,
  metadata_json TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (rule_id) REFERENCES productivity_rules(id),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);
CREATE INDEX IF NOT EXISTS idx_prod_tx_user_period ON productivity_transactions(user_id, period_date);
CREATE INDEX IF NOT EXISTS idx_prod_tx_tasktype ON productivity_transactions(task_type_id);
CREATE INDEX IF NOT EXISTS idx_prod_tx_period ON productivity_transactions(period_date);
CREATE INDEX IF NOT EXISTS idx_prod_tx_wh_period ON productivity_transactions(warehouse_id, period_date);
