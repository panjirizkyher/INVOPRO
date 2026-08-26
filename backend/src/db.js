
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'wipms.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const run = (sql) => db.exec(sql);

run(`
-- ============ ROLES & PERMISSIONS (RBAC) ============
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL,
  permission_id INTEGER NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- ============ USERS ============
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_id INTEGER NOT NULL,
  department_id INTEGER,
  warehouse_id INTEGER,
  is_active INTEGER DEFAULT 1,
  employee_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (department_id) REFERENCES master_departments(id),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);

-- ============ MASTER DATA ============
CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, code TEXT, location TEXT
);
CREATE TABLE IF NOT EXISTS areas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, warehouse_id INTEGER, name TEXT NOT NULL, code TEXT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id)
);
CREATE TABLE IF NOT EXISTS zones ( id INTEGER PRIMARY KEY AUTOINCREMENT, area_id INTEGER, name TEXT, code TEXT, FOREIGN KEY (area_id) REFERENCES areas(id) );
CREATE TABLE IF NOT EXISTS racks ( id INTEGER PRIMARY KEY AUTOINCREMENT, zone_id INTEGER, name TEXT, code TEXT, FOREIGN KEY (zone_id) REFERENCES zones(id) );
CREATE TABLE IF NOT EXISTS bins ( id INTEGER PRIMARY KEY AUTOINCREMENT, rack_id INTEGER, bin_code TEXT, description TEXT, FOREIGN KEY (rack_id) REFERENCES racks(id) );
CREATE TABLE IF NOT EXISTS items ( id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT UNIQUE, name TEXT, uom TEXT, description TEXT );
CREATE TABLE IF NOT EXISTS master_departments ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS master_task_types ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, default_weight REAL DEFAULT 1, category TEXT );
CREATE TABLE IF NOT EXISTS master_priorities ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, level INTEGER DEFAULT 1, color TEXT );
CREATE TABLE IF NOT EXISTS master_report_types ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT );
CREATE TABLE IF NOT EXISTS master_status ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, order_seq INTEGER );

-- ============ TICKETS ============
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_no TEXT UNIQUE NOT NULL,
  reporter_id INTEGER,
  department_id INTEGER,
  warehouse_id INTEGER,
  area_id INTEGER,
  task_type_id INTEGER,
  priority_id INTEGER,
  status_id INTEGER,
  pic_id INTEGER,
  description TEXT,
  custom_task TEXT,
  sla_minutes INTEGER,
  start_time TEXT,
  finish_time TEXT,
  processing_seconds INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  -- TASK 002: operational quantity + unit (PRD §24)
  quantity REAL,
  unit TEXT,
  is_overdue INTEGER DEFAULT 0,
  -- TEMPLATE ENGINE (PRD §I): source provenance for dedup — ticket must not
  -- be re-created when the same Excel row is re-imported (replace dozens of
  -- times per day). source_template_id + source_row = SOURCE_KEY.
  source_template_id INTEGER,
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
  id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER, user_id INTEGER, file_path TEXT, file_type TEXT, created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ticket_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER, user_id INTEGER, text TEXT, image_path TEXT, mention_ids TEXT, created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ticket_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER, user_id INTEGER, action TEXT, from_val TEXT, to_val TEXT, created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

-- ============ DAILY REPORTS ============
CREATE TABLE IF NOT EXISTS daily_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, report_type_id INTEGER, date TEXT,
  qty REAL, unit TEXT, location TEXT, start_time TEXT, finish_time TEXT, duration_seconds INTEGER,
  note TEXT, image_path TEXT, created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (report_type_id) REFERENCES master_report_types(id)
);

-- ============ KPI ENGINE ============
-- KPI rules are CONFIGURABLE + VERSIONED. One row per metric+scope+version.
-- Source of truth for points is productivity_transactions; KPI only reads it.
CREATE TABLE IF NOT EXISTS kpi_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  metric TEXT NOT NULL,            -- PRODUCTIVITY_POINTS | COMPLETION_RATE | SLA_ACHIEVEMENT | AVERAGE_COMPLETION_TIME | TARGET_ACHIEVEMENT | COMPLETED_TASKS | QUANTITY_COMPLETED
  target_value REAL,
  unit TEXT,                       -- POINTS | PERCENT | SECONDS | COUNT | MINUTES
  period_type TEXT DEFAULT 'MONTHLY', -- DAILY | WEEKLY | MONTHLY | YEARLY
  scope TEXT DEFAULT 'GLOBAL',     -- GLOBAL | WAREHOUSE | ROLE | USER
  ref_id INTEGER,                  -- warehouse_id / role_id / user_id when scope != GLOBAL
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  is_active INTEGER DEFAULT 1,
  version INTEGER DEFAULT 1,
  created_by INTEGER, updated_by INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_kpi_rules_metric ON kpi_rules(metric, scope, ref_id, is_active);

-- kpi_results = derived snapshot (cache). NOT source of truth.
-- Stores target snapshot so historical achievement never changes when rule edited.
CREATE TABLE IF NOT EXISTS kpi_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  period_type TEXT NOT NULL,       -- DAILY | WEEKLY | MONTHLY | YEARLY
  period_key TEXT NOT NULL,        -- 2026-08-08 | 2026-W32 | 2026-08 | 2026
  metric TEXT NOT NULL,
  actual_value REAL,
  target_value_snapshot REAL,
  achievement_value REAL,          -- actual/target*100, or NULL if target missing/zero
  rule_id INTEGER,
  rule_version INTEGER,
  calculated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (rule_id) REFERENCES kpi_rules(id),
  UNIQUE(user_id, period_type, period_key, metric)
);
CREATE INDEX IF NOT EXISTS idx_kpi_results_period ON kpi_results(period_type, period_key, metric);


CREATE TABLE IF NOT EXISTS sla_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_type_id INTEGER UNIQUE, minutes INTEGER,
  FOREIGN KEY (task_type_id) REFERENCES master_task_types(id)
);

-- ============ NOTIFICATIONS ============
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, type TEXT, ref_id INTEGER, message TEXT,
  is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ============ AUDIT ============
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT, table_name TEXT, record_id INTEGER,
  changes TEXT, ip_address TEXT, created_at TEXT DEFAULT (datetime('now'))
);

-- ============ CONFIG / SETTINGS ============
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, value TEXT, updated_by INTEGER, updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS config_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT, record_id INTEGER, field TEXT, old_val TEXT, new_val TEXT,
  changed_by INTEGER, created_at TEXT DEFAULT (datetime('now'))
);
`);

