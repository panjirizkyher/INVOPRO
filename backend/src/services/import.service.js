/**
 * TASK 005C — Excel Import service.
 * Flow: upload -> validate file -> parse -> preview (NO commit) -> validate rows
 *       -> user confirm -> atomic transaction -> commit -> audit.
 * Repository/transaction layer only. Security validated in upload.middleware.
 */
import ExcelJS from 'exceljs';
import { getDb, nowIso } from '../config/database.js';
import importRepo from '../repositories/import.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import { ValidationError } from '../utils/errors.js';

// ---------------------------------------------------------------------------
// Module registry: each import module declares its columns, validation, and the
// atomic apply per row. No module writes outside its transaction.
// ---------------------------------------------------------------------------
import { validateBinRow, applyBinRow } from './import/bin.module.js';
import { validateItemRow, applyItemRow } from './import/item.module.js';
import { validateDailyReportRow, applyDailyReportRow } from './import/daily-report.module.js';
import { validateCycleCountRow, applyCycleCountRow } from './import/cycle-count.module.js';

const MODULES = {
  bin:          { columns: ['rack_code', 'bin_code', 'description'], unique: ['bin_code'], validate: validateBinRow, apply: applyBinRow },
  item:         { columns: ['sku', 'name', 'uom', 'description'], unique: ['sku'], validate: validateItemRow, apply: applyItemRow },
  daily_report: { columns: ['date', 'report_type', 'qty', 'unit', 'location', 'note'], unique: [], validate: validateDailyReportRow, apply: applyDailyReportRow },
  cycle_count:  { columns: ['date', 'task_type', 'bin_code', 'qty', 'unit', 'user'], unique: [], validate: validateCycleCountRow, apply: applyCycleCountRow },
};

const ROUTE_TO_TYPE = { bin: 'bin', item: 'item', 'daily-report': 'daily_report', 'cycle-count': 'cycle_count' };

export function resolveModule(key) {
  const type = ROUTE_TO_TYPE[key] || (MODULES[key] ? key : null);
  const mod = type ? MODULES[type] : null;
  if (!mod) throw new ValidationError(`Modul import tidak dikenal: ${key}`);
  return { type, mod };
}

function sanitizeCell(v) {
  if (v == null) return '';
  return String(v).trim();
}

/** Parse xlsx file -> array of plain row objects (header row = keys). */
async function parseXlsx(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  if (!ws) throw new ValidationError('File kosong atau tidak memiliki sheet.', { code: 'EMPTY_SHEET' });
  const rows = [];
  const header = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell) => header.push(sanitizeCell(cell.value).toLowerCase()));
      return;
    }
    const obj = {};
    row.eachCell((cell, colNumber) => {
      obj[header[colNumber - 1]] = sanitizeCell(cell.value);
    });
    rows.push({ _rowNumber: rowNumber, data: obj });
  });
  return rows;
}

/**
 * PREVIEW — parse + validate rows, persist a PREVIEWED job + errors.
 * NEVER writes business data. Returns summary + errors.
 */
export async function preview(routeKey, filePath, user) {
  const { type, mod } = resolveModule(routeKey);
  const rows = await parseXlsx(filePath);
  const job = await importRepo.createJob({ importType: type, filename: null, uploadedBy: user?.id ?? null });

  const errors = [];
  let valid = 0;
  let invalid = 0;
  const validRows = [];
  const seen = {}; // track duplicate values WITHIN the file (per unique key)
  (mod.unique || []).forEach((k) => { seen[k] = new Set(); });
  for (const r of rows) {
    const data = r.data;
    // in-file duplicate detection (independent of DB state)
    let dupHit = false;
    for (const k of (mod.unique || [])) {
      const v = (data[k] || '').trim();
      if (v && seen[k].has(v)) {
        importRepo.insertError(job.id, { rowNumber: r._rowNumber, field: k, errorCode: 'DUPLICATE_IN_FILE', message: `Duplikat dalam file: ${v}`, rawValue: v });
        errors.push({ row: r._rowNumber, field: k, value: v, message: `Duplikat dalam file: ${v}` });
        dupHit = true;
        break;
      }
    }
    if (dupHit) { invalid += 1; continue; }
    const res = await mod.validate(data, { rowNumber: r._rowNumber, getDb });
    if (res.ok) {
      valid += 1;
      (mod.unique || []).forEach((k) => { const v = (data[k] || '').trim(); if (v) seen[k].add(v); });
      validRows.push({ rowNumber: r._rowNumber, data });
    } else {
      invalid += 1;
      for (const e of res.errors) {
        importRepo.insertError(job.id, {
          rowNumber: r._rowNumber, field: e.field, errorCode: e.code, message: e.message, rawValue: e.value,
        });
        errors.push({ row: r._rowNumber, field: e.field, value: e.value, message: e.message });
      }
    }
  }
  importRepo.recordPreview(job.id, rows.length, valid, invalid);
  return { jobId: job.id, total: rows.length, valid, invalid, errors };
}

/**
 * CONFIRM — atomic apply of valid rows inside a single transaction.
 * Default mode is ATOMIC: any fatal error rolls back the whole batch.
 * Returns committed summary.
 */
export async function confirm(jobId, user, { atomic = true } = {}) {
  const job = await importRepo.getJob(jobId);
  if (!job) throw new ValidationError('Import job tidak ditemukan.', { code: 'NO_JOB' });
  if (job.status === 'COMPLETED') throw new ValidationError('Import sudah dikonfirmasi.', { code: 'ALREADY_DONE' });

  const { type, mod } = resolveModule(job.import_type);
  const errors = await importRepo.getErrors(jobId);
  if (errors.length > 0) {
    // block confirm if preview flagged invalid rows (atomic: don't import partial garbage)
    throw new ValidationError(`Terdapat ${errors.length} baris invalid. Perbaiki file sebelum confirm.`, { code: 'HAS_ERRORS' });
  }

  // Re-read file to get the rows (preview did not persist them).
  const filePath = job.filename; // may be null for in-memory; see controller
  if (!filePath) throw new ValidationError('File import tidak tersedia untuk confirm.', { code: 'NO_FILE' });
  const rows = await parseXlsx(filePath);
  const validRows = [];
  for (const r of rows) {
    const res = await mod.validate(r.data, { rowNumber: r._rowNumber, getDb });
    if (res.ok) validRows.push(r);
    else {
      await importRepo.insertError(job.id, {
        rowNumber: r._rowNumber, field: res.errors[0]?.field, errorCode: res.errors[0]?.code,
        message: res.errors[0]?.message, rawValue: res.errors[0]?.value,
      });
    }
  }

  const db = getDb();
  const runBatch = async () => {
    let applied = 0;
    for (const r of validRows) {
      await mod.apply(r.data, { rowNumber: r._rowNumber, getDb, nowIso });
      applied += 1;
    }
    return applied;
  };

  let applied;
  if (atomic) {
    applied = await db.transaction(runBatch); // rolls back entirely on throw
  } else {
    applied = await runBatch();
  }

  await importRepo.completeJob(job.id, { successRows: applied, failedRows: 0, status: 'COMPLETED' });
  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'IMPORT_CONFIRM',
    entity: 'import_jobs',
    entityId: job.id,
    changes: { importType: type, rows: applied },
    ip: user?.ip,
  });
  return { jobId: job.id, imported: applied, status: 'COMPLETED' };
}

export default { resolveModule, preview, confirm };
