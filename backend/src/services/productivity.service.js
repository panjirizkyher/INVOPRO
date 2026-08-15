/**
 * Productivity Engine — TASK 002 (PRD §33, §42).
 *
 * Operational fact (ticket) -> productivity rule -> productivity transaction.
 * SERVER-SIDE calculation only. Never trusts points from the client.
 *
 * 005G part 2: ported to async DB adapter. Period filters computed in JS
 * (driver-agnostic — no SQLite-only date()/strftime() in SQL path).
 */
import ticketRepo from '../repositories/ticket.repository.js';
import masterRepo from '../repositories/masterdata.repository.js';
import prodRepo from '../repositories/productivity.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import { getDb } from '../config/database.js';
import { computeCentiPoints, toDisplayPoints } from '../domain/points.js';
import { NotFoundError, ConflictError, ValidationError, BusinessRuleError } from '../utils/errors.js';

const PRIORITY_NAME = { 1: 'LOW', 2: 'MEDIUM', 3: 'HIGH', 4: 'CRITICAL' };

/**
 * Resolve the active rule for a task type at a given completion time.
 * Throws PRODUCTIVITY_RULE_NOT_FOUND if none applies (TASK 002 §14).
 */
export async function resolveActiveRule(taskTypeId, completedAt) {
  const rule = await prodRepo.resolveRule(taskTypeId, completedAt);
  if (!rule) {
    throw new BusinessRuleError(
      'Tidak ada aturan produktivitas yang berlaku untuk pekerjaan ini.',
      { code: 'PRODUCTIVITY_RULE_NOT_FOUND', task_type_id: taskTypeId }
    );
  }
  return rule;
}

/**
 * Determine SLA outcome from duration vs sla target (minutes).
 * Returns { isWithinSla, adjustmentPercent }.
 */
export function calculateSlaAdjustment({ slaMinutes, durationSeconds, rule }) {
  if (!slaMinutes || slaMinutes <= 0 || durationSeconds == null) {
    return { isWithinSla: null, adjustmentPercent: 0 };
  }
  const within = durationSeconds <= slaMinutes * 60;
  const pct = within ? Number(rule.sla_bonus_percent || 0) : Number(rule.sla_penalty_percent || 0);
  return { isWithinSla: within, adjustmentPercent: pct };
}

/** Build the human-readable calculation note (PRD §42 auditability). */
function buildNote({ rule, quantity, unit, basePoints, pointsPerUnit, prioMult, slaPct, earnedCenti }) {
  const q = quantity ?? 0;
  const parts = [];
  parts.push(`(${basePoints} + ${q} ${unit || ''} × ${pointsPerUnit})`.trim());
  parts.push(`× ${(prioMult / 100).toFixed(2)} (priority)`);
  if (slaPct !== 0) parts.push(`× ${(1 + slaPct / 100).toFixed(2)} (SLA ${slaPct > 0 ? 'bonus' : 'penalty'})`);
  return `${parts.join(' ')} = ${toDisplayPoints(earnedCenti)} point`;
}

/**
 * Calculate (do not persist) the productivity for a completed ticket.
 * Pure function over provided inputs — used by tests and by createForTicket.
 */
export function calculateProductivity({ rule, quantity, priorityId, durationSeconds, slaMinutes, completedAt }) {
  const prioName = PRIORITY_NAME[priorityId] || 'MEDIUM';
  let prioMult = 100;
  try {
    const map = rule.priority_multiplier ? JSON.parse(rule.priority_multiplier) : {};
    prioMult = map[prioName] ?? 100;
  } catch {
    prioMult = 100;
  }

  const sla = calculateSlaAdjustment({ slaMinutes, durationSeconds, rule });

  const earnedCenti = computeCentiPoints({
    basePoints: rule.base_points ?? 0,
    quantity: quantity ?? 0,
    pointsPerUnit: rule.points_per_unit ?? 0,
    priorityMultiplier: prioMult,
    slaAdjustmentPercent: sla.adjustmentPercent,
    minPoints: rule.min_points ?? null,
    maxPoints: rule.max_points ?? null,
  });

  const note = buildNote({
    rule, quantity, unit: rule.unit, basePoints: rule.base_points ?? 0,
    pointsPerUnit: rule.points_per_unit ?? 0, prioMult, slaPct: sla.adjustmentPercent, earnedCenti,
  });

  return {
    ruleId: rule.id, ruleVersion: rule.version, quantity, unit: rule.unit,
    pointsPerUnitSnapshot: rule.points_per_unit ?? 0, basePointsSnapshot: rule.base_points ?? 0,
    priorityMultiplierApplied: prioMult, slaAdjustmentPercent: sla.adjustmentPercent,
    isWithinSla: sla.isWithinSla, pointsEarned: earnedCenti, calculationNote: note,
    displayPoints: toDisplayPoints(earnedCenti),
  };
}

