/**
 * KPI repository — persistence for kpi_rules + kpi_results.
 * Layered: services call this, never touch db directly.
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb, nowIso } from '../config/database.js';

export async function listRules({ metric, scope, refId, activeOnly } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  if (metric) { where.push('metric = ?'); params.push(metric); }
  if (scope) { where.push('scope = ?'); params.push(scope); }
  if (refId != null) { where.push('ref_id = ?'); params.push(refId); }
  if (activeOnly) { where.push('is_active = 1'); }
  const sql = `SELECT * FROM kpi_rules ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY effective_from DESC`;
  return db.all(sql, params);
}

export async function getRule(id) {
  return getDb().get('SELECT * FROM kpi_rules WHERE id = ?', [id]);
}

/** Create a NEW version of a KPI rule (does not overwrite history). */
export async function createRuleVersion(payload, actorId) {
  const db = getDb();
  const ts = nowIso();
  // close previous active versions of same metric+scope+ref_id
  await db.run(`UPDATE kpi_rules SET is_active = 0, effective_to = ?, updated_at = ? WHERE metric = ? AND scope = ? AND COALESCE(ref_id,0) = COALESCE(?,0) AND is_active = 1`,
    [payload.effective_from, ts, payload.metric, payload.scope, payload.refId ?? null]);

  const last = await db.get(`SELECT COALESCE(MAX(version),0) v FROM kpi_rules WHERE metric = ? AND scope = ? AND COALESCE(ref_id,0) = COALESCE(?,0)`,
    [payload.metric, payload.scope, payload.refId ?? null]);
  const version = (last.v || 0) + 1;

  const id = await db.insert(`INSERT INTO kpi_rules (name, code, metric, target_value, unit, period_type, scope, ref_id, effective_from, effective_to, is_active, version, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,NULL,1,?,?,?)`,
    [payload.name, payload.code, payload.metric, payload.target_value ?? null, payload.unit ?? null,
    payload.period_type || 'MONTHLY', payload.scope || 'GLOBAL', payload.refId ?? null,
    payload.effective_from, version, actorId, ts]
  );
  return getRule(Number(id));
}

export async function updateRule(id, payload, actorId) {
  const db = getDb();
  await db.run(`UPDATE kpi_rules SET target_value=?, unit=?, is_active=?, updated_by=?, updated_at=? WHERE id=?`,
    [payload.target_value ?? null, payload.unit ?? null, payload.is_active ?? 1, actorId, nowIso(), id]);
  return getRule(Number(id));
}

export async function upsertResult(r) {
  await getDb().run(`INSERT INTO kpi_results (user_id, period_type, period_key, metric, actual_value, target_value_snapshot, achievement_value, rule_id, rule_version, calculated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, period_type, period_key, metric) DO UPDATE SET
      actual_value=excluded.actual_value, target_value_snapshot=excluded.target_value_snapshot,
      achievement_value=excluded.achievement_value, rule_id=excluded.rule_id, rule_version=excluded.rule_version,
      calculated_at=excluded.calculated_at`,
    [r.user_id, r.period_type, r.period_key, r.metric, r.actual_value, r.target_value_snapshot,
    r.achievement_value, r.rule_id, r.rule_version, r.calculated_at]
  );
}

export async function getResult(userId, periodType, periodKey, metric) {
  return getDb().get('SELECT * FROM kpi_results WHERE user_id=? AND period_type=? AND period_key=? AND metric=?', [userId, periodType, periodKey, metric]);
}

export async function listResults({ userId, periodType, periodKey, metric, page = 1, perPage = 25 } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  if (userId) { where.push('user_id = ?'); params.push(userId); }
  if (periodType) { where.push('period_type = ?'); params.push(periodType); }
  if (periodKey) { where.push('period_key = ?'); params.push(periodKey); }
  if (metric) { where.push('metric = ?'); params.push(metric); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (await db.get(`SELECT COUNT(*) c FROM kpi_results ${clause}`, params)).c;
  const rows = await db.all(`SELECT * FROM kpi_results ${clause} ORDER BY period_key DESC, metric LIMIT ? OFFSET ?`,
    [...params, perPage, (page - 1) * perPage]);
  return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
}

export default { listRules, getRule, createRuleVersion, updateRule, upsertResult, getResult, listResults };
