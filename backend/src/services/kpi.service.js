/**
 * KPI ENGINE — TASK 003
 *
 * FACT → productivity_transactions → KPI → report/dashboard
 *
 * PRINCIPLE (KPI_DESIGN §1): KPI reads ONLY productivity_transactions.
 * It never computes points from tickets. Tickets are only read for
 * completion-rate / duration metrics (counts + averages, not points).
 *
 * Periods evaluated in WIB (Asia/Jakarta). DB stores UTC; we convert at
 * read time via SQLite `datetime(ts, '+7 hours')`.
 */
import { getDb, transaction } from '../config/database.js';
import kpiRepo from '../repositories/kpi.repository.js';

const WIB_OFFSET = "+7 hours";

/** Build WIB period key from a UTC timestamp string (uses period_date semantics). */
export function periodKeyFromTimestamp(ts, periodType) {
  const db = getDb();
  if (periodType === 'DAILY') return db.prepare(`SELECT strftime('%Y-%m-%d', '${ts}', '+7 hours') k`).get().k;
  if (periodType === 'WEEKLY') return db.prepare(`SELECT strftime('%Y-W%W', '${ts}', '+7 hours') k`).get().k;
  if (periodType === 'MONTHLY') return db.prepare(`SELECT strftime('%Y-%m', '${ts}', '+7 hours') k`).get().k;
  if (periodType === 'YEARLY') return db.prepare(`SELECT strftime('%Y', '${ts}', '+7 hours') k`).get().k;
  throw new Error('Unknown period_type ' + periodType);
}

/** Where-clause against productivity_transactions.period_date (WIB, already stored). */
export function periodWhere(col, periodType, periodKey) {
  if (periodType === 'DAILY') return `${col} = '${periodKey}'`;
  if (periodType === 'WEEKLY') return `strftime('%Y-W%W', ${col}) = '${periodKey}'`;
  if (periodType === 'MONTHLY') return `strftime('%Y-%m', ${col}) = '${periodKey}'`;
  if (periodType === 'YEARLY') return `strftime('%Y', ${col}) = '${periodKey}'`;
  return '1=0';
}

/** Aggregate raw facts for a user over a WIB period from productivity_transactions + tickets. */
export function gatherFacts(userId, periodType, periodKey) {
  const db = getDb();
  const txSql = `
    SELECT COALESCE(SUM(points_earned),0) AS points,
           COALESCE(SUM(quantity),0) AS quantity,
           COALESCE(SUM(CASE WHEN is_within_sla=1 THEN 1 ELSE 0 END),0) AS sla_met,
           COALESCE(SUM(CASE WHEN is_within_sla=0 THEN 1 ELSE 0 END),0) AS sla_missed,
           COUNT(*) AS tx_count
    FROM productivity_transactions
    WHERE user_id = ? AND is_void = 0 AND ${periodWhere('period_date', periodType, periodKey)}
  `;
  const tx = db.prepare(txSql).get(userId);

  const assignedSql = `SELECT COUNT(DISTINCT t.id) AS assigned FROM tickets t WHERE t.pic_id = ? AND ${periodWhere('date(start_time)', periodType, periodKey)}`;
  const completedSql = `SELECT COUNT(*) AS completed, COALESCE(AVG(CASE WHEN processing_seconds IS NOT NULL THEN processing_seconds END), NULL) AS avg_sec FROM tickets t WHERE t.pic_id = ? AND t.status_id = (SELECT id FROM master_status WHERE name='Done') AND ${periodWhere('date(finish_time)', periodType, periodKey)}`;
  const assigned = db.prepare(assignedSql).get(userId);
  const completed = db.prepare(completedSql).get(userId);

  return {
    points: Number(tx.points || 0),
    quantity: Number(tx.quantity || 0),
    slaMet: Number(tx.sla_met || 0),
    slaMissed: Number(tx.sla_missed || 0),
    txCount: Number(tx.tx_count || 0),
    assigned: Number(assigned.assigned || 0),
    completed: Number(completed.completed || 0),
    avgSeconds: completed.avg_sec == null ? null : Number(completed.avg_sec),
  };
}

