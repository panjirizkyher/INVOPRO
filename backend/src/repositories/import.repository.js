/**
 * TASK 005C — Import job repository (the only layer that writes import_jobs/import_errors).
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb, nowIso } from '../config/database.js';

export async function createJob({ importType, filename, uploadedBy }) {
  const id = await getDb()
    .insert('INSERT INTO import_jobs (import_type, filename, uploaded_by, status, created_at) VALUES (?,?,?,?,?)',
      [importType, filename, uploadedBy, 'PREVIEWED', nowIso()]);
  return getDb().get('SELECT * FROM import_jobs WHERE id = ?', [id]);
}

export async function recordPreview(jobId, totalRows, successRows, failedRows) {
  await getDb()
    .run('UPDATE import_jobs SET total_rows=?, success_rows=?, failed_rows=? WHERE id=?',
      [totalRows, successRows, failedRows, jobId]);
}

export async function insertError(jobId, { rowNumber, field, errorCode, message, rawValue }) {
  await getDb()
    .run('INSERT INTO import_errors (import_job_id, row_number, field, error_code, message, raw_value) VALUES (?,?,?,?,?,?)',
      [jobId, rowNumber, field, errorCode, message, rawValue == null ? null : String(rawValue)]);
}

export async function getJob(jobId) {
  return getDb().get('SELECT * FROM import_jobs WHERE id = ?', [jobId]);
}

export async function getErrors(jobId) {
  return getDb().all('SELECT * FROM import_errors WHERE import_job_id = ? ORDER BY row_number', [jobId]);
}

export async function completeJob(jobId, { successRows, failedRows, status }) {
  await getDb()
    .run('UPDATE import_jobs SET status=?, success_rows=?, failed_rows=?, completed_at=? WHERE id=?',
      [status, successRows, failedRows, nowIso(), jobId]);
  return getJob(jobId);
}

export default { createJob, recordPreview, insertError, getJob, getErrors, completeJob };
