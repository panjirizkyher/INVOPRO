/**
 * TASK 005C — CYCLE COUNT import module.
 * Columns: date, task_type, bin_code, qty, unit, user (email)
 * Writes to productivity_transactions (source_type='IMPORT'). Points come from the
 * active productivity rule for the task type (snapshotted) — never hardcoded.
 */
export function validateCycleCountRow(data, { rowNumber, getDb }) {
  const errors = [];
  const date = (data.date || '').trim();
  const taskType = (data.task_type || '').trim();
  const binCode = (data.bin_code || '').trim();
  const userEmail = (data.user || '').trim();
  const qtyRaw = (data.qty || '').trim();

  if (!date) errors.push({ field: 'date', code: 'REQUIRED', message: 'date wajib diisi', value: date });
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push({ field: 'date', code: 'BAD_DATE', message: 'Format date harus YYYY-MM-DD', value: date });

  if (!taskType) errors.push({ field: 'task_type', code: 'REQUIRED', message: 'task_type wajib diisi', value: taskType });
  else {
    const tt = getDb().prepare('SELECT id FROM master_task_types WHERE name = ?').get(taskType);
    if (!tt) errors.push({ field: 'task_type', code: 'FK_INVALID', message: `Task type tidak ditemukan: ${taskType}`, value: taskType });
  }

  if (!binCode) errors.push({ field: 'bin_code', code: 'REQUIRED', message: 'bin_code wajib diisi', value: binCode });

  if (!userEmail) errors.push({ field: 'user', code: 'REQUIRED', message: 'user (email) wajib diisi', value: userEmail });
  else {
    const u = getDb().prepare('SELECT id FROM users WHERE email = ?').get(userEmail);
    if (!u) errors.push({ field: 'user', code: 'FK_INVALID', message: `User tidak ditemukan: ${userEmail}`, value: userEmail });
  }

  const qty = Number(qtyRaw);
  if (qtyRaw === '' || Number.isNaN(qty)) errors.push({ field: 'qty', code: 'BAD_NUMBER', message: 'qty harus angka', value: qtyRaw });
  else if (qty < 0) errors.push({ field: 'qty', code: 'BAD_RANGE', message: 'qty tidak boleh negatif', value: qtyRaw });

  return { ok: errors.length === 0, errors };
}

export function applyCycleCountRow(data, { getDb, nowIso }) {
  const taskType = (data.task_type || '').trim();
  const tt = getDb().prepare('SELECT id FROM master_task_types WHERE name = ?').get(taskType);
  if (!tt) throw new Error(`Task type tidak ditemukan: ${taskType}`);
  const userEmail = (data.user || '').trim();
  const u = getDb().prepare('SELECT id FROM users WHERE email = ?').get(userEmail);
  if (!u) throw new Error(`User tidak ditemukan: ${userEmail}`);
  const binCode = (data.bin_code || '').trim();

  // resolve active productivity rule for task type (snapshot points)
  const rule = getDb()
    .prepare('SELECT * FROM productivity_rules WHERE task_type_id = ? AND is_active = 1 ORDER BY effective_from DESC LIMIT 1')
    .get(tt.id) || getDb().prepare('SELECT * FROM productivity_rules WHERE task_type_id IS NULL AND is_active = 1 ORDER BY effective_from DESC LIMIT 1').get();
  const qty = Number(data.qty);
  const pointsPerUnit = rule ? rule.points_per_unit || 0 : 0;
  const base = rule ? rule.base_points || 0 : 0;
  const points = base + pointsPerUnit * qty; // centi-points

  const periodDate = (data.date || '').trim();
  return getDb()
    .prepare(`INSERT INTO productivity_transactions
      (user_id, source_type, source_id, ticket_id, task_type_id, quantity, unit, rule_id, rule_version,
       points_per_unit_snapshot, base_points_snapshot, points_earned, period_date, calculated_at, is_void)
      VALUES (?, 'IMPORT', 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`)
    .run(
      u.id, tt.id, qty, (data.unit || '').trim(),
      rule ? rule.id : null, rule ? rule.version : null,
      pointsPerUnit, base, points, periodDate, nowIso(),
    );
}
