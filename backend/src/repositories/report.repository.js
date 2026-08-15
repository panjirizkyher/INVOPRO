/**
 * P-3 Report Center — repository layer.
 * All report SQL lives here. Driver-agnostic (via getDb() adapter, ? placeholders).
 *
 * Two endpoints' worth of logic:
 *  - summary: one row per group (day/week/month/user/task/warehouse/area/priority/status)
 *  - detail:  paginated ticket rows with SLA + productivity point joined in
 */
import { getDb } from '../config/database.js';

/** Whitelisted group-by expressions (never interpolate raw user input). */
const GROUP_BY = {
  day:       { label: 'day',       expr: "substr(t.created_at,1,10)", key: "substr(t.created_at,1,10)" },
  week:      { label: 'week',      expr: "substr(t.created_at,1,4) || '-W' || CAST(((CAST(substr(t.created_at,9,2) AS INTEGER) - 1) / 7 + 1) AS TEXT)", key: "substr(t.created_at,1,4) || '-W' || CAST(((CAST(substr(t.created_at,9,2) AS INTEGER) - 1) / 7 + 1) AS TEXT)" },
  month:     { label: 'month',     expr: "substr(t.created_at,1,7)", key: "substr(t.created_at,1,7)" },
  user:      { label: 'user',      expr: 'u.full_name', key: 'u.full_name' },
  task:      { label: 'task',      expr: 'mt.name', key: 'mt.name' },
  warehouse: { label: 'warehouse', expr: 'w.name', key: 'w.name' },
  area:      { label: 'area',      expr: 'a.name', key: 'a.name' },
  priority:  { label: 'priority',  expr: 'mp.name', key: 'mp.name' },
  status:    { label: 'status',    expr: 's.name', key: 's.name' },
};
export const GROUP_KEYS = Object.keys(GROUP_BY);

/**
 * Build WHERE clause from filters. All values parameterized.
 * Filters: from, to, status_id, priority_id, warehouse_id, area_id,
 *          task_type_id, pic_id, reporter_id, search (description/ticket_no).
 */
