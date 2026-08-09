/**
 * Master Data repository — TASK 005.
 * The ONLY layer that knows SQL for master tables.
 * Generic, config-driven CRUD with pagination/search/sort/filter/soft-delete.
 * No arbitrary SQL from user input: table names and columns come from a fixed allowlist.
 */
import { getDb, nowIso } from '../config/database.js';
import { ValidationError, NotFoundError, ConflictError } from '../utils/errors.js';

// Resource configuration. `fillable` = columns a client may set.
// `fk` = { column: referencedTable }. `unique` = columns that must be unique (non-soft-deleted).
// `searchable` / `sortable` = whitelists for query params.
export const RESOURCES = {
  warehouse:  { table: 'warehouses', fillable: ['name', 'code', 'location'], required: ['name'], unique: ['code'], searchable: ['name', 'code', 'location'], sortable: ['id', 'name', 'code'] },
  area:       { table: 'areas', fillable: ['warehouse_id', 'name', 'code'], required: ['warehouse_id', 'name'], fk: { warehouse_id: 'warehouses' }, unique: ['code'], searchable: ['name', 'code'], sortable: ['id', 'name', 'code'] },
  zone:       { table: 'zones', fillable: ['area_id', 'name', 'code'], required: ['area_id', 'name'], fk: { area_id: 'areas' }, unique: ['code'], searchable: ['name', 'code'], sortable: ['id', 'name', 'code'] },
  rack:       { table: 'racks', fillable: ['zone_id', 'name', 'code'], required: ['zone_id', 'name'], fk: { zone_id: 'zones' }, unique: ['code'], searchable: ['name', 'code'], sortable: ['id', 'name', 'code'] },
  bin:        { table: 'bins', fillable: ['rack_id', 'bin_code', 'description'], required: ['rack_id', 'bin_code'], fk: { rack_id: 'racks' }, unique: ['bin_code'], searchable: ['bin_code', 'description'], sortable: ['id', 'bin_code'] },
  item:       { table: 'items', fillable: ['sku', 'name', 'uom', 'description'], required: ['sku', 'name'], unique: ['sku'], searchable: ['sku', 'name'], sortable: ['id', 'sku', 'name'] },
  task_type:  { table: 'master_task_types', fillable: ['name', 'code', 'category', 'default_unit', 'requires_quantity', 'allows_custom_name', 'display_order'], required: ['name'], unique: ['code'], searchable: ['name', 'code'], sortable: ['id', 'name', 'display_order'] },
  priority:   { table: 'master_priorities', fillable: ['name', 'level', 'color'], required: ['name'], unique: ['name'], searchable: ['name'], sortable: ['id', 'name', 'level'] },
  status:     { table: 'master_status', fillable: ['name', 'order_seq'], required: ['name'], unique: ['name'], searchable: ['name'], sortable: ['id', 'name', 'order_seq'] },
  report_type:{ table: 'master_report_types', fillable: ['name', 'category'], required: ['name'], unique: ['name'], searchable: ['name'], sortable: ['id', 'name'] },
  department: { table: 'master_departments', fillable: ['name'], required: ['name'], unique: ['name'], searchable: ['name'], sortable: ['id', 'name'] },
  sla:        { table: 'sla_config', fillable: ['task_type_id', 'minutes'], required: ['task_type_id', 'minutes'], fk: { task_type_id: 'master_task_types' }, searchable: ['minutes'], sortable: ['id', 'task_type_id'] },
};

const SOFT_DELETE_TABLES = new Set([
  'warehouses', 'areas', 'zones', 'racks', 'bins', 'items',
  'master_task_types', 'master_priorities', 'master_report_types',
  'master_status', 'master_departments', 'sla_config',
]);

export function isKnownResource(resource) {
  return Object.hasOwn(RESOURCES, resource);
}

function cfg(resource) {
  const c = RESOURCES[resource];
  if (!c) throw new ValidationError(`Resource master tidak dikenal: ${resource}`);
  return c;
}

