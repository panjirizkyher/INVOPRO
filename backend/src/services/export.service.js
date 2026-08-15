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

/**
 * Report Center export — summary (grouped) OR full ticket detail.
 * Reuses report.repository aggregation (same SQL as the on-screen report),
 * writes a formatted .xlsx. Filters: same set as the report UI
 * (from/to/status/priority/warehouse/area/task/pic/search/group).
 */
export async function exportReport(filters = {}, user = {}) {
  const { normalizeFilters } = await import('./report.service.js');
  const reportRepo = await import('../repositories/report.repository.js');
  const f = normalizeFilters(filters);

  const wb = new ExcelJS.Workbook();

  // Sheet 1 — Ringkasan (grouped)
  const sum = await reportRepo.summary(f);
  const ws1 = wb.addWorksheet('Ringkasan');
  ws1.columns = [
    { header: sum.group === 'day' ? 'Tanggal' : 'Kelompok', key: 'group_key', width: 20 },
    { header: 'Total Ticket', key: 'total_tickets', width: 14 },
    { header: 'Done', key: 'done_tickets', width: 10 },
    { header: 'Overdue SLA', key: 'overdue_sla', width: 14 },
    { header: 'Total Poin', key: 'total_points', width: 14 },
    { header: 'Total Kuantitas', key: 'total_quantity', width: 16 },
  ];
  if (sum.rows.length) {
    ws1.addRows(sum.rows.map((r) => ({
      group_key: r.group_key,
      total_tickets: Number(r.total_tickets || 0),
      done_tickets: Number(r.done_tickets || 0),
      overdue_sla: Number(r.overdue_sla || 0),
      total_points: Number(r.total_points || 0),
      total_quantity: Number(r.total_quantity || 0),
    })));
    // totals row
    const tt = sum.totals;
    ws1.addRow({
      group_key: 'TOTAL',
      total_tickets: Number(tt.total_tickets || 0),
      done_tickets: Number(tt.done_tickets || 0),
      overdue_sla: Number(tt.overdue_sla || 0),
      total_points: Number(tt.total_points || 0),
      total_quantity: Number(tt.total_quantity || 0),
    }).font = { bold: true };
  } else {
    ws1.addRow({}); // header only
  }

  // Sheet 2 — Detail ticket (full, no pagination)
  const det = await reportRepo.detail(f, { limit: 100000, offset: 0 });
  const ws2 = wb.addWorksheet('Detail Ticket');
  ws2.columns = [
    { header: 'No. Ticket', key: 'ticket_no', width: 18 },
    { header: 'Deskripsi', key: 'description', width: 40 },
    { header: 'Task', key: 'task_type_name', width: 18 },
    { header: 'Prioritas', key: 'priority_name', width: 12 },
    { header: 'Status', key: 'status_name', width: 12 },
    { header: 'PIC', key: 'pic_name', width: 24 },
    { header: 'PIC NIK', key: 'pic_nik', width: 14 },
    { header: 'Pelapor', key: 'reporter_name', width: 24 },
    { header: 'Pelapor NIK', key: 'reporter_nik', width: 14 },
    { header: 'Warehouse', key: 'warehouse_name', width: 16 },
    { header: 'Area', key: 'area_name', width: 14 },
    { header: 'Dibuat', key: 'created_at', width: 20 },
    { header: 'Selesai', key: 'finish_time', width: 20 },
    { header: 'Durasi (dtk)', key: 'processing_seconds', width: 14 },
    { header: 'SLA', key: 'sla_status', width: 10 },
    { header: 'Qty', key: 'quantity', width: 10 },
    { header: 'Poin', key: 'points', width: 10 },
  ];
  if (det.rows.length) {
    ws2.addRows(det.rows.map((r) => ({
      ticket_no: r.ticket_no,
      description: r.description,
      task_type_name: r.task_type_name || '',
      priority_name: r.priority_name || '',
      status_name: r.status_name || '',
      pic_name: r.pic_name || '',
      pic_nik: r.pic_nik || '',
      reporter_name: r.reporter_name || '',
      reporter_nik: r.reporter_nik || '',
      warehouse_name: r.warehouse_name || '',
      area_name: r.area_name || '',
      created_at: r.created_at || '',
      finish_time: r.finish_time || '',
      processing_seconds: r.processing_seconds ?? '',
      sla_status: r.sla_status || '',
      quantity: r.quantity ?? '',
      points: r.points ?? '',
    })));
  } else {
    ws2.addRow({});
  }

  const buf = await wb.xlsx.writeBuffer();
  const filename = `laporan_${ts()}.xlsx`;

  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'EXPORT',
    entity: 'report_center',
    entityId: null,
    changes: { summary_rows: sum.rows.length, detail_rows: det.rows.length, filters: f },
    ip: user?.ip,
  });

  return { buffer: buf, filename, rows: det.rows.length };
}

export default { exportEntity, exportReport };