/** Compute all metrics for a user in a period. Pure (no DB write). */
export function computeForUser(userId, periodType, periodKey) {
  const facts = gatherFacts(userId, periodType, periodKey);
  const metrics = {};

  const ptsRule = resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
  const achPts = (ptsRule && ptsRule.target_value && Number(ptsRule.target_value) > 0)
    ? round1((facts.points / Number(ptsRule.target_value)) * 100)
    : null;
  metrics.PRODUCTIVITY_POINTS = {
    actual: facts.points,
    target: ptsRule ? Number(ptsRule.target_value) : null,
    achievement: achPts,
    unit: 'POINTS',
  };

  const completionRate = facts.assigned > 0 ? (facts.completed / facts.assigned) * 100 : (facts.completed > 0 ? 100 : 0);
  metrics.COMPLETION_RATE = {
    actual: round1(completionRate),
    target: resolveTarget('COMPLETION_RATE', periodKey),
    achievement: resolveTarget('COMPLETION_RATE', periodKey) ? round1((completionRate / resolveTarget('COMPLETION_RATE', periodKey)) * 100) : null,
    unit: 'PERCENT',
  };

  const slaDen = facts.slaMet + facts.slaMissed;
  const slaAch = slaDen > 0 ? (facts.slaMet / slaDen) * 100 : (facts.completed > 0 && slaDen === 0 ? 100 : 0);
  metrics.SLA_ACHIEVEMENT = {
    actual: round1(slaAch),
    target: resolveTarget('SLA_ACHIEVEMENT', periodKey),
    achievement: resolveTarget('SLA_ACHIEVEMENT', periodKey) ? round1((slaAch / resolveTarget('SLA_ACHIEVEMENT', periodKey)) * 100) : null,
    unit: 'PERCENT',
  };

  metrics.AVERAGE_COMPLETION_TIME = {
    actual: facts.avgSeconds,
    target: resolveTarget('AVERAGE_COMPLETION_TIME', periodKey),
    achievement: null, // lower-is-better metric; no % achievement
    unit: 'SECONDS',
  };

  metrics.COMPLETED_TASKS = {
    actual: facts.completed,
    target: resolveTarget('COMPLETED_TASKS', periodKey),
    achievement: resolveTarget('COMPLETED_TASKS', periodKey) ? round1((facts.completed / resolveTarget('COMPLETED_TASKS', periodKey)) * 100) : null,
    unit: 'COUNT',
  };

  metrics.QUANTITY_COMPLETED = {
    actual: facts.quantity,
    target: resolveTarget('QUANTITY_COMPLETED', periodKey),
    achievement: resolveTarget('QUANTITY_COMPLETED', periodKey) ? round1((facts.quantity / resolveTarget('QUANTITY_COMPLETED', periodKey)) * 100) : null,
    unit: 'COUNT',
  };


  return { facts, metrics };
}

/** Resolve active KPI rule for a metric (latest active version, GLOBAL scope). */
export function resolveKpiRule(metric, periodKey, scope = 'GLOBAL', refId = null) {
  const db = getDb();
  const candidates = kpiRepo.listRules({ metric, scope, refId, activeOnly: true });
  if (candidates.length === 0 && scope !== 'GLOBAL') {
    return resolveKpiRule(metric, periodKey, 'GLOBAL', null);
  }
  if (candidates.length === 0) return null;
  const sorted = candidates.sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1));
  return sorted[0];
}

function resolveTarget(metric, periodKey) {
  const r = resolveKpiRule(metric, periodKey);
  return r && r.target_value != null ? Number(r.target_value) : null;
}

/** Team aggregation. Denominators recomputed, not averaged from user KPIs. */
export function computeTeam(periodType, periodKey) {
  const db = getDb();
  const pts = db.prepare(`SELECT COALESCE(SUM(points_earned),0) p, COALESCE(SUM(quantity),0) q FROM productivity_transactions WHERE is_void=0 AND ${periodWhere('period_date', periodType, periodKey)}`).get();
  const assigned = db.prepare(`SELECT COUNT(DISTINCT t.id) c FROM tickets t WHERE ${periodWhere('date(start_time)', periodType, periodKey)}`).get();
  const comp = db.prepare(`SELECT COUNT(*) c, COALESCE(AVG(CASE WHEN processing_seconds IS NOT NULL THEN processing_seconds END), NULL) a FROM tickets t WHERE t.status_id=(SELECT id FROM master_status WHERE name='Done') AND ${periodWhere('date(finish_time)', periodType, periodKey)}`).get();
  const sla = db.prepare(`SELECT COALESCE(SUM(CASE WHEN is_within_sla=1 THEN 1 ELSE 0 END),0) m, COALESCE(SUM(CASE WHEN is_within_sla=0 THEN 1 ELSE 0 END),0) x FROM productivity_transactions WHERE is_void=0 AND ${periodWhere('period_date', periodType, periodKey)}`).get();

  const completionRate = assigned.c > 0 ? (comp.c / assigned.c) * 100 : (comp.c > 0 ? 100 : 0);
  const slaDen = sla.m + sla.x;
  const slaAch = slaDen > 0 ? (sla.m / slaDen) * 100 : (comp.c > 0 && slaDen === 0 ? 100 : 0);

  return {
    totalProductivity: Number(pts.p || 0),
    totalQuantity: Number(pts.q || 0),
    totalCompleted: Number(comp.c || 0),
    completionRate: round1(completionRate),
    slaAchievement: round1(slaAch),
    averageCompletionTime: comp.a == null ? null : Number(comp.a),
    targetAchievement: (() => {
      const r = resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
      return r && r.target_value > 0 ? round1((Number(pts.p || 0) / Number(r.target_value)) * 100) : null;
    })(),
  };
}

