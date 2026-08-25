/**
 * KPI ENGINE — TASK 003
 *
 * FACT → productivity_transactions → KPI → report/dashboard
 *
 * PRINCIPLE (KPI_DESIGN §1): KPI reads ONLY productivity_transactions.
 * It never computes points from tickets. Tickets are only read for
 * completion-rate / duration metrics (counts + averages, not points).
 *
 * 005G part 2: ported to async DB adapter. Period keys are computed in JS
 * (driver-agnostic) — no SQLite-only strftime()/date() in the SQL path.
 */
import { getDb, transaction } from '../config/database.js';
import kpiRepo from '../repositories/kpi.repository.js';
import { insertAudit } from '../repositories/audit.repository.js';
import { ValidationError } from '../utils/errors.js';

const WIB_OFFSET_HOURS = 7;

/** Convert a UTC timestamp string to a JS Date shifted to WIB for period math. */
function wibDate(ts) {
  // ts is produced by nowIso() = UTC 'YYYY-MM-DD HH:MM:SS' (no TZ marker).
  // Parse it as UTC explicitly so the result is timezone-independent.
  const s = String(ts).includes('T') ? ts : ts.replace(' ', 'T');
  const d = new Date(s.endsWith('Z') ? s : s + 'Z');
  if (isNaN(d.getTime())) return new Date();
  // shift the instant by +7h, then treat the resulting calendar fields as UTC
  // so the WIB date is timezone-independent (no double local-shift).
  return new Date(d.getTime() + WIB_OFFSET_HOURS * 3600 * 1000);
}

const ymd = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

/** Build WIB period key from a UTC timestamp string (period_date is stored as 'YYYY-MM-DD' WIB). */
export function periodKeyFromTimestamp(ts, periodType) {
  const d = wibDate(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  if (periodType === 'DAILY') return `${y}-${m}-${day}`;
  if (periodType === 'WEEKLY') {
    // ISO week (resmi, konsisten dgn periodWhere): week 1 = minggu yang
    // mengandung 4 Jan. Formula 1-Jan lama salah di boundary (16 Aug 2026
    // menghasilkan W34 padahal W33) -> transaksi Minggu tidak terhitung.
    const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const jan4Monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000);
    const week = Math.floor((d.getTime() - jan4Monday.getTime()) / (7 * 86400000)) + 1;
    return `${y}-W${String(week).padStart(2, '0')}`;
  }
  if (periodType === 'MONTHLY') return `${y}-${m}`;
  if (periodType === 'YEARLY') return `${y}`;
  throw new Error('Unknown period_type ' + periodType);
}

/** Return a SQL predicate restricting `col` to the WIB period. Driver-agnostic (substr/LIKE/range). */
export function periodWhere(col, periodType, periodKey) {
  if (periodType === 'DAILY') return `${col} = '${periodKey}'`;
  if (periodType === 'MONTHLY') return `substr(${col},1,7) = '${periodKey}'`;
  if (periodType === 'YEARLY') return `substr(${col},1,4) = '${periodKey}'`;
  if (periodType === 'WEEKLY') {
    // convert 'YYYY-Www' to start/end date range (WIB dates)
    const [yy, ww] = periodKey.split('-W');
    const jan4 = new Date(Date.UTC(Number(yy), 0, 4));
    const start = new Date(jan4.getTime() + (Number(ww) - 1) * 7 * 86400000);
    // back up to Monday
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const end = new Date(start.getTime() + 6 * 86400000);
    return `${col} >= '${ymd(start)}' AND ${col} <= '${ymd(end)}'`;
  }
  return '1=0';
}