/**
 * Create a productivity transaction for a COMPLETED ticket.
 * Idempotent: a second call for the same ticket returns the existing one.
 * Atomic with ticket completion (handled by caller via repository transaction).
 */
export async function createForTicket({ ticket, rule, completedAt, durationSeconds, slaMinutes, user }) {
  const calc = calculateProductivity({
    rule, quantity: ticket.quantity, priorityId: ticket.priority_id,
    durationSeconds, slaMinutes, completedAt,
  });

  // period_date must be WIB (Asia/Jakarta), not UTC. completedAt is UTC ISO.
  const completedUtc = new Date(completedAt.replace(' ', 'T') + 'Z');
  const wib = new Date(completedUtc.getTime() + 7 * 3600 * 1000);
  const periodDate = wib.toISOString().slice(0, 10);

  const { inserted, transaction } = await prodRepo.insertTransaction({
    user_id: ticket.pic_id,
    source_type: 'TICKET',
    source_id: ticket.id,
    ticket_id: ticket.id,
    task_type_id: ticket.task_type_id,
    warehouse_id: ticket.warehouse_id,
    area_id: ticket.area_id,
    priority_id: ticket.priority_id,
    quantity: ticket.quantity,
    unit: calc.unit,
    rule_id: calc.ruleId,
    rule_version: calc.ruleVersion,
    points_per_unit_snapshot: calc.pointsPerUnitSnapshot,
    base_points_snapshot: calc.basePointsSnapshot,
    priority_multiplier_applied: calc.priorityMultiplierApplied,
    sla_adjustment_percent: calc.slaAdjustmentPercent,
    points_earned: calc.pointsEarned,
    calculation_note: calc.calculationNote,
    work_started_at: ticket.start_time,
    work_completed_at: completedAt,
    duration_seconds: durationSeconds,
    is_within_sla: calc.isWithinSla === null ? null : calc.isWithinSla ? 1 : 0,
    period_date: periodDate,
  });

  return { inserted, transaction, calc };
}

// ---------------------------------------------------------- rule management

export async function listRules() {
  return prodRepo.listRules();
}

export async function getRule(id) {
  const r = await prodRepo.findRuleById(id);
  if (!r) throw new NotFoundError('Aturan produktivitas tidak ditemukan.');
  return r;
}

/**
 * Create a new rule. If an active rule exists for the same task type,
 * it is closed (effective_to) and the new one takes over (versioning).
 */
export async function createRule(data, actor) {
  if (data.task_type_id != null) {
    const tt = await masterRepo.findTaskType(data.task_type_id);
    if (!tt) throw new ValidationError('Task type tidak valid.', { task_type_id: 'tidak ditemukan' });
  }
  const effectiveFrom = data.effective_from || new Date().toISOString().replace('T', ' ').slice(0, 19);

  // close the currently-active same-scope rule
  const current = await prodRepo.resolveRule(data.task_type_id ?? null, effectiveFrom);
  if (current && current.is_active) {
    await prodRepo.closeRule(current.id, effectiveFrom);
  }

  const latest = await prodRepo.findLatestRule(data.task_type_id ?? null);
  const version = (latest && latest.v) ? Number(latest.v) + 1 : 1;

  const rule = await prodRepo.insertRule({
    name: data.name,
    task_type_id: data.task_type_id ?? null,
    unit: data.unit ?? null,
    points_per_unit: data.points_per_unit ?? 0,
    base_points: data.base_points ?? 0,
    min_points: data.min_points ?? null,
    max_points: data.max_points ?? null,
    priority_multiplier: data.priority_multiplier ?? null,
    sla_bonus_percent: data.sla_bonus_percent ?? 0,
    sla_penalty_percent: data.sla_penalty_percent ?? 0,
    effective_from: effectiveFrom,
    effective_to: data.effective_to ?? null,
    version,
    is_active: true,
    created_by: actor?.id ?? null,
  });

  await auditRepo.insertAudit({
    userId: actor?.id ?? null,
    action: 'CREATE_PROD_RULE',
    entity: 'productivity_rules',
    entityId: rule.id,
    changes: { version, task_type_id: rule.task_type_id, closed_previous: current ? current.id : null },
  });

  return rule;
}

/**
 * Create a NEW version of an existing rule (TASK 002 §4).
 * Does not edit the historical row.
 */