// ---- TASK 002: schema evolution helpers (idempotent) ----
function addColumnIfMissing(table, col, ddl) {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
  if (!has) db.exec(ddl);
}

// ---- TASK 002: evolve tickets with operational quantity (PRD §24) ----
addColumnIfMissing('tickets', 'quantity', `ALTER TABLE tickets ADD COLUMN quantity REAL`);
addColumnIfMissing('tickets', 'unit', `ALTER TABLE tickets ADD COLUMN unit TEXT`);
addColumnIfMissing('tickets', 'is_overdue', `ALTER TABLE tickets ADD COLUMN is_overdue INTEGER DEFAULT 0`);
addColumnIfMissing('tickets', 'reporter_name', `ALTER TABLE tickets ADD COLUMN reporter_name TEXT`);

// ---- TASK 002: evolve master_task_types with productivity metadata ----
addColumnIfMissing('master_task_types', 'code', `ALTER TABLE master_task_types ADD COLUMN code TEXT`);
addColumnIfMissing('master_task_types', 'category', `ALTER TABLE master_task_types ADD COLUMN category TEXT`);
addColumnIfMissing('master_task_types', 'default_unit', `ALTER TABLE master_task_types ADD COLUMN default_unit TEXT`);
addColumnIfMissing('master_task_types', 'requires_quantity', `ALTER TABLE master_task_types ADD COLUMN requires_quantity INTEGER DEFAULT 0`);
addColumnIfMissing('master_task_types', 'allows_custom_name', `ALTER TABLE master_task_types ADD COLUMN allows_custom_name INTEGER DEFAULT 0`);
addColumnIfMissing('master_task_types', 'display_order', `ALTER TABLE master_task_types ADD COLUMN display_order INTEGER`);

