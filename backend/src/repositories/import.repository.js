/**
 * TASK 005C — Import job repository (the only layer that writes import_jobs/import_errors).
 */
import { getDb, nowIso } from '../config/database.js';

export function createJob({ importType, filename, uploadedBy }) {
  const info = getDb()
    .prepare('INSERT INTO import_jobs (import_type, filename, uploaded_by, status, created_at) VALUES (?,?,?,?,?)')
    .run(importType, filename, uploadedBy, 'PREVIEWED', nowIso());
  return getDb().prepare('SELECT * FROM import_jobs WHERE id = ?').get(info.lastInsertRowid);
}

export function recordPreview(jobId, totalRows, successRows, failedRows) {
  getDb()
    .prepare('UPDATE import_jobs SET total_rows=?, success_rows=?, failed_rows=? WHERE id=?')
    .run(totalRows, successRows, failedRows, jobId);
}

export function insertError(jobId, { rowNumber, field, errorCode, message, rawValue }) {
  getDb()
    .prepare('INSERT INTO import_errors (import_job_id, row_number, field, error_code, message, raw_value) VALUES (?,?,?,?,?,?)')
    .run(jobId, rowNumber, field, errorCode, message, rawValue == null ? null : String(rawValue));
}

export function getJob(jobId) {
  return getDb().prepare('SELECT * FROM import_jobs WHERE id = ?').get(jobId);
}

export function getErrors(jobId) {
  return getDb().prepare('SELECT * FROM import_errors WHERE import_job_id = ? ORDER BY row_number').all(jobId);
}

export function completeJob(jobId, { successRows, failedRows, status }) {
  getDb()
    .prepare('UPDATE import_jobs SET status=?, success_rows=?, failed_rows=?, completed_at=? WHERE id=?')
    .run(status, successRows, failedRows, nowIso(), jobId);
  return getJob(jobId);
}

export default { createJob, recordPreview, insertError, getJob, getErrors, completeJob };
