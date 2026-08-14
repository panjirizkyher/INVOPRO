/**
 * Admin reset service — for go-live: wipe test data, start fresh.
 * Two scopes:
 *  - 'transactions' : delete ALL transactional data (tickets, productivity
 *                     transactions, imports, audit, daily reports, notifications)
 *                     — MASTER data, users, templates, rules & settings kept.
 *  - 'full'         : everything in 'transactions' PLUS users (except su) &
 *                     operational master rows — back to seed baseline.
 * Guard: requires confirm token exactly 'RESET' (anti-accidental).
 * Driver-aware: PG uses TRUNCATE ... RESTART IDENTITY CASCADE (resets
 * sequences), SQLite uses DELETE + sqlite_sequence reset.
 */
import { getDb } from '../db/adapter.js';
import { ValidationError } from '../utils/errors.js';
import { insertAudit } from '../repositories/audit.repository.js';

const TRANSACTIONAL_ORDER = [
  'ticket_images', 'ticket_comments', 'ticket_history', 'tickets',
  'productivity_transactions', 'import_errors', 'import_jobs',
  'audit_logs', 'daily_reports', 'notifications', 'kpi_results', 'config_history',
];

const FULL_EXTRA_ORDER = [
  'items', 'bins', 'racks', 'zones', 'areas', 'sla_config',
  'master_departments', 'master_priorities', 'master_status',
];

export async function resetData({ scope, confirm }, user) {
  if (confirm !== 'RESET') {
    throw new ValidationError('Konfirmasi tidak valid. Ketik "RESET" untuk mengonfirmasi.');
  }
  if (!['transactions', 'full'].includes(scope)) {
    throw new ValidationError('Scope tidak valid. Gunakan "transactions" atau "full".');
  }

  const db = getDb();
  const tables = scope === 'full'
    ? [...TRANSACTIONAL_ORDER, ...FULL_EXTRA_ORDER]
    : TRANSACTIONAL_ORDER;

  const driver = process.env.DB_DRIVER || 'sqlite';

  if (driver === 'pg') {
    // TRUNCATE resets sequences + cascades FKs atomically
    const list = tables.join(', ');
    await db.run(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
    if (scope === 'full') {
      await db.run('DELETE FROM users WHERE id != 1');
    }
  } else {
    for (const t of tables) {
      try { await db.run(`DELETE FROM ${t}`); } catch (e) {
        throw new Error(`Gagal reset tabel ${t}: ${e.message}`);
      }
    }
    for (const t of tables) {
      try { await db.run(`DELETE FROM sqlite_sequence WHERE name='${t}'`); } catch { /* no seq row */ }
    }
    if (scope === 'full') {
      await db.run('DELETE FROM users WHERE id != 1');
    }
  }

  await insertAudit({
    userId: user?.id ?? null,
    action: 'DATA_RESET',
    entity: 'system',
    entityId: null,
    changes: { scope, confirm: true, tables },
    ip: user?.ip,
  });

  return { scope, wiped: tables, message: `Reset ${scope} selesai. ${tables.length} tabel dibersihkan.` };
}

export default { resetData };
