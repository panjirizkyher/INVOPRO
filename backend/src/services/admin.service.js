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
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

/**
 * Database Management (Panji) — hapus data lama yang sudah di-export:
 *  - scope 'transactions': DELETE transaksi KPI + kpi_results pada rentang
 *    period_date [from, to]. Tickets TETAP (riwayat operasional) — hanya
 *    ledger KPI yang dihapus. Wajib konfirmasi ketik 'HAPUS'.
 *  - scope 'uploads': hapus file Excel di uploads/ yang lebih tua dari
 *    N hari (mtime) — file sudah diproses, hanya metadata import_jobs
 *    yang tersisa (stored_file di-null). Wajib konfirmasi ketik 'HAPUS'.
 */

function parsePeriodRange(from, to) {
  const f = String(from || '').trim();
  const t = String(to || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    throw new ValidationError('from/to wajib format YYYY-MM-DD.');
  }
  if (f > t) throw new ValidationError('from tidak boleh lebih besar dari to.');
  return { f, t };
}

export async function previewPurge({ scope, from, to, olderThanDays }) {
  const db = getDb();
  if (scope === 'transactions') {
    const { f, t } = parsePeriodRange(from, to);
    const row = await db.get(
      `SELECT COUNT(*) AS c, COALESCE(SUM(points_earned),0) AS pts
         FROM productivity_transactions
        WHERE is_void=0 AND period_date >= ? AND period_date <= ?`,
      [f, t],
    );
    const jobs = await db.get(
      `SELECT COUNT(*) AS c FROM import_jobs
        WHERE created_at >= ? AND created_at <= ?`,
      [`${f} 00:00:00`, `${t} 23:59:59`],
    );
    return {
      scope,
      from: f, to: t,
      transactions: Number(row.c || 0),
      total_points: Number(row.pts || 0),
      import_jobs_in_range: Number(jobs.c || 0),
    };
  }
  if (scope === 'uploads') {
    const days = Number(olderThanDays);
    const d = Number.isFinite(days) && days > 0 ? days : 1;
    const cutoff = Date.now() - d * 24 * 60 * 60 * 1000;
    let files = [];
    let totalBytes = 0;
    if (fs.existsSync(UPLOAD_DIR)) {
      files = fs.readdirSync(UPLOAD_DIR)
        .filter((fn) => fn.endsWith('.xlsx'))
        .map((fn) => ({ fn, st: fs.statSync(path.join(UPLOAD_DIR, fn)) }))
        .filter((x) => x.st.mtimeMs < cutoff);
      totalBytes = files.reduce((s, x) => s + x.st.size, 0);
    }
    return { scope, olderThanDays: d, files: files.length, total_bytes: totalBytes };
  }
  throw new ValidationError('Scope tidak valid. Gunakan "transactions" atau "uploads".');
}

export async function purgeData({ scope, from, to, olderThanDays, confirm }, user) {
  if (confirm !== 'HAPUS') {
    throw new ValidationError('Konfirmasi tidak valid. Ketik "HAPUS" untuk mengonfirmasi.');
  }
  const db = getDb();
  const preview = await previewPurge({ scope, from, to, olderThanDays });

  if (scope === 'transactions') {
    const { f, t } = parsePeriodRange(from, to);
    const del = await db.run(
      `DELETE FROM productivity_transactions
        WHERE period_date >= ? AND period_date <= ?`,
      [f, t],
    );
    // kpi_results periode tsb basi — hapus juga
    try {
      await db.run(
        `DELETE FROM kpi_results WHERE period_key >= ? AND period_key <= ?`,
        [f.slice(0, 7), t.slice(0, 7)],
      );
    } catch { /* tabel boleh tidak ada */ }
    await insertAudit({
      userId: user?.id ?? null,
      action: 'DATA_PURGE_TRANSACTIONS',
      entity: 'productivity_transactions',
      entityId: null,
      changes: { from: f, to: t, deleted: del.changes, preview },
      ip: user?.ip,
    });
    return { scope, from: f, to: t, deleted: del.changes, message: `Dihapus ${del.changes} transaksi KPI periode ${f} s/d ${t}.` };
  }

  if (scope === 'uploads') {
    const days = Number(olderThanDays);
    const d = Number.isFinite(days) && days > 0 ? days : 1;
    const cutoff = Date.now() - d * 24 * 60 * 60 * 1000;
    let deletedFiles = 0, deletedBytes = 0;
    if (fs.existsSync(UPLOAD_DIR)) {
      for (const fn of fs.readdirSync(UPLOAD_DIR)) {
        if (!fn.endsWith('.xlsx')) continue;
        const p = path.join(UPLOAD_DIR, fn);
        const st = fs.statSync(p);
        if (st.mtimeMs < cutoff) {
          fs.unlinkSync(p);
          deletedFiles += 1;
          deletedBytes += st.size;
          // metadata import_jobs tetap (traceability) — lepas referensi file
          await db.run('UPDATE import_jobs SET stored_file=NULL WHERE stored_file=?', [fn]).catch(() => {});
        }
      }
    }
    await insertAudit({
      userId: user?.id ?? null,
      action: 'DATA_PURGE_UPLOADS',
      entity: 'uploads',
      entityId: null,
      changes: { olderThanDays: d, deletedFiles, deletedBytes, preview },
      ip: user?.ip,
    });
    return { scope, olderThanDays: d, deleted_files: deletedFiles, deleted_bytes: deletedBytes, message: `Dihapus ${deletedFiles} file upload (${(deletedBytes / 1048576).toFixed(1)} MB).` };
  }

  throw new ValidationError('Scope tidak valid. Gunakan "transactions" atau "uploads".');
}

export async function resetData({ scope, confirm }, user) {
  const TRANSACTIONAL_ORDER = [
    'ticket_images', 'ticket_comments', 'ticket_history', 'tickets',
    'productivity_transactions', 'import_errors', 'import_jobs',
    'audit_logs', 'daily_reports', 'notifications', 'kpi_results', 'config_history',
  ];
  const FULL_EXTRA_ORDER = [
    'items', 'bins', 'racks', 'zones', 'areas', 'sla_config',
    'master_departments', 'master_priorities', 'master_status',
  ];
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

export default { resetData, previewPurge, purgeData };
