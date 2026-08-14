/**
 * TASK 005D — Export data source.
 * Each entity maps to a column definition (business-friendly headers) + a
 * read-only SELECT. Filters: from/to (date), warehouse_id, limit.
 * No writes happen here — export is read-only.
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb } from '../config/database.js';
import { ValidationError } from '../utils/errors.js';

export const ENTITIES = {
  bin: 'bin',
  item: 'item',
  'daily-report': 'daily_report',
  'cycle-count': 'cycle_count',
  tickets: 'tickets',
  productivity: 'productivity',
  kpi: 'kpi',
  dashboard: 'dashboard',
};

// route key -> granular permission (fail-closed; no master:manage fallback)
export const ENTITY_PERM = {
  bin: 'export:bin',
  item: 'export:item',
  'daily-report': 'export:daily_report',
  'cycle-count': 'export:cycle_count',
  tickets: 'export:tickets',
  productivity: 'export:productivity',
  kpi: 'export:kpi',
  dashboard: 'export:dashboard',
};

/** Column definitions: [header, sqlExpr] */
const COLUMNS = {
  bin: [
    ['id', 'b.id'],
    ['rack_code', 'r.code'],
    ['rack_name', 'r.name'],
    ['zone_code', 'z.code'],
    ['bin_code', 'b.bin_code'],
    ['description', 'b.description'],
  ],
  item: [
    ['id', 'i.id'],
    ['sku', 'i.sku'],
    ['name', 'i.name'],
    ['uom', 'i.uom'],
    ['description', 'i.description'],
  ],
  daily_report: [
    ['id', 'd.id'],
    ['date', 'd.date'],
    ['report_type', 'mrt.name'],
    ['qty', 'd.qty'],
    ['unit', 'd.unit'],
    ['location', 'd.location'],
    ['note', 'd.note'],
    ['user', 'u.email'],
  ],
  cycle_count: [
    ['id', 't.id'],
    ['date', 't.period_date'],
    ['task_type', 'mtt.name'],
    ['quantity', 't.quantity'],
    ['unit', 't.unit'],
    ['user', 'u.email'],
    ['points_earned', 't.points_earned'],
  ],
  tickets: [
    ['id', 'tk.id'],
    ['code', 'tk.ticket_no'],
    ['title', 'tk.description'],
    ['status', 'ts.name'],
    ['priority', 'tp.name'],
    ['created_by', 'cu.email'],
    ['assignee', 'au.email'],
    ['created_at', 'tk.created_at'],
    ['updated_at', 'tk.updated_at'],
  ],
  productivity: [
    ['id', 't.id'],
    ['date', 't.period_date'],
    ['user', 'u.email'],
    ['task_type', 'mtt.name'],
    ['quantity', 't.quantity'],
    ['unit', 't.unit'],
    ['points_earned', 't.points_earned'],
    ['source_type', 't.source_type'],
  ],
  kpi: [
    ['id', 'k.id'],
    ['user', 'u.email'],
    ['metric', 'k.metric'],
    ['period_type', 'k.period_type'],
    ['period_key', 'k.period_key'],
    ['actual_value', 'k.actual_value'],
    ['achievement_value', 'k.achievement_value'],
    ['calculated_at', 'k.calculated_at'],
  ],
  dashboard: [
    ['metric', 'metric'],
    ['value', 'value'],
  ],
};

function buildWhere(filters, aliasMap = {}) {
  const where = [];
  const params = [];
  const dateCol = aliasMap.dateCol || 't.period_date';
  if (filters.from) { where.push(`${dateCol} >= ?`); params.push(filters.from); }
  if (filters.to) { where.push(`${dateCol} <= ?`); params.push(filters.to); }
  if (filters.warehouse_id) { where.push(`${aliasMap.whCol || '1'} = ?`); params.push(filters.warehouse_id); }
  return { where, params };
}

