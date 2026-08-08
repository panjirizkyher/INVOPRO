/**
 * Productivity data access. All productivity SQL lives here.
 * Centi-points: 1.00 point == 100 stored int. Avoids float drift.
 */
import { getDb, nowIso } from '../config/database.js';

const TT_SELECT = `
  SELECT t.*, m.code AS task_code, m.default_unit, m.requires_quantity,
         m.allows_custom_name, m.category AS task_category
    FROM master_task_types m
    JOIN tickets t ON t.task_type_id = m.id
   WHERE t.id = ?
`;

export function findTaskTypeMeta(taskTypeId) {
  return getDb().prepare('SELECT id, code, name, category, default_unit, requires_quantity, allows_custom_name FROM master_task_types WHERE id = ?').get(taskTypeId);
}

export function findRuleById(id) {
  return getDb().prepare('SELECT * FROM productivity_rules WHERE id = ?').get(id);
}

/**
 * Resolve the rule effective at completion time `completedAt` (ISO UTC),
 * matching task_type_id (or global when task_type_id IS NULL), active,
 * and effective_from <= completedAt < effective_to (or effective_to NULL).
 * Priority: task-type-specific first, then global.
 */
export function resolveRule(taskTypeId, completedAt) {
  const row = getDb()
    .prepare(
      `SELECT * FROM productivity_rules
        WHERE task_type_id = ?
          AND is_active = 1
          AND effective_from <= ?
          AND (effective_to IS NULL OR effective_to > ?)
        ORDER BY version DESC LIMIT 1`
    )
    .get(taskTypeId, completedAt, completedAt);
  if (row) return row;

  // fallback to global rule (task_type_id IS NULL)
  return getDb()
    .prepare(
      `SELECT * FROM productivity_rules
        WHERE task_type_id IS NULL
          AND is_active = 1
          AND effective_from <= ?
          AND (effective_to IS NULL OR effective_to > ?)
        ORDER BY version DESC LIMIT 1`
    )
    .get(completedAt, completedAt);
}

export function listRules({ includeInactive = false } = {}) {
  return getDb()
    .prepare(
      `SELECT r.*, m.name AS task_type_name
         FROM productivity_rules r
         LEFT JOIN master_task_types m ON m.id = r.task_type_id
        WHERE (? = 1 OR r.is_active = 1)
        ORDER BY r.task_type_id IS NULL, r.task_type_id, r.effective_from DESC`
    )
    .all(includeInactive ? 1 : 0);
}

export function findLatestRule(taskTypeId) {
  return getDb()
    .prepare('SELECT MAX(version) AS v, COUNT(*) AS c FROM productivity_rules WHERE task_type_id IS NULL OR task_type_id = ?')
    .get(taskTypeId);
}