/** Aggregate raw facts for a user over a WIB period from productivity_transactions + tickets. */
export async function gatherFacts(userId, periodType, periodKey) {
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
  const tx = await db.get(txSql, [userId]);

  const assignedSql = `SELECT COUNT(DISTINCT t.id) AS assigned FROM tickets t WHERE t.pic_id = ? AND ${periodWhere('substr(t.start_time,1,10)', periodType, periodKey)}`;
  const completedSql = `SELECT COUNT(*) AS completed, COALESCE(AVG(CASE WHEN processing_seconds IS NOT NULL THEN processing_seconds END), NULL) AS avg_sec FROM tickets t WHERE t.pic_id = ? AND t.status_id = (SELECT id FROM master_status WHERE name='Done') AND ${periodWhere('substr(t.finish_time,1,10)', periodType, periodKey)}`;
  const assigned = await db.get(assignedSql, [userId]);
  const completed = await db.get(completedSql, [userId]);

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
export async function computeForUser(userId, periodType, periodKey) {
  const facts = await gatherFacts(userId, periodType, periodKey);
  const metrics = {};

  const ptsRule = await resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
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
  const crTarget = await resolveTarget('COMPLETION_RATE', periodKey);
  metrics.COMPLETION_RATE = {
    actual: round1(completionRate),
    target: crTarget,
    achievement: crTarget ? round1((completionRate / crTarget) * 100) : null,
    unit: 'PERCENT',
  };

  const slaDen = facts.slaMet + facts.slaMissed;
  const slaAch = slaDen > 0 ? (facts.slaMet / slaDen) * 100 : (facts.completed > 0 && slaDen === 0 ? 100 : 0);
  const slaTarget = await resolveTarget('SLA_ACHIEVEMENT', periodKey);
  metrics.SLA_ACHIEVEMENT = {
    actual: round1(slaAch),
    target: slaTarget,
    achievement: slaTarget ? round1((slaAch / slaTarget) * 100) : null,
    unit: 'PERCENT',
  };

  metrics.AVERAGE_COMPLETION_TIME = {
    actual: facts.avgSeconds,
    target: await resolveTarget('AVERAGE_COMPLETION_TIME', periodKey),
    achievement: null,
    unit: 'SECONDS',
  };

  const completedTarget = await resolveTarget('COMPLETED_TASKS', periodKey);
  metrics.COMPLETED_TASKS = {
    actual: facts.completed,
    target: completedTarget,
    achievement: completedTarget ? round1((facts.completed / completedTarget) * 100) : null,
    unit: 'COUNT',
  };

  const qtyTarget = await resolveTarget('QUANTITY_COMPLETED', periodKey);
  metrics.QUANTITY_COMPLETED = {
    actual: facts.quantity,
    target: qtyTarget,
    achievement: qtyTarget ? round1((facts.quantity / qtyTarget) * 100) : null,
    unit: 'COUNT',
  };

  return { facts, metrics };
}

/** Resolve active KPI rule for a metric (latest active version, GLOBAL scope). */
export async function resolveKpiRule(metric, periodKey, scope = 'GLOBAL', refId = null) {
  const candidates = await kpiRepo.listRules({ metric, scope, refId, activeOnly: true });
  if (candidates.length === 0 && scope !== 'GLOBAL') {
    return resolveKpiRule(metric, periodKey, 'GLOBAL', null);
  }
  if (candidates.length === 0) return null;
  // Deterministic: latest effective_from wins; tie-break by newest id (version).
  const sorted = candidates.sort((a, b) =>
    a.effective_from < b.effective_from ? 1 : a.effective_from > b.effective_from ? -1 : (a.id < b.id ? 1 : -1));
  return sorted[0];
}

async function resolveTarget(metric, periodKey) {
  const r = await resolveKpiRule(metric, periodKey);
  return r && r.target_value != null ? Number(r.target_value) : null;
}

/** Team aggregation. Denominators recomputed, not averaged from user KPIs. */
export async function computeTeam(periodType, periodKey) {
  const db = getDb();
  const pts = (await db.get(`SELECT COALESCE(SUM(points_earned),0) p, COALESCE(SUM(quantity),0) q FROM productivity_transactions WHERE is_void=0 AND ${periodWhere('period_date', periodType, periodKey)}`));
  const assigned = (await db.get(`SELECT COUNT(DISTINCT t.id) c FROM tickets t WHERE ${periodWhere('substr(t.start_time,1,10)', periodType, periodKey)}`));
  const comp = (await db.get(`SELECT COUNT(*) c, COALESCE(AVG(CASE WHEN processing_seconds IS NOT NULL THEN processing_seconds END), NULL) a FROM tickets t WHERE t.status_id=(SELECT id FROM master_status WHERE name='Done') AND ${periodWhere('substr(t.finish_time,1,10)', periodType, periodKey)}`));
  const sla = (await db.get(`SELECT COALESCE(SUM(CASE WHEN is_within_sla=1 THEN 1 ELSE 0 END),0) m, COALESCE(SUM(CASE WHEN is_within_sla=0 THEN 1 ELSE 0 END),0) x FROM productivity_transactions WHERE is_void=0 AND ${periodWhere('period_date', periodType, periodKey)}`));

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
    targetAchievement: (async () => {
      const r = await resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
      return r && r.target_value > 0 ? round1((Number(pts.p || 0) / Number(r.target_value)) * 100) : null;
    })(),
  };
}