// ---- TASK 005: soft-delete support for master data ----
// Add is_active / deleted_at to master tables that lack them (idempotent).
['warehouses', 'areas', 'zones', 'racks', 'bins', 'items', 'master_priorities', 'master_report_types',
 'master_status', 'master_departments', 'sla_config'].forEach((t) => {
  addColumnIfMissing(t, 'is_active', `ALTER TABLE ${t} ADD COLUMN is_active INTEGER DEFAULT 1`);
  addColumnIfMissing(t, 'deleted_at', `ALTER TABLE ${t} ADD COLUMN deleted_at TEXT`);
});
// task types get is_active too (was missing)
addColumnIfMissing('master_task_types', 'is_active', `ALTER TABLE master_task_types ADD COLUMN is_active INTEGER DEFAULT 1`);
addColumnIfMissing('master_task_types', 'deleted_at', `ALTER TABLE master_task_types ADD COLUMN deleted_at TEXT`);

// ---- TASK 005: import job tracking ----
db.exec(`
CREATE TABLE IF NOT EXISTS import_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_type TEXT NOT NULL,
  filename TEXT,
  uploaded_by INTEGER,
  status TEXT DEFAULT 'PENDING',   -- PENDING|PREVIEWED|COMPLETED|FAILED|PARTIAL
  total_rows INTEGER DEFAULT 0,
  success_rows INTEGER DEFAULT 0,
  failed_rows INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS import_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_job_id INTEGER,
  row_number INTEGER,
  field TEXT,
  error_code TEXT,
  message TEXT,
  raw_value TEXT,
  FOREIGN KEY (import_job_id) REFERENCES import_jobs(id)
);
`);

// ---- TASK 002: Productivity Engine schema (PRD §33, §42) ----
// Points stored as INTEGER centi-points (1 point = 100) to avoid float drift.
db.exec(`
CREATE TABLE IF NOT EXISTS productivity_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  task_type_id INTEGER,                -- NULL = global rule
  unit TEXT,                           -- BIN / LOCATION / ITEM / CASE / TICKET
  points_per_unit INTEGER DEFAULT 0,   -- centi-points per unit
  base_points INTEGER DEFAULT 0,       -- centi-points fixed
  min_points INTEGER,
  max_points INTEGER,
  priority_multiplier TEXT,            -- JSON {"CRITICAL":200,"HIGH":150,...} in centi form
  sla_bonus_percent REAL DEFAULT 0,
  sla_penalty_percent REAL DEFAULT 0,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER DEFAULT 1,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (task_type_id) REFERENCES master_task_types(id)
);
CREATE INDEX IF NOT EXISTS idx_prod_rules_tt ON productivity_rules(task_type_id, effective_from, effective_to);
CREATE INDEX IF NOT EXISTS idx_prod_rules_active ON productivity_rules(is_active, effective_from);

CREATE TABLE IF NOT EXISTS productivity_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'TICKET',
  source_id INTEGER NOT NULL,
  ticket_id INTEGER,
  task_type_id INTEGER,
  warehouse_id INTEGER,
  area_id INTEGER,
  priority_id INTEGER,
  quantity REAL,
  unit TEXT,
  rule_id INTEGER NOT NULL,
  rule_version INTEGER,
  points_per_unit_snapshot INTEGER,
  base_points_snapshot INTEGER,
  priority_multiplier_applied INTEGER DEFAULT 100,
  sla_adjustment_percent REAL DEFAULT 0,
  points_earned INTEGER NOT NULL,      -- centi-points
  calculation_note TEXT,
  work_started_at TEXT,
  work_completed_at TEXT,
  duration_seconds INTEGER,
  is_within_sla INTEGER,
  period_date TEXT,                    -- WIB date key
  calculated_at TEXT DEFAULT (datetime('now')),
  recalculated_at TEXT,
  is_void INTEGER DEFAULT 0,
  source_file TEXT,
  source_row INTEGER,
  file_hash TEXT,
  template_id INTEGER,
  template_version INTEGER,
  import_batch_id INTEGER,
  employee_ref TEXT,
  sku TEXT,
  bin_code TEXT,
  metadata_json TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (rule_id) REFERENCES productivity_rules(id),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id),
  UNIQUE (source_type, source_id, file_hash, is_void)
);
CREATE INDEX IF NOT EXISTS idx_prod_tx_user_period ON productivity_transactions(user_id, period_date);
CREATE INDEX IF NOT EXISTS idx_prod_tx_tasktype ON productivity_transactions(task_type_id);
CREATE INDEX IF NOT EXISTS idx_prod_tx_period ON productivity_transactions(period_date);
CREATE INDEX IF NOT EXISTS idx_prod_tx_wh_period ON productivity_transactions(warehouse_id, period_date);
`);