export function buildWhere(f = {}) {
  const where = [];
  const params = [];
  if (f.from) { where.push('substr(t.created_at,1,10) >= ?'); params.push(String(f.from).slice(0, 10)); }
  if (f.to) { where.push('substr(t.created_at,1,10) <= ?'); params.push(String(f.to).slice(0, 10)); }
  if (f.status_id) { where.push('t.status_id = ?'); params.push(Number(f.status_id)); }
  if (f.priority_id) { where.push('t.priority_id = ?'); params.push(Number(f.priority_id)); }
  if (f.warehouse_id) { where.push('t.warehouse_id = ?'); params.push(Number(f.warehouse_id)); }
  if (f.area_id) { where.push('t.area_id = ?'); params.push(Number(f.area_id)); }
  if (f.task_type_id) { where.push('t.task_type_id = ?'); params.push(Number(f.task_type_id)); }
  if (f.pic_id) { where.push('t.pic_id = ?'); params.push(Number(f.pic_id)); }
  if (f.reporter_id) { where.push('t.reporter_id = ?'); params.push(Number(f.reporter_id)); }
  if (f.search) {
    where.push('(t.description LIKE ? OR t.ticket_no LIKE ?)');
    const like = `%${String(f.search).trim()}%`;
    params.push(like, like);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/** Resolve grouping config; unknown group -> day (fail-closed). */
export function resolveGroup(group) {
  return GROUP_BY[group] || GROUP_BY.day;
}

/** Summary: counts, SLA stats, points per group. */
export async function summary(f = {}) {
  const db = getDb();
  const { clause, params } = buildWhere(f);
  const g = resolveGroup(f.group);

  // note: productivity points join via ticket_id; LEFT JOIN so tickets without
  // a transaction still count in ticket stats.
  const sql = `
    SELECT ${g.key} AS group_key,
           COUNT(*) AS total_tickets,
           SUM(CASE WHEN s.name = 'Done' THEN 1 ELSE 0 END) AS done_tickets,
           SUM(CASE WHEN s.name = 'Done' AND pt.is_within_sla = 0 THEN 1 ELSE 0 END) AS overdue_sla,
           COALESCE(SUM(CASE WHEN t.processing_seconds IS NOT NULL THEN t.processing_seconds END),0) AS total_seconds,
           COUNT(CASE WHEN t.processing_seconds IS NOT NULL THEN 1 END) AS timed_tickets,
           COALESCE(SUM((SELECT COALESCE(SUM(pt2.points_earned),0) FROM productivity_transactions pt2 WHERE pt2.ticket_id = t.id AND pt2.is_void = 0)),0) AS total_points,
           COALESCE(SUM((SELECT COALESCE(SUM(pt2.quantity),0) FROM productivity_transactions pt2 WHERE pt2.ticket_id = t.id AND pt2.is_void = 0)),0) AS total_quantity
      FROM tickets t
      LEFT JOIN master_status s        ON s.id = t.status_id
      LEFT JOIN master_task_types mt   ON mt.id = t.task_type_id
      LEFT JOIN master_priorities mp   ON mp.id = t.priority_id
      LEFT JOIN users u                ON u.id = t.pic_id
      LEFT JOIN warehouses w           ON w.id = t.warehouse_id
      LEFT JOIN areas a                ON a.id = t.area_id
      LEFT JOIN productivity_transactions pt ON pt.ticket_id = t.id AND pt.is_void = 0 AND pt.is_within_sla IN (0,1)
      ${clause}
     GROUP BY ${g.expr}
     ORDER BY group_key
  `;
  const rows = await db.all(sql, params);

  // Totals across all groups (server-side aggregation)
  const totals = rows.reduce(
    (acc, r) => {
      acc.total_tickets += Number(r.total_tickets || 0);
      acc.done_tickets += Number(r.done_tickets || 0);
      acc.overdue_sla += Number(r.overdue_sla || 0);
      acc.total_seconds += Number(r.total_seconds || 0);
      acc.timed_tickets += Number(r.timed_tickets || 0);
      acc.total_points += Number(r.total_points || 0);
      acc.total_quantity += Number(r.total_quantity || 0);
      return acc;
    },
    { total_tickets: 0, done_tickets: 0, overdue_sla: 0, total_seconds: 0, timed_tickets: 0, total_points: 0, total_quantity: 0 },
  );
  totals.avg_seconds = totals.timed_tickets ? Math.round(totals.total_seconds / totals.timed_tickets) : null;
  totals.sla_compliance = totals.done_tickets
    ? Math.round(((totals.done_tickets - totals.overdue_sla) / totals.done_tickets) * 1000) / 10
    : null;

  return { group: g.label, rows, totals };
}

/** Detail: paginated ticket rows with SLA + points. */
export async function detail(f = {}, { limit = 50, offset = 0 } = {}) {
  const db = getDb();
  const { clause, params } = buildWhere(f);
  const rows = await db.all(
    `SELECT t.id, t.ticket_no, t.description,
            mt.name AS task_type_name, mp.name AS priority_name, s.name AS status_name,
            u.full_name AS pic_name, rep.full_name AS reporter_name,
            u.employee_id AS pic_nik, rep.employee_id AS reporter_nik,
            w.name AS warehouse_name, a.name AS area_name,
            t.created_at, t.updated_at, t.start_time, t.finish_time,
            t.sla_minutes, t.processing_seconds,
            (SELECT CASE WHEN pt.is_within_sla = 1 THEN 'ON_TIME' WHEN pt.is_within_sla = 0 THEN 'OVERDUE' ELSE NULL END
               FROM productivity_transactions pt WHERE pt.ticket_id = t.id AND pt.is_void = 0 LIMIT 1) AS sla_status,
            t.quantity, t.unit,
            (SELECT COALESCE(SUM(pt.points_earned),0) FROM productivity_transactions pt WHERE pt.ticket_id = t.id AND pt.is_void = 0) AS points
       FROM tickets t
       LEFT JOIN master_task_types mt   ON mt.id = t.task_type_id
       LEFT JOIN master_priorities mp   ON mp.id = t.priority_id
       LEFT JOIN master_status s        ON s.id = t.status_id
       LEFT JOIN users u                ON u.id = t.pic_id
       LEFT JOIN users rep              ON rep.id = t.reporter_id
       LEFT JOIN warehouses w           ON w.id = t.warehouse_id
       LEFT JOIN areas a                ON a.id = t.area_id
       ${clause}
      ORDER BY t.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = (await db.get(
    `SELECT COUNT(*) AS c FROM tickets t ${clause}`, params,
  )).c;
  return { rows, total };
}

export default { buildWhere, resolveGroup, summary, detail, GROUP_KEYS };
