/**
 * One-shot SQLite migration: rebuild productivity_transactions with the NEW
 * UNIQUE (source_type, source_id, file_hash, is_void) and drop the two legacy
 * constraints that collide for matrix imports (MARKOUT: many dates share the
 * same source_row).
 * - sqlite_autoindex_productivity_transactions_1  (source_type, source_id, is_void)
 * - uq_prod_tx_tpl_file_row                        (template_id, source_file, source_row, is_void)
 * Data is preserved (copy + rename). Run once against the dev DB.
 */
import { getDb } from '../src/db/adapter.js';

const db = getDb();

const idx = await db.all('PRAGMA index_list(productivity_transactions)');
const legacy = idx.filter((i) => i.name === 'uq_prod_tx_tpl_file_row' || i.name === 'sqlite_autoindex_productivity_transactions_1');
console.log('Legacy unique indexes found:', legacy.map((i) => i.name).join(', ') || 'NONE');

if (!legacy.length) { console.log('Already migrated — nothing to do.'); process.exit(0); }

await db.transaction(async () => {
  await db.run('PRAGMA foreign_keys=OFF');
  await db.run(`CREATE TABLE productivity_transactions_new (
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
    points_earned INTEGER NOT NULL,
    calculation_note TEXT,
    work_started_at TEXT,
    work_completed_at TEXT,
    duration_seconds INTEGER,
    is_within_sla INTEGER,
    period_date TEXT,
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
    UNIQUE (source_type, source_id, file_hash, is_void)
  )`);
  await db.run(`INSERT INTO productivity_transactions_new
    (id, user_id, source_type, source_id, ticket_id, task_type_id, warehouse_id, area_id, priority_id,
     quantity, unit, rule_id, rule_version, points_per_unit_snapshot, base_points_snapshot,
     priority_multiplier_applied, sla_adjustment_percent, points_earned, calculation_note,
     work_started_at, work_completed_at, duration_seconds, is_within_sla, period_date,
     calculated_at, recalculated_at, is_void, source_file, source_row, file_hash,
     template_id, template_version, import_batch_id, employee_ref, sku, bin_code, metadata_json)
    SELECT id, user_id, source_type, source_id, ticket_id, task_type_id, warehouse_id, area_id, priority_id,
     quantity, unit, rule_id, rule_version, points_per_unit_snapshot, base_points_snapshot,
     priority_multiplier_applied, sla_adjustment_percent, points_earned, calculation_note,
     work_started_at, work_completed_at, duration_seconds, is_within_sla, period_date,
     calculated_at, recalculated_at, is_void, source_file, source_row, file_hash,
     template_id, template_version, import_batch_id, employee_ref, sku, bin_code, metadata_json
    FROM productivity_transactions`);
  await db.run('DROP TABLE productivity_transactions');
  await db.run('ALTER TABLE productivity_transactions_new RENAME TO productivity_transactions');
  await db.run('CREATE INDEX IF NOT EXISTS idx_prod_tx_user_period ON productivity_transactions(user_id, period_date)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_prod_tx_tasktype ON productivity_transactions(task_type_id)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_prod_tx_period ON productivity_transactions(period_date)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_prod_tx_wh_period ON productivity_transactions(warehouse_id, period_date)');
  await db.run('PRAGMA foreign_keys=ON');
});

const after = await db.all('PRAGMA index_list(productivity_transactions)');
console.log('Indexes after:', after.map((i) => i.name + (i.unique ? '(U)' : '')).join(', '));
const cnt = await db.get('SELECT COUNT(*) AS c FROM productivity_transactions');
console.log('Rows preserved:', cnt.c);
process.exit(0);
