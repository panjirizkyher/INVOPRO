/**
 * KPI repository — persistence for kpi_rules + kpi_results.
 * Layered: services call this, never touch db directly.
 */
import { getDb } from '../config/database.js';

export function listRules({ metric, scope, refId, activeOnly } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  if (metric) { where.push('metric = ?'); params.push(metric); }
  if (scope) { where.push('scope = ?'); params.push(scope); }
  if (refId != null) { where.push('ref_id = ?'); params.push(refId); }
  if (activeOnly) { where.push('is_active = 1'); }
  const sql = `SELECT * FROM kpi_rules ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY effective_from DESC`;
  return db.prepare(sql).all(...params);
}

export function getRule(id) {
  return getDb().prepare('SELECT * FROM kpi_rules WHERE id = ?').get(id);
}

/** Create a NEW version of a KPI rule (does not overwrite history). */
export function createRuleVersion(payload, actorId) {
  const db = getDb();
  // close previous active versions of same metric+scope+ref_id
  db.prepare(`UPDATE kpi_rules SET is_active = 0, effective_to = ?, updated_at = ? WHERE metric = ? AND scope = ? AND COALESCE(ref_id,0) = COALESCE(?,0) AND is_active = 1`)
    .run(payload.effective_from, new Date().toISOString().replace('T', ' ').slice(0, 19), payload.metric, payload.scope, payload.refId ?? null);

  const last = db.prepare(`SELECT COALESCE(MAX(version),0) v FROM kpi_rules WHERE metric = ? AND scope = ? AND COALESCE(ref_id,0) = COALESCE(?,0)`)
    .get(payload.metric, payload.scope, payload.refId ?? null);
  const version = (last.v || 0) + 1;

  const info = db.prepare(`INSERT INTO kpi_rules (name, code, metric, target_value, unit, period_type, scope, ref_id, effective_from, effective_to, is_active, version, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,NULL,1,?,?,?)`).run(
    payload.name, payload.code, payload.metric, payload.target_value ?? null, payload.unit ?? null,
    payload.period_type || 'MONTHLY', payload.scope || 'GLOBAL', payload.refId ?? null,
    payload.effective_from, version, actorId, new Date().toISOString().replace('T', ' ').slice(0, 19)
  );
  return getRule(info.lastInsertRowid);
}

export function updateRule(id, payload, actorId) {
  const db = getDb();
  db.prepare(`UPDATE kpi_rules SET target_value=?, unit=?, is_active=?, updated_by=?, updated_at=? WHERE id=?`)
    .run(payload.target_value ?? null, payload.unit ?? null, payload.is_active ?? 1, actorId, new Date().toISOString().replace('T', ' ').slice(0, 19), id);
  return getRule(id);
}

export function upsertResult(r) {
  const db = getDb();
  db.prepare(`INSERT INTO kpi_results (user_id, period_type, period_key, metric, actual_value, target_value_snapshot, achievement_value, rule_id, rule_version, calculated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, period_type, period_key, metric) DO UPDATE SET
      actual_value=excluded.actual_value, target_value_snapshot=excluded.target_value_snapshot,
      achievement_value=excluded.achievement_value, rule_id=excluded.rule_id, rule_version=excluded.rule_version,
      calculated_at=excluded.calculated_at`).run(
    r.user_id, r.period_type, r.period_key, r.metric, r.actual_value, r.target_value_snapshot,
    r.achievement_value, r.rule_id, r.rule_version, r.calculated_at
  );
}

export function getResult(userId, periodType, periodKey, metric) {
  return getDb().prepare('SELECT * FROM kpi_results WHERE user_id=? AND period_type=? AND period_key=? AND metric=?').get(userId, periodType, periodKey, metric);
}

export function listResults({ userId, periodType, periodKey, metric, page = 1, perPage = 25 } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  if (userId) { where.push('user_id = ?'); params.push(userId); }
  if (periodType) { where.push('period_type = ?'); params.push(periodType); }
  if (periodKey) { where.push('period_key = ?'); params.push(periodKey); }
  if (metric) { where.push('metric = ?'); params.push(metric); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM kpi_results ${clause}`).get(...params).c;
  const rows = db.prepare(`SELECT * FROM kpi_results ${clause} ORDER BY period_key DESC, metric LIMIT ? OFFSET ?`)
    .all(...params, perPage, (page - 1) * perPage);
  return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
}

export default { listRules, getRule, createRuleVersion, updateRule, upsertResult, getResult, listResults };