/** Build a WHERE clause for search/active filtering. Returns { clause, params }. */
function buildWhere(c, { search, active } = {}) {
  const where = [];
  const params = [];
  if (SOFT_DELETE_TABLES.has(c.table)) {
    // is_active is the primary filter; deleted_at is only an audit trail.
    if (active === 'all') {
      // active + inactive (no is_active filter)
    } else if (active === 'inactive') {
      where.push('is_active = 0'); // nonaktif saja
    } else {
      // 'active' or default/undefined -> aktif saja
      where.push('is_active = 1');
    }
  }
  if (search && c.searchable.length) {
    const like = c.searchable.map((col) => `${col} LIKE ?`).join(' OR ');
    where.push(`(${like})`);
    c.searchable.forEach(() => params.push(`%${search}%`));
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function list(resource, { page = 1, perPage = 20, search = '', sort = 'id', order = 'ASC', active = '' } = {}) {
  const c = cfg(resource);
  const sortCol = c.sortable.includes(sort) ? sort : 'id';
  const sortDir = order === 'DESC' ? 'DESC' : 'ASC';
  const { clause, params } = buildWhere(c, { search, active });
  const db = getDb();
  const total = db.prepare(`SELECT COUNT(*) AS c FROM ${c.table} ${clause}`).get(...params).c;
  const rows = db.prepare(`SELECT * FROM ${c.table} ${clause} ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`)
    .all(...params, perPage, (page - 1) * perPage);
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  return { rows, total, page: Number(page), perPage: Number(perPage), totalPages };
}

export function get(resource, id) {
  const c = cfg(resource);
  const row = getDb().prepare(`SELECT * FROM ${c.table} WHERE id = ?`).get(id);
  if (!row) throw new NotFoundError(`Master ${resource} #${id} tidak ditemukan.`);
  return row;
}

/** Validate required fields, uniqueness, and foreign keys. Throws ValidationError. */
export function validate(resource, data, { ignoreId = null, skipRequired = false } = {}) {
  const c = cfg(resource);
  if (!skipRequired) {
    const missing = (c.required || []).filter((k) => data[k] === undefined || data[k] === null || data[k] === '');
    if (missing.length) throw new ValidationError(`Field wajib kosong: ${missing.join(', ')}`, { fields: missing });
  }

  // unique
  for (const u of c.unique || []) {
    if (data[u] === undefined) continue;
    const existing = getDb().prepare(`SELECT id FROM ${c.table} WHERE ${u} = ? AND deleted_at IS NULL`).get(data[u]);
    if (existing && existing.id !== ignoreId) {
      throw new ConflictError(`Nilai ${u} sudah digunakan: ${data[u]}`, { field: u });
    }
  }
  // foreign keys
  for (const [col, ref] of Object.entries(c.fk || {})) {
    if (data[col] === undefined || data[col] === null) continue;
    const refRow = getDb().prepare(`SELECT id FROM ${ref} WHERE id = ?`).get(data[col]);
    if (!refRow) throw new ValidationError(`Referensi tidak valid: ${col}=${data[col]} (${ref} tidak ditemukan)`, { field: col, code: 'FK_INVALID' });
  }
}

export function create(resource, data) {
  const c = cfg(resource);
  validate(resource, data);
  const cols = c.fillable.filter((k) => data[k] !== undefined);
  const db = getDb();
  const placeholders = cols.map(() => '?').join(', ');
  const info = db.prepare(`INSERT INTO ${c.table} (${cols.join(', ')}) VALUES (${placeholders})`)
    .run(...cols.map((k) => data[k]));
  return get(resource, info.lastInsertRowid);
}

export function update(resource, id, data) {
  const c = cfg(resource);
  get(resource, id); // existence
  const cols = c.fillable.filter((k) => data[k] !== undefined && k !== 'id');
  if (!cols.length) throw new ValidationError('Tidak ada field yang diubah.');
  validate(resource, { ...data, id }, { ignoreId: Number(id), skipRequired: true });
  const db = getDb();
  const sets = cols.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE ${c.table} SET ${sets} WHERE id = ?`).run(...cols.map((k) => data[k]), id);
  return get(resource, id);
}

/** Soft delete (deactivate) or restore. Never hard-deletes referenced master data. */
export function setActive(resource, id, active) {
  const c = cfg(resource);
  const row = get(resource, id);
  if (!SOFT_DELETE_TABLES.has(c.table)) {
    throw new ValidationError(`Resource ${resource} tidak mendukung soft delete.`, { code: 'NO_SOFT_DELETE' });
  }
  const db = getDb();
  if (active) {
    db.prepare(`UPDATE ${c.table} SET is_active = 1, deleted_at = NULL WHERE id = ?`).run(id);
  } else {
    db.prepare(`UPDATE ${c.table} SET is_active = 0, deleted_at = ? WHERE id = ?`).run(nowIso(), id);
  }
  return get(resource, id);
}

/** Child rows that reference this master (used to block hard delete / warn). */
export function hasActiveReferences(resource, id) {
  const c = cfg(resource);
  for (const [child, def] of Object.entries(RESOURCES)) {
    if (!def.fk) continue;
    for (const [col, ref] of Object.entries(def.fk)) {
      if (ref === c.table) {
        const n = getDb().prepare(`SELECT COUNT(*) AS c FROM ${def.table} WHERE ${col} = ? AND deleted_at IS NULL`).get(id).c;
        if (n > 0) return true;
      }
    }
  }
  return false;
}

// ---- Backward-compatible helpers used by ticket.service (TASK 002) ----
export function findTaskType(id) {
  return getDb().prepare('SELECT * FROM master_task_types WHERE id = ?').get(id);
}
export function findPriority(id) {
  return getDb().prepare('SELECT * FROM master_priorities WHERE id = ?').get(id);
}
export function findWarehouse(id) {
  return getDb().prepare('SELECT * FROM warehouses WHERE id = ?').get(id);
}
export function findArea(id) {
  return getDb().prepare('SELECT * FROM areas WHERE id = ?').get(id);
}
export function findSlaForTaskType(taskTypeId) {
  return getDb().prepare('SELECT * FROM sla_config WHERE task_type_id = ?').get(taskTypeId);
}

export default {
  RESOURCES, isKnownResource, list, get, validate, create, update, setActive, hasActiveReferences,
  findTaskType, findPriority, findWarehouse, findArea, findSlaForTaskType,
};