const QUERIES = {
  bin: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.bin.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM bins b
          LEFT JOIN racks r ON r.id = b.rack_id
          LEFT JOIN zones z ON z.id = r.zone_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY b.id LIMIT ?`,
    params: [...params, 10000],
  }),
  item: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.item.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM items i
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY i.id LIMIT ?`,
    params: [...params, 10000],
  }),
  daily_report: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.daily_report.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM daily_reports d
          LEFT JOIN master_report_types mrt ON mrt.id = d.report_type_id
          LEFT JOIN users u ON u.id = d.user_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY d.date DESC LIMIT ?`,
    params: [...params, 10000],
  }),
  cycle_count: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.cycle_count.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM productivity_transactions t
          LEFT JOIN master_task_types mtt ON mtt.id = t.task_type_id
          LEFT JOIN users u ON u.id = t.user_id
          WHERE mtt.name = 'Cycle Count'
          ${where.length ? 'AND ' + where.join(' AND ') : ''}
          ORDER BY t.period_date DESC LIMIT ?`,
    params: [...params, 10000],
  }),
  tickets: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.tickets.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM tickets tk
          LEFT JOIN master_status ts ON ts.id = tk.status_id
          LEFT JOIN master_priorities tp ON tp.id = tk.priority_id
          LEFT JOIN users cu ON cu.id = tk.reporter_id
          LEFT JOIN users au ON au.id = tk.pic_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY tk.id DESC LIMIT ?`,
    params: [...params, 10000],
  }),
  productivity: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.productivity.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM productivity_transactions t
          LEFT JOIN master_task_types mtt ON mtt.id = t.task_type_id
          LEFT JOIN users u ON u.id = t.user_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY t.period_date DESC LIMIT ?`,
    params: [...params, 10000],
  }),
  kpi: ({ where, params }) => ({
    sql: `SELECT ${COLUMNS.kpi.map((c) => `${c[1]} AS "${c[0]}"`).join(', ')}
          FROM kpi_results k
          LEFT JOIN users u ON u.id = k.user_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY k.calculated_at DESC LIMIT ?`,
    params: [...params, 10000],
  }),
};

export function getColumns(entity) {
  const key = ENTITIES[entity];
  const cols = COLUMNS[key];
  if (!cols) throw new ValidationError(`Entitas export tidak dikenal: ${entity}`, { code: 'UNKNOWN_ENTITY' });
  return cols.map((c) => c[0]);
}

export async function fetchRows(entity, filters = {}) {
  const key = ENTITIES[entity];
  const qb = QUERIES[key];
  if (!qb) throw new ValidationError(`Entitas export tidak dikenal: ${entity}`, { code: 'UNKNOWN_ENTITY' });
  const dateAlias = {
    bin: 'b.id', item: 'i.id', 'daily-report': 'd.date', 'cycle-count': 't.period_date',
    tickets: 'tk.created_at', productivity: 't.period_date', kpi: 'k.calculated_at', dashboard: '1',
  }[key] || 't.period_date';
  const { where, params } = buildWhere(filters, { dateCol: dateAlias });
  const { sql, params: p } = qb({ where, params });
  return getDb().all(sql, p);
}

/** Dashboard = aggregate snapshot (read-only summary rows). */
export async function fetchDashboard(filters = {}) {
  const db = getDb();
  const rows = [];
  const totalBins = (await db.get('SELECT COUNT(*) c FROM bins')).c;
  const totalItems = (await db.get('SELECT COUNT(*) c FROM items')).c;
  const openTickets = (await db.get("SELECT COUNT(*) c FROM tickets tk JOIN master_status ts ON ts.id=tk.status_id WHERE ts.name NOT IN ('Selesai','Done','Closed','Cancelled')")).c;
  const today = filters.to || new Date().toISOString().slice(0, 10);
  const ptsToday = (await db.get('SELECT COALESCE(SUM(points_earned),0) v FROM productivity_transactions WHERE period_date = ?', [today])).v;
  rows.push({ metric: 'active_bins', value: totalBins });
  rows.push({ metric: 'active_items', value: totalItems });
  rows.push({ metric: 'open_tickets', value: openTickets });
  rows.push({ metric: 'points_today', value: ptsToday });
  return rows;
}

export default { ENTITIES, ENTITY_PERM, getColumns, fetchRows, fetchDashboard };
