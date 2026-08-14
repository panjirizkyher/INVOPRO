/**
 * TASK 005D — Excel Export service.
 * Read-only: fetch rows for an entity, build an .xlsx workbook in memory, return
 * a buffer + download filename. Audit trail written on success.
 */
import ExcelJS from 'exceljs';
import exportRepo, { ENTITIES, ENTITY_PERM, getColumns, fetchRows, fetchDashboard } from '../repositories/export.repository.js';
import auditRepo from '../repositories/audit.repository.js';

function resolveEntity(routeKey) {
  const key = ENTITIES[routeKey];
  if (!key) {
    const err = new Error(`Entitas export tidak dikenal: ${routeKey}`);
    err.code = 'UNKNOWN_ENTITY';
    throw err;
  }
  return key;
}

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function exportEntity(routeKey, filters = {}, user = {}) {
  const key = resolveEntity(routeKey);
  const perm = ENTITY_PERM[routeKey];
  if (!perm) throw new Error(`Permission export tidak terdaftar: ${routeKey}`);

  const rows = key === 'dashboard' ? await fetchDashboard(filters) : await fetchRows(routeKey, filters);
  const columns = getColumns(routeKey);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(key);
  ws.columns = columns.map((c) => ({ header: c, key: c, width: 18 }));
  if (rows.length) ws.addRows(rows);
  else ws.addRow({}); // ensure at least a header row

  const buf = await wb.xlsx.writeBuffer();

  const filename = `export_${key}_${ts()}.xlsx`;

  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'EXPORT',
    entity: 'export',
    entityId: null,
    changes: { entity: key, rows: rows.length },
    ip: user?.ip,
  });

  return { buffer: buf, filename, rows: rows.length, columns };
}

export default { exportEntity };
