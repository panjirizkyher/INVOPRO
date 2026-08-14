/**
 * TASK 005C — DAILY REPORT import module.
 * Columns: date, report_type, qty, unit, location, note
 * Writes to daily_reports (report_type resolved from master_report_types by name).
 *
 * 005G part 2: ported to async DB adapter.
 */
export async function validateDailyReportRow(data, { rowNumber, getDb }) {
  const errors = [];
  const date = (data.date || '').trim();
  const reportType = (data.report_type || '').trim();
  const qtyRaw = (data.qty || '').trim();

  if (!date) errors.push({ field: 'date', code: 'REQUIRED', message: 'date wajib diisi', value: date });
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push({ field: 'date', code: 'BAD_DATE', message: 'Format date harus YYYY-MM-DD', value: date });

  if (!reportType) errors.push({ field: 'report_type', code: 'REQUIRED', message: 'report_type wajib diisi', value: reportType });
  else {
    const rt = await getDb().get('SELECT id FROM master_report_types WHERE name = ?', [reportType]);
    if (!rt) errors.push({ field: 'report_type', code: 'FK_INVALID', message: `Report type tidak ditemukan: ${reportType}`, value: reportType });
  }

  const qty = Number(qtyRaw);
  if (qtyRaw === '' || Number.isNaN(qty)) errors.push({ field: 'qty', code: 'BAD_NUMBER', message: 'qty harus angka', value: qtyRaw });
  else if (qty < 0) errors.push({ field: 'qty', code: 'BAD_RANGE', message: 'qty tidak boleh negatif', value: qtyRaw });

  return { ok: errors.length === 0, errors };
}

export async function applyDailyReportRow(data, { getDb, nowIso }) {
  const reportType = (data.report_type || '').trim();
  const rt = await getDb().get('SELECT id FROM master_report_types WHERE name = ?', [reportType]);
  if (!rt) throw new Error(`Report type tidak ditemukan: ${reportType}`);
  return getDb()
    .insert(`INSERT INTO daily_reports (user_id, report_type_id, date, qty, unit, location, note, created_at)
              VALUES (?,?,?,?,?,?,?,?)`,
      [
        (data.user_id != null ? data.user_id : null),
        rt.id,
        (data.date || '').trim(),
        Number(data.qty),
        (data.unit || '').trim(),
        (data.location || '').trim(),
        (data.note || '').trim(),
        nowIso(),
      ]);
}