export async function createVersion(id, data, actor) {
  const existing = await prodRepo.findRuleById(id);
  if (!existing) throw new NotFoundError('Aturan produktivitas tidak ditemukan.');

  const effectiveFrom = data.effective_from || new Date().toISOString().replace('T', ' ').slice(0, 19);
  await prodRepo.closeRule(existing.id, effectiveFrom);

  const latest = await prodRepo.findLatestRule(existing.task_type_id ?? null);
  const version = (latest && latest.v) ? Number(latest.v) + 1 : Number(existing.version) + 1;

  const rule = await prodRepo.insertRule({
    name: data.name || existing.name,
    task_type_id: existing.task_type_id,
    unit: data.unit ?? existing.unit,
    points_per_unit: data.points_per_unit ?? existing.points_per_unit,
    base_points: data.base_points ?? existing.base_points,
    min_points: data.min_points ?? existing.min_points,
    max_points: data.max_points ?? existing.max_points,
    priority_multiplier: data.priority_multiplier ?? existing.priority_multiplier,
    sla_bonus_percent: data.sla_bonus_percent ?? existing.sla_bonus_percent,
    sla_penalty_percent: data.sla_penalty_percent ?? existing.sla_penalty_percent,
    effective_from: effectiveFrom,
    effective_to: null,
    version,
    is_active: true,
    created_by: actor?.id ?? null,
  });

  await auditRepo.insertAudit({
    userId: actor?.id ?? null,
    action: 'VERSION_PROD_RULE',
    entity: 'productivity_rules',
    entityId: rule.id,
    changes: { from_version: existing.version, to_version: version },
  });

  return rule;
}

export async function setActive(id, isActive, actor) {
  const existing = await prodRepo.findRuleById(id);
  if (!existing) throw new NotFoundError('Aturan produktivitas tidak ditemukan.');
  await prodRepo.setActive(id, isActive);
  await auditRepo.insertAudit({
    userId: actor?.id ?? null,
    action: isActive ? 'ACTIVATE_PROD_RULE' : 'DEACTIVATE_PROD_RULE',
    entity: 'productivity_rules',
    entityId: id,
  });
  return prodRepo.findRuleById(id);
}

export async function listTransactions({ userId, page, perPage, period } = {}) {
  return prodRepo.listTransactions({ userId, page, perPage, period });
}

export async function getTransaction(id) {
  const t = await prodRepo.getById(id);
  if (!t) throw new NotFoundError('Transaksi produktivitas tidak ditemukan.');
  return t;
}

export async function getTaskTypeMeta(taskTypeId) {
  return prodRepo.findTaskTypeMeta(taskTypeId);
}

/**
 * Productivity by task type — TASK 004 dashboard widget.
 * Reads ONLY productivity_transactions (never recomputes from tickets).
 * @param period 'today' | 'week' | 'month' | null (null = all-time)
 * @returns [{ task_type, points, quantity }]
 */
export async function productivityByTaskType(period = null, userId = null) {
  const db = getDb();
  const where = ["pt.is_void = 0"];
  // staff (tanpa kpi:view_all) hanya melihat breakdown dirinya sendiri
  if (userId) where.push(`pt.user_id = ${Number(userId)}`);
  if (period === 'today') {
    const k = wibPeriodKey('DAILY');
    where.push(`pt.period_date = '${k}'`);
  } else if (period === 'week') {
    const [s, e] = wibWeekRange();
    where.push(`pt.period_date >= '${s}' AND pt.period_date <= '${e}'`);
  } else if (period === 'month') {
    const k = wibPeriodKey('MONTHLY');
    where.push(`substr(pt.period_date,1,7) = '${k}'`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db.all(`
    SELECT COALESCE(mt.name, 'Lainnya') AS task_type,
           COALESCE(SUM(pt.points_earned), 0) AS points,
           COALESCE(SUM(pt.quantity), 0) AS quantity
    FROM productivity_transactions pt
    LEFT JOIN productivity_rules pr ON pr.id = pt.rule_id
    LEFT JOIN master_task_types mt ON mt.id = pr.task_type_id
    ${clause}
    GROUP BY mt.name
    ORDER BY points DESC
  `);
  return rows.map((r) => ({
    task_type: r.task_type,
    points: Number(r.points || 0),
    quantity: Number(r.quantity || 0),
  }));
}

/** WIB period key (driver-agnostic) for 'today'/'month'. */
function wibPeriodKey(type) {
  // shift UTC now to WIB (UTC+7), then read as UTC so the calendar date is WIB
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  if (type === 'DAILY') return `${y}-${m}-${day}`;
  return `${y}-${m}`;
}

/** WIB Monday..Sunday date range for current week. */
function wibWeekRange() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const dow = (d.getUTCDay() + 6) % 7; // 0=Monday
  const monday = new Date(d.getTime() - dow * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const fmt = (dt) => `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  return [fmt(monday), fmt(sunday)];
}

export default {
  resolveActiveRule, calculateSlaAdjustment, calculateProductivity, createForTicket,
  listRules, getRule, createRule, createVersion, setActive,
  listTransactions, getTransaction, getTaskTypeMeta, productivityByTaskType,
};