export function insertRule(data) {
  const info = getDb()
    .prepare(
      `INSERT INTO productivity_rules
        (name, task_type_id, unit, points_per_unit, base_points, min_points, max_points,
         priority_multiplier, sla_bonus_percent, sla_penalty_percent, effective_from, effective_to,
         version, is_active, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      data.name,
      data.task_type_id ?? null,
      data.unit ?? null,
      data.points_per_unit ?? 0,
      data.base_points ?? 0,
      data.min_points ?? null,
      data.max_points ?? null,
      data.priority_multiplier ?? null,
      data.sla_bonus_percent ?? 0,
      data.sla_penalty_percent ?? 0,
      data.effective_from,
      data.effective_to ?? null,
      data.version ?? 1,
      data.is_active ? 1 : 0,
      data.created_by ?? null
    );
  return findRuleById(Number(info.lastInsertRowid));
}

/** Close an existing version by setting effective_to just before the new version starts. */
export function closeRule(ruleId, effectiveTo) {
  getDb()
    .prepare('UPDATE productivity_rules SET effective_to = ?, is_active = 0 WHERE id = ?')
    .run(effectiveTo, ruleId);
}

export function setActive(ruleId, isActive) {
  getDb().prepare('UPDATE productivity_rules SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, ruleId);
}

/**
 * Idempotent insert: one active transaction per (source_type, source_id).
 * The UNIQUE(source_type, source_id, is_void) constraint backs this.
 * Returns { inserted, transaction }.
 */
export function insertTransaction(data) {
  const db = getDb();
  try {
    const info = db
      .prepare(
        `INSERT INTO productivity_transactions
          (user_id, source_type, source_id, ticket_id, task_type_id, warehouse_id, area_id,
           priority_id, quantity, unit, rule_id, rule_version, points_per_unit_snapshot,
           base_points_snapshot, priority_multiplier_applied, sla_adjustment_percent,
           points_earned, calculation_note, work_started_at, work_completed_at,
           duration_seconds, is_within_sla, period_date)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        data.user_id,
        data.source_type,
        data.source_id,
        data.ticket_id ?? null,
        data.task_type_id ?? null,
        data.warehouse_id ?? null,
        data.area_id ?? null,
        data.priority_id ?? null,
        data.quantity ?? null,
        data.unit ?? null,
        data.rule_id,
        data.rule_version ?? null,
        data.points_per_unit_snapshot ?? null,
        data.base_points_snapshot ?? null,
        data.priority_multiplier_applied ?? 100,
        data.sla_adjustment_percent ?? 0,
        data.points_earned,
        data.calculation_note ?? null,
        data.work_started_at ?? null,
        data.work_completed_at ?? null,
        data.duration_seconds ?? null,
        data.is_within_sla ?? null,
        data.period_date ?? null
      );
    return { inserted: true, transaction: findTransactionById(Number(info.lastInsertRowid)) };
  } catch (err) {
    if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      const existing = getDb()
        .prepare('SELECT * FROM productivity_transactions WHERE source_type = ? AND source_id = ? AND is_void = 0')
        .get(data.source_type, data.source_id);
      return { inserted: false, transaction: existing };
    }
    throw err;
  }
}

export function findTransactionById(id) {
  return getDb().prepare('SELECT * FROM productivity_transactions WHERE id = ?').get(id);
}

export function findActiveBySource(sourceType, sourceId) {
  return getDb()
    .prepare('SELECT * FROM productivity_transactions WHERE source_type = ? AND source_id = ? AND is_void = 0')
    .get(sourceType, sourceId);
}

export function listTransactions({ userId = null, page = 1, perPage = 50, period = null } = {}) {
  const where = [];
  const params = [];
  if (userId !== null) {
    where.push('t.user_id = ?');
    params.push(userId);
  }
  if (period) {
    where.push('t.period_date = ?');
    params.push(period);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = getDb()
    .prepare(
      `SELECT t.*, u.full_name AS user_name, m.name AS task_type_name
         FROM productivity_transactions t
         LEFT JOIN users u ON u.id = t.user_id
         LEFT JOIN master_task_types m ON m.id = t.task_type_id
        ${clause}
        ORDER BY t.work_completed_at DESC, t.id DESC
        LIMIT ? OFFSET ?`
    )
    .all(...params, perPage, (page - 1) * perPage);
  const total = getDb()
    .prepare(`SELECT COUNT(*) AS c FROM productivity_transactions t ${clause}`)
    .get(...params).c;
  return { rows, total };
}

export function getById(id) {
  return getDb()
    .prepare(
      `SELECT t.*, u.full_name AS user_name, m.name AS task_type_name, r.name AS rule_name
         FROM productivity_transactions t
         LEFT JOIN users u ON u.id = t.user_id
         LEFT JOIN master_task_types m ON m.id = t.task_type_id
         LEFT JOIN productivity_rules r ON r.id = t.rule_id
        WHERE t.id = ?`
    )
    .get(id);
}

/** Total earned points (in centi-points) for a user/period, not voided. */
export function sumPoints({ userId = null, period = null } = {}) {
  const where = ['t.is_void = 0'];
  const params = [];
  if (userId !== null) {
    where.push('t.user_id = ?');
    params.push(userId);
  }
  if (period) {
    where.push('t.period_date = ?');
    params.push(period);
  }
  const row = getDb()
    .prepare(`SELECT COALESCE(SUM(t.points_earned),0) AS total FROM productivity_transactions t WHERE ${where.join(' AND ')}`)
    .get(...params);
  return row.total;
}

export default {
  findTaskTypeMeta, findRuleById, resolveRule, listRules, findLatestRule,
  insertRule, closeRule, setActive, insertTransaction, findTransactionById,
  findActiveBySource, listTransactions, getById, sumPoints,
};