/** Leaderboard for a period, ranked by metric (default PRODUCTIVITY_POINTS desc). */
export async function rankPeriod(periodType, periodKey, metric = 'PRODUCTIVITY_POINTS', scope = 'GLOBAL', refId = null) {
  const db = getDb();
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
      AND u.is_active = 1
      AND ${periodWhere('pt.period_date', periodType, periodKey)}
    GROUP BY u.id
    ORDER BY ${rankColumn(metric)} DESC
  `;
  const rows = await db.all(sql);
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
      achievement: (async () => {
        const rule = await resolveKpiRule('PRODUCTIVITY_POINTS', periodKey);
        return rule && rule.target_value > 0 ? round1((Number(r.points) / Number(rule.target_value)) * 100) : null;
      })(),
      slaAchievement: round1(slaAch),
      averageCompletionTime: null,
    };
  });
  return ranked;
}

function rankColumn(metric) {
  if (metric === 'COMPLETED_TASKS' || metric === 'QUANTITY_COMPLETED') return 'COALESCE(SUM(pt.quantity),0)';
  if (metric === 'SLA_ACHIEVEMENT') return 'COALESCE(SUM(pt.sla_met),0)';
  return 'COALESCE(SUM(pt.points_earned),0)';
}

/** Recalculate & persist KPI results from transactions (idempotent). */
export async function recalculate(periodType = 'MONTHLY', periodKey = null) {
  const db = getDb();
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  if (!periodKey) {
    periodKey = periodKeyFromTimestamp(now, periodType);
  }
  const users = await db.all('SELECT id FROM users WHERE is_active = 1');
  await transaction(async () => {
    for (const { id } of users) {
      const { metrics } = await computeForUser(id, periodType, periodKey);
      for (const [metric, m] of Object.entries(metrics)) {
        const rule = await resolveKpiRule(metric, periodKey);
        await kpiRepo.upsertResult({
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
  return { periodType, periodKey, users: users.length };
}

function round1(n) { return n == null ? null : Math.round(n * 10) / 10; }

// TARGET KPI CONFIGURATION (PRD): batch update target_value per metric.
// Each save creates a NEW active rule version (history preserved; old version
// auto-deactivated). body: { METRIC: number, ... }.
const TARGETABLE_METRICS = [
  'PRODUCTIVITY_POINTS', 'COMPLETION_RATE', 'SLA_ACHIEVEMENT',
  'AVERAGE_COMPLETION_TIME', 'COMPLETED_TASKS', 'QUANTITY_COMPLETED',
];

export async function updateTargets(body, user) {
  const updates = [];
  for (const metric of TARGETABLE_METRICS) {
    const raw = body[metric];
    if (raw === undefined || raw === null || raw === '') continue;
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0) {
      throw new ValidationError(`Target ${metric} harus angka positif.`);
    }
    const rule = await kpiRepo.createRuleVersion({
      name: `Target ${metric}`,
      code: metric,
      metric,
      target_value: val,
      unit: metric === 'AVERAGE_COMPLETION_TIME' ? 'SECONDS'
        : metric === 'PRODUCTIVITY_POINTS' ? 'POINTS'
        : metric === 'QUANTITY_COMPLETED' ? 'COUNT' : 'PERCENT',
      period_type: 'MONTHLY',
      scope: 'GLOBAL',
      effective_from: new Date().toISOString().slice(0, 10),
    }, user?.id);
    updates.push({ metric, target_value: val, rule_id: rule.id, version: rule.version });
  }
  await insertAudit({
    userId: user?.id ?? null,
    action: 'KPI_TARGETS_UPDATED',
    entity: 'kpi_rules',
    entityId: null,
    changes: updates,
    ip: user?.ip,
  });
  return { updated: updates };
}

export default {
  periodKeyFromTimestamp, resolveKpiRule, gatherFacts, computeForUser, computeTeam,
  rankPeriod, recalculate, periodWhere, updateTargets,
};
