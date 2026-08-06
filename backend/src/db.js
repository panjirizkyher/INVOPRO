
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
CREATE TABLE IF NOT EXISTS kpi_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  target_type TEXT,           -- 'task_type' | 'priority' | 'global'
  ref_id INTEGER,
  base_points REAL DEFAULT 1,
  multiplier REAL DEFAULT 1,
  bonus_before_sla_pct REAL DEFAULT 10,
  penalty_after_sla_pct REAL DEFAULT -20,
  critical_multiplier REAL DEFAULT 2,
  is_active INTEGER DEFAULT 1,
  created_by INTEGER, updated_by INTEGER, created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kpi_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, ticket_id INTEGER, rule_id INTEGER,
  points REAL, period TEXT, computed_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (ticket_id) REFERENCES tickets(id), FOREIGN KEY (rule_id) REFERENCES kpi_rules(id)
);

-- ============ SLA ============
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

export default db;
export { DB_PATH };