/** Leaderboard for a period, ranked by metric (default PRODUCTIVITY_POINTS desc). */
export function rankPeriod(periodType, periodKey, metric = 'PRODUCTIVITY_POINTS', scope = 'GLOBAL', refId = null) {
  const db = getDb();
  // only users with activity in the period appear
  const sql = `
    SELECT u.id, u.full_name,
           COALESCE(SUM(pt.points_earned),0) AS points,
           COALESCE(SUM(pt.quantity),0) AS quantity,
           COALESCE(SUM(CASE WHEN pt.is_within_sla=1 THEN 1 ELSE 0 END),0) AS sla_met,
           COALESCE(SUM(CASE WHEN pt.is_within_sla=0 THEN 1 ELSE 0 END),0) AS sla_missed,
           COUNT(pt.id) AS tx_count
    FROM users u
    JOIN productivity_transactions pt ON pt.user_id = u.id
    WHERE pt.is_void = 0
      AND ${periodWhere('pt.period_date', periodType, periodKey)}
    GROUP BY u.id
    ORDER BY ${rankColumn(metric)} DESC
  `;
  const rows = db.prepare(sql).all();
  const slaDen = (r) => Number(r.sla_met) + Number(r.sla_missed);
  const ranked = rows.map((r, i) => {
    const slaAch = slaDen(r) > 0 ? (Number(r.sla_met) / slaDen(r)) * 100 : (Number(r.tx_count) > 0 ? 100 : 0);
    return {
      rank: i + 1,
      user_id: r.id,
      user_name: r.full_name,
      productivityPoints: Number(r.points),
      completedTasks: Number(r.tx_count),
      quantity: Number(r.quantity),
      achievement: (() => {
        const rule = resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
        return rule && rule.target_value > 0 ? round1((Number(r.points) / Number(rule.target_value)) * 100) : null;
      })(),
      slaAchievement: round1(slaAch),
      averageCompletionTime: null, // needs ticket join; acceptable limitation noted in docs
    };
  });
  return ranked;
}

function rankColumn(metric) {
  if (metric === 'COMPLETED_TASKS' || metric === 'QUANTITY_COMPLETED') return 'COALESCE(SUM(pt.quantity),0)';
  if (metric === 'SLA_ACHIEVEMENT') return 'COALESCE(SUM(pt.sla_met),0)';
  return 'COALESCE(SUM(pt.points_earned),0)'; // PRODUCTIVITY_POINTS default
}

/** Recalculate & persist KPI results from transactions (idempotent). */
export function recalculate(periodType = 'MONTHLY', periodKey = null) {
  const db = getDb();
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  if (!periodKey) {
    periodKey = periodKeyFromTimestamp(now, periodType);
  }
  const users = db.prepare('SELECT id FROM users WHERE is_active = 1').all();
  const run = transaction(() => {
    for (const { id } of users) {
      const { metrics } = computeForUser(id, periodType, periodKey);
      for (const [metric, m] of Object.entries(metrics)) {
        const rule = resolveKpiRule(metric, periodKey);
        kpiRepo.upsertResult({
          user_id: id,
          period_type: periodType,
          period_key: periodKey,
          metric,
          actual_value: m.actual,
          target_value_snapshot: m.target,
          achievement_value: m.actual != null && m.target && m.target > 0 ? round1((Number(m.actual) / Number(m.target)) * 100) : null,
          rule_id: rule ? rule.id : null,
          rule_version: rule ? rule.version : null,
          calculated_at: now,
        });
      }
    }
  });
  run();
  return { periodType, periodKey, users: users.length };
}

function round1(n) { return n == null ? null : Math.round(n * 10) / 10; }

export default {
  periodKeyFromTimestamp, resolveKpiRule, gatherFacts, computeForUser, computeTeam,
  rankPeriod, recalculate, periodWhere,
};
