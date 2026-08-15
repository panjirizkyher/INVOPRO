/**
 * Master Data repository — TASK 005.
 * The ONLY layer that knows SQL for master tables.
 * Generic, config-driven CRUD with pagination/search/sort/filter/soft-delete.
 * No arbitrary SQL from user input: table names and columns come from a fixed allowlist.
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter (src/db/adapter.js).
 * SQLite stays the default/test driver; PG works via DB_DRIVER=pg.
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
  task_type:  { table: 'master_task_types', fillable: ['name', 'code', 'category', 'default_unit', 'requires_quantity', 'allows_custom_name', 'display_order', 'default_weight'], required: ['name'], unique: ['code'], searchable: ['name', 'code'], sortable: ['id', 'name', 'display_order'] },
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
function buildWhere(c, { search, active, fk = {} } = {}) {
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
  // Generic FK filter: e.g. area?warehouse_id=1. Only allow columns that are
  // declared as FK for this resource (fail-closed, never raw user input).
  for (const [col, ref] of Object.entries(c.fk || {})) {
    if (fk[col] !== undefined && fk[col] !== null && fk[col] !== '') {
      where.push(`${col} = ?`);
      params.push(Number(fk[col]));
    }
  }
  if (search && c.searchable.length) {
    const like = c.searchable.map((col) => `${col} LIKE ?`).join(' OR ');
    where.push(`(${like})`);
    c.searchable.forEach(() => params.push(`%${search}%`));
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function list(resource, { page = 1, perPage = 20, search = '', sort = 'id', order = 'ASC', active = '', fk = {} } = {}) {
  const c = cfg(resource);
  const sortCol = c.sortable.includes(sort) ? sort : 'id';
  const sortDir = order === 'DESC' ? 'DESC' : 'ASC';
  const { clause, params } = buildWhere(c, { search, active, fk });
  const db = getDb();
  const total = (await db.get(`SELECT COUNT(*) AS c FROM ${c.table} ${clause}`, params)).c;
  const rows = await db.all(`SELECT * FROM ${c.table} ${clause} ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`,
    [...params, perPage, (page - 1) * perPage]);
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  return { rows, total, page: Number(page), perPage: Number(perPage), totalPages };
}

export async function get(resource, id) {
  const c = cfg(resource);
  const row = await getDb().get(`SELECT * FROM ${c.table} WHERE id = ?`, [id]);
  if (!row) throw new NotFoundError(`Master ${resource} #${id} tidak ditemukan.`);
  return row;
}

/** Validate required fields, uniqueness, and foreign keys. Throws ValidationError. */
export async function validate(resource, data, { ignoreId = null, skipRequired = false } = {}) {
  const c = cfg(resource);
  if (!skipRequired) {
    const missing = (c.required || []).filter((k) => data[k] === undefined || data[k] === null || data[k] === '');
    if (missing.length) throw new ValidationError(`Field wajib kosong: ${missing.join(', ')}`, { fields: missing });
  }

  // unique
  for (const u of c.unique || []) {
    if (data[u] === undefined) continue;
    const existing = await getDb().get(`SELECT id FROM ${c.table} WHERE ${u} = ? AND deleted_at IS NULL`, [data[u]]);
    if (existing && existing.id !== ignoreId) {
      throw new ConflictError(`Nilai ${u} sudah digunakan: ${data[u]}`, { field: u });
    }
  }
  // foreign keys
  for (const [col, ref] of Object.entries(c.fk || {})) {
    if (data[col] === undefined || data[col] === null) continue;
    const refRow = await getDb().get(`SELECT id FROM ${ref} WHERE id = ?`, [data[col]]);
    if (!refRow) throw new ValidationError(`Referensi tidak valid: ${col}=${data[col]} (${ref} tidak ditemukan)`, { field: col, code: 'FK_INVALID' });
  }
}

export async function create(resource, data) {
  const c = cfg(resource);
  await validate(resource, data);
  const cols = c.fillable.filter((k) => data[k] !== undefined);
  const db = getDb();
  const placeholders = cols.map(() => '?').join(', ');
  const id = await db.insert(`INSERT INTO ${c.table} (${cols.join(', ')}) VALUES (${placeholders})`,
    cols.map((k) => data[k]));
  return get(resource, id);
}

export async function update(resource, id, data) {
  const c = cfg(resource);
  await get(resource, id); // existence
  const cols = c.fillable.filter((k) => data[k] !== undefined && k !== 'id');
  if (!cols.length) throw new ValidationError('Tidak ada field yang diubah.');
  await validate(resource, { ...data, id }, { ignoreId: Number(id), skipRequired: true });
  const db = getDb();
  const sets = cols.map((k) => `${k} = ?`).join(', ');
  await db.run(`UPDATE ${c.table} SET ${sets} WHERE id = ?`, [...cols.map((k) => data[k]), id]);
  return get(resource, id);
}

/** Soft delete (deactivate) or restore. Never hard-deletes referenced master data. */
export async function setActive(resource, id, active) {
  const c = cfg(resource);
  const row = await get(resource, id);
  if (!SOFT_DELETE_TABLES.has(c.table)) {
    throw new ValidationError(`Resource ${resource} tidak mendukung soft delete.`, { code: 'NO_SOFT_DELETE' });
  }
  const db = getDb();
  if (active) {
    await db.run(`UPDATE ${c.table} SET is_active = 1, deleted_at = NULL WHERE id = ?`, [id]);
  } else {
    await db.run(`UPDATE ${c.table} SET is_active = 0, deleted_at = ? WHERE id = ?`, [nowIso(), id]);
  }
  return get(resource, id);
}

/** Child rows that reference this master (used to block hard delete / warn). */
export async function hasActiveReferences(resource, id) {
  const c = cfg(resource);
  const db = getDb();
  for (const [child, def] of Object.entries(RESOURCES)) {
    if (!def.fk) continue;
    for (const [col, ref] of Object.entries(def.fk)) {
      if (ref === c.table) {
        const n = (await db.get(`SELECT COUNT(*) AS c FROM ${def.table} WHERE ${col} = ? AND deleted_at IS NULL`, [id])).c;
        if (n > 0) return true;
      }
    }
  }
  return false;
}

// ---- Backward-compatible helpers used by ticket.service (TASK 002) ----
export async function findTaskType(id) {
  return getDb().get('SELECT * FROM master_task_types WHERE id = ?', [id]);
}
export async function findPriority(id) {
  return getDb().get('SELECT * FROM master_priorities WHERE id = ?', [id]);
}
export async function findWarehouse(id) {
  return getDb().get('SELECT * FROM warehouses WHERE id = ?', [id]);
}
export async function findArea(id) {
  return getDb().get('SELECT * FROM areas WHERE id = ?', [id]);
}
export async function findSlaForTaskType(taskTypeId) {
  return getDb().get('SELECT * FROM sla_config WHERE task_type_id = ? AND is_active = 1', [taskTypeId]);
}

export default {
  RESOURCES, isKnownResource, list, get, validate, create, update, setActive, hasActiveReferences,
  findTaskType, findPriority, findWarehouse, findArea, findSlaForTaskType,
};