// ---- DAILY REPORT INVENTORY (Panji): dashboard rangkuman report bulanan ---- 
db.exec(`
CREATE TABLE IF NOT EXISTS report_daily_inventory_uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  file_path TEXT,
  file_hash TEXT NOT NULL UNIQUE,
  period TEXT,
  metric_count INTEGER DEFAULT 0,
  uploaded_by INTEGER,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS report_daily_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  upload_id INTEGER NOT NULL,
  metric TEXT NOT NULL,
  metric_date TEXT,
  is_mtd INTEGER DEFAULT 0,
  value REAL,
  FOREIGN KEY (upload_id) REFERENCES report_daily_inventory_uploads(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_rdi_upload ON report_daily_inventory (upload_id);
CREATE INDEX IF NOT EXISTS idx_rdi_metric_date ON report_daily_inventory (metric, metric_date);
`);

// ---- TEMPLATE ENGINE G6: file-hash idempotency + template metadata (2026-08-14) ----
addColumnIfMissing('productivity_transactions', 'source_file', `ALTER TABLE productivity_transactions ADD COLUMN source_file TEXT`);
addColumnIfMissing('productivity_transactions', 'source_row', `ALTER TABLE productivity_transactions ADD COLUMN source_row INTEGER`);
addColumnIfMissing('productivity_transactions', 'file_hash', `ALTER TABLE productivity_transactions ADD COLUMN file_hash TEXT`);
addColumnIfMissing('productivity_transactions', 'template_id', `ALTER TABLE productivity_transactions ADD COLUMN template_id INTEGER`);
addColumnIfMissing('productivity_transactions', 'template_version', `ALTER TABLE productivity_transactions ADD COLUMN template_version INTEGER`);
addColumnIfMissing('productivity_transactions', 'import_batch_id', `ALTER TABLE productivity_transactions ADD COLUMN import_batch_id INTEGER`);
addColumnIfMissing('productivity_transactions', 'employee_ref', `ALTER TABLE productivity_transactions ADD COLUMN employee_ref TEXT`);
addColumnIfMissing('productivity_transactions', 'sku', `ALTER TABLE productivity_transactions ADD COLUMN sku TEXT`);
addColumnIfMissing('productivity_transactions', 'bin_code', `ALTER TABLE productivity_transactions ADD COLUMN bin_code TEXT`);
addColumnIfMissing('productivity_transactions', 'metadata_json', `ALTER TABLE productivity_transactions ADD COLUMN metadata_json TEXT`);
// ---- TEMPLATE ENGINE: import batch metadata (PRD §6) ----
addColumnIfMissing('import_jobs', 'template_id', `ALTER TABLE import_jobs ADD COLUMN template_id INTEGER`);
addColumnIfMissing('import_jobs', 'valid_rows', `ALTER TABLE import_jobs ADD COLUMN valid_rows INTEGER DEFAULT 0`);
addColumnIfMissing('import_jobs', 'invalid_rows', `ALTER TABLE import_jobs ADD COLUMN invalid_rows INTEGER DEFAULT 0`);
addColumnIfMissing('import_jobs', 'processed_rows', `ALTER TABLE import_jobs ADD COLUMN processed_rows INTEGER DEFAULT 0`);
addColumnIfMissing('import_jobs', 'skipped_rows', `ALTER TABLE import_jobs ADD COLUMN skipped_rows INTEGER DEFAULT 0`);
addColumnIfMissing('import_jobs', 'error_rows', `ALTER TABLE import_jobs ADD COLUMN error_rows INTEGER DEFAULT 0`);
addColumnIfMissing('import_jobs', 'storage_policy', `ALTER TABLE import_jobs ADD COLUMN storage_policy TEXT`);
addColumnIfMissing('import_jobs', 'file_hash', `ALTER TABLE import_jobs ADD COLUMN file_hash TEXT`);
addColumnIfMissing('import_jobs', 'completed_at', `ALTER TABLE import_jobs ADD COLUMN completed_at TEXT`);
// ---- TEMPLATE ENGINE: ticket source provenance (PRD §I dedup SOURCE_KEY) ----
addColumnIfMissing('tickets', 'source_template_id', `ALTER TABLE tickets ADD COLUMN source_template_id INTEGER`);
addColumnIfMissing('tickets', 'source_row', `ALTER TABLE tickets ADD COLUMN source_row INTEGER`);
addColumnIfMissing('import_jobs', 'dedup_strategy', `ALTER TABLE import_jobs ADD COLUMN dedup_strategy TEXT`);
// ---- DB MANAGEMENT (Panji): mapping file upload -> import_jobs ----
addColumnIfMissing('import_jobs', 'stored_file', `ALTER TABLE import_jobs ADD COLUMN stored_file TEXT`);

