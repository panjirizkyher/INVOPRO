
import db from './db.js';

// Ambil rule KPI untuk task type tertentu
export function getRuleForTask(taskTypeId) {
  return db.prepare(`SELECT * FROM kpi_rules WHERE target_type='task_type' AND ref_id=? AND is_active=1`).get(taskTypeId);
}

// Hitung poin untuk 1 ticket yang sudah Done
export function computeKpi(ticket) {
  const rule = getRuleForTask(ticket.task_type_id);
  if (!rule) return null;

  let base = rule.base_points ?? 1;
  // Priority multiplier: Critical gets critical_multiplier
  let priorityMult = 1;
  if (ticket.priority_id) {
    const pr = db.prepare('SELECT name FROM master_priorities WHERE id=?').get(ticket.priority_id);
    if (pr && pr.name === 'Critical') priorityMult = rule.critical_multiplier ?? 2;
  }

  let points = base;
  // SLA logic
  const slaMin = ticket.sla_minutes
    || db.prepare('SELECT minutes FROM sla_config WHERE task_type_id=?').get(ticket.task_type_id)?.minutes;
  if (slaMin && ticket.processing_seconds != null) {
    const durMin = ticket.processing_seconds / 60;
    if (durMin <= slaMin) {
      points = base * (1 + (rule.bonus_before_sla_pct ?? 10) / 100);
    } else {
      points = base * (1 + (rule.penalty_after_sla_pct ?? -20) / 100);
    }
  }
  points = points * priorityMult * (rule.multiplier ?? 1);

  const period = new Date().toISOString().slice(0, 10);
  // simpan / update score
  const existing = db.prepare('SELECT id FROM kpi_scores WHERE ticket_id=?').get(ticket.id);
  if (existing) {
    db.prepare('UPDATE kpi_scores SET points=?, rule_id=?, period=? WHERE ticket_id=?').run(points, rule.id, period, ticket.id);
  } else {
    db.prepare('INSERT INTO kpi_scores (user_id,ticket_id,rule_id,points,period) VALUES (?,?,?,?,?)')
      .run(ticket.pic_id || ticket.reporter_id, ticket.id, rule.id, points, period);
  }
  return points;
}

// Recompute semua (dipakai saat rule diubah)
export function recomputeAll() {
  const done = db.prepare("SELECT t.* FROM tickets t JOIN master_status s ON s.id=t.status_id WHERE s.name='Done'").all();
  let n = 0;
  for (const t of done) { if (computeKpi(t) != null) n++; }
  return n;
}
