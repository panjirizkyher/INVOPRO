/**
 * P-3 Report Center — service layer.
 * Thin wrapper: validates filters/grouping, delegates to report.repository.
 * All business logic (aggregation) lives in the repository SQL.
 */
import reportRepo from '../repositories/report.repository.js';

/** Normalize + validate report filters from a query string. */
export function normalizeFilters(raw = {}) {
  const f = {};
  for (const k of ['from', 'to', 'status_id', 'priority_id', 'warehouse_id', 'area_id', 'task_type_id', 'pic_id', 'reporter_id', 'search', 'group']) {
    if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') f[k] = String(raw[k]).trim();
  }
  return f;
}

export async function getSummary(filters) {
  const f = normalizeFilters(filters);
  return reportRepo.summary(f);
}

export async function getDetail(filters, { limit, offset } = {}) {
  const f = normalizeFilters(filters);
  const lim = Math.min(Number(limit) || 50, 200);
  const off = Math.max(Number(offset) || 0, 0);
  return reportRepo.detail(f, { limit: lim, offset: off });
}

export default { normalizeFilters, getSummary, getDetail };