// ---- GRANULAR PERMISSION MATRIX (Panji): per-user override di atas role ----
// granted=1 -> tambah, granted=0 -> revoke dari role (explicit deny).
db.exec(`
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id INTEGER NOT NULL,
  permission_id INTEGER NOT NULL,
  granted INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, permission_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (permission_id) REFERENCES permissions(id)
);
`);

// ---- CHAT INTERNAL (Panji, ala Chatwoot): pesan 1:1 antar user ----
db.exec(`
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL,
  recipient_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  is_system INTEGER DEFAULT 0,
  read_at TEXT,
  created_at TEXT,
  hidden_by TEXT,
  FOREIGN KEY (sender_id) REFERENCES users(id),
  FOREIGN KEY (recipient_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_chat_pair ON chat_messages (sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_recipient ON chat_messages (recipient_id, read_at);
`);
// upgrade DB lama: soft-delete per user (hidden_by)
try { db.exec('ALTER TABLE chat_messages ADD COLUMN hidden_by TEXT'); } catch { /* sudah ada */ }

// ---- GENERAL CHAT / FORUM (Panji): semua user dgn chat:access, satu forum ----
db.exec(`
CREATE TABLE IF NOT EXISTS chat_general_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT,
  hidden_by TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_chat_general_created ON chat_general_messages (created_at);
`);
// upgrade DB lama: soft-delete per user (hidden_by)
try { db.exec('ALTER TABLE chat_general_messages ADD COLUMN hidden_by TEXT'); } catch { /* sudah ada */ }

export default db;
export { DB_PATH };
