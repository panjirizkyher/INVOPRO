/**
 * 005G — Productivity Template Engine (GENERIC, extensible).
 *
 * HARD RULE (MASTER DIRECTIVE §9, §34, Panji decision):
 *  - NO per-template hardcoded logic (no `if template === 'PICKBIN'`).
 *  - All behavior is DATA: templates + mappings + validations + rules.
 *  - Adding a new template = INSERT config, NOT code change.
 *
 * Pipeline (conceptual):
 *   Source (Excel/API) → Template Resolver → Column Mapping → Validation
 *   → Normalization → Employee Resolution → Task/Transaction Generation
 *   → Productivity Rule → Productivity Transaction → KPI Engine
 *
 * Source shapes supported (§PHASE3):
 *   TRANSACTIONAL     : 1 row = 1 productivity transaction (e.g. CYCLE_COUNT)
 *   TASK_GENERATION   : 1 row = 1 ticket/task, completed later (e.g. PICKBIN)
 *   AGGREGATED        : row/report already aggregated; may not be 1:1 (e.g. MARKOUT)
 */

import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb, nowIso } from '../db/adapter.js';
import ticketService from './ticket.service.js';
import { insertAudit } from '../repositories/audit.repository.js';

const db = getDb();

/** G6: content hash — same bytes = same id, even if the file is renamed. */
function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function hashPassword(pw) {
  return bcrypt.hash(pw, 10);
}

// ---------------------------------------------------------------------------
// Template CRUD
// ---------------------------------------------------------------------------
export async function listTemplates({ includeInactive = false } = {}) {
  if (includeInactive) return db.all('SELECT * FROM productivity_templates ORDER BY code');
  return db.all('SELECT * FROM productivity_templates WHERE is_active = 1 ORDER BY code');
}

export async function getTemplateByCode(code) {
  return db.get('SELECT * FROM productivity_templates WHERE code = ?', [code]);
}

export async function getTemplateById(id) {
  const row = await db.get('SELECT * FROM productivity_templates WHERE id = ?', [id]);
  if (row) {
    if (typeof row.config_json === 'string' && row.config_json) row.config_json = JSON.parse(row.config_json);
    if (typeof row.status_filter === 'string' && row.status_filter) row.status_filter = JSON.parse(row.status_filter);
  }
  return row;
}

export async function createTemplate(p, actorId) {
  const res = await db.insert(
    `INSERT INTO productivity_templates
      (code, name, description, source_type, source_shape, report_type_code, sheet_name,
       header_row, task_type_code, point_rule_code, grouping, creates_ticket, status_filter,
       config_json, version, is_active, effective_from, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,?,?)`,
    [
      p.code, p.name, p.description || null, p.source_type || 'EXCEL_IMPORT',
      p.source_shape || 'TRANSACTIONAL', p.report_type_code || null, p.sheet_name || null,
      p.header_row || 1, p.task_type_code || null, p.point_rule_code || null,
      p.grouping ? JSON.stringify(p.grouping) : null, p.creates_ticket ? 1 : 0,
      p.status_filter || null, p.config_json ? JSON.stringify(p.config_json) : '{}',
      p.effective_from || new Date().toISOString().slice(0, 10), actorId || null,
    ],
  );
  return getTemplateById(res);
}

export async function updateTemplate(id, p, actorId) {
  const cur = await getTemplateById(id);
  if (!cur) throw new Error('TEMPLATE_NOT_FOUND');
  await db.run(
    `UPDATE productivity_templates SET
       name=?, description=?, sheet_name=?, header_row=?, task_type_code=?, point_rule_code=?,
       grouping=?, creates_ticket=?, status_filter=?, config_json=?, updated_by=?, updated_at=?
     WHERE id=?`,
    [
      p.name ?? cur.name, p.description ?? cur.description, p.sheet_name ?? cur.sheet_name,
      p.header_row ?? cur.header_row, p.task_type_code ?? cur.task_type_code,
      p.point_rule_code ?? cur.point_rule_code,
      p.grouping ? JSON.stringify(p.grouping) : cur.grouping,
      p.creates_ticket !== undefined ? (p.creates_ticket ? 1 : 0) : cur.creates_ticket,
      p.status_filter ?? cur.status_filter,
      p.config_json ? JSON.stringify(p.config_json) : cur.config_json,
      actorId || null, new Date().toISOString(), id,
    ],
  );
  return getTemplateById(id);
}

export async function setActive(id, isActive) {
  await db.run('UPDATE productivity_templates SET is_active=? WHERE id=?', [isActive ? 1 : 0, id]);
  return getTemplateById(id);
}

// mappings + validations
export async function setMappings(templateId, mappings) {
  await db.transaction(async () => {
    await db.run('DELETE FROM productivity_template_mappings WHERE template_id=?', [templateId]);
    for (const m of mappings) {
      await db.insert(
        `INSERT INTO productivity_template_mappings (template_id, excel_column, wipms_field, transform, required)
         VALUES (?,?,?,?,?)`,
        [templateId, m.excel_column, m.wipms_field, m.transform || null, m.required ? 1 : 0],
      );
    }
  });
}

export async function setValidations(templateId, validations) {
  await db.transaction(async () => {
    await db.run('DELETE FROM productivity_template_validations WHERE template_id=?', [templateId]);
    for (const v of validations) {
      await db.insert(
        `INSERT INTO productivity_template_validations (template_id, rule_type, params_json, message, severity)
         VALUES (?,?,?,?,?)`,
        [templateId, v.rule_type, JSON.stringify(v.params_json || {}), v.message || null, v.severity || 'ERROR'],
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------
function applyTransform(value, transform) {
  if (value === null || value === undefined) return value;
  const s = String(value).trim();
  switch (transform) {
    case 'trim': return s;
    case 'upper': return s.toUpperCase();
    case 'lower': return s.toLowerCase();
    case 'number': {
      const n = Number(String(value).replace(/[^0-9.\-]/g, ''));
      return Number.isNaN(n) ? null : n;
    }
    case 'date': {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
    case 'actor':
      // Performer attribution: current logged-in user (never invented from source).
      return value;
    default: return s;
  }
}

/**
 * Data-driven row filter (config_json.row_filter or status_filter).
 * Supported ops: blank / not_blank / eq / ne / in / not_in.
 * Field resolved against the RAW excel value first, then normalized.
 */
export function matchesRowFilter(raw, norm, filter) {
  if (!filter) return true;
  const list = Array.isArray(filter) ? filter : [filter];
  for (const f of list) {
    if (!f || !f.field) continue;
    const rawVal = raw[f.field] !== undefined && raw[f.field] !== null ? String(raw[f.field]).trim() : '';
    const val = norm[f.field] !== undefined && norm[f.field] !== null ? String(norm[f.field]).trim() : '';
    const target = val !== '' ? val : rawVal;
    const blank = target === '' || target.toLowerCase() === 'null' || target.toLowerCase() === 'blank' || target.toLowerCase() === 'kosong';
    const op = f.op || 'eq';
    let pass;
    switch (op) {
      case 'blank': pass = blank; break;
      case 'not_blank': pass = !blank; break;
      case 'eq': pass = target.toLowerCase() === String(f.value ?? '').toLowerCase(); break;
      case 'ne': pass = target.toLowerCase() !== String(f.value ?? '').toLowerCase(); break;
      case 'in': pass = (f.value || []).map((x) => String(x).toLowerCase()).includes(target.toLowerCase()); break;
      case 'not_in': pass = !(f.value || []).map((x) => String(x).toLowerCase()).includes(target.toLowerCase()); break;
      default: pass = true;
    }
    if (!pass) return false;
  }
  return true;
}

async function resolveEmployee(ref) {
  if (ref === null || ref === undefined || ref === '') return null;
  // G3: actor attribution passes a raw user id (number) — resolve directly.
  if (typeof ref === 'number' && Number.isInteger(ref) && ref > 0) {
    const u = await db.get('SELECT id FROM users WHERE id = ?', [ref]);
    return u ? u.id : null;
  }
  const s = String(ref).trim();
  // numeric string could be an employee_id (NIK) OR a user id — check both
  if (/^\d+$/.test(s)) {
    const byId = await db.get('SELECT id FROM users WHERE id = ?', [Number(s)]);
    if (byId) return byId.id;
  }
  // Prefer AKTIF account, then any (fix Panji: user punya 2 akun —
  // @invopro.local lama nonaktif vs @guardianinventory.my.id aktif; poin
  // harus jatuh ke akun yang dipakai login, bukan akun nonaktif).
  const pick = (rows) => {
    if (!rows?.length) return null;
    return (rows.find((u) => Number(u.is_active) === 1) || rows[0]).id;
  };
  // 1) employee_id (NIK) 2) email 3) username 4) full_name (case-insensitive)
  let u = await db.all('SELECT id, is_active FROM users WHERE employee_id = ?', [s]);
  let id = pick(u);
  if (id) return id;
  u = await db.all('SELECT id, is_active FROM users WHERE email = ?', [s.toLowerCase()]);
  id = pick(u);
  if (id) return id;
  u = await db.all('SELECT id, is_active FROM users WHERE username = ?', [s]);
  id = pick(u);
  if (id) return id;
  // ILIKE di PG & LIKE di SQLite — keduanya case-insensitive utk ASCII.
  // Pakai COLLATE NOCASE di SQLite; PG ILIKE. Kompatibel via lower().
  u = await db.all('SELECT id, is_active FROM users WHERE lower(full_name) = lower(?)', [s]);
  id = pick(u);
  if (id) return id;
  u = await db.all('SELECT id, is_active FROM users WHERE lower(full_name) LIKE lower(?)', [s]);
  id = pick(u);
  if (id) return id;
  return null;
}

/**
 * Create a user from an excel founder/employee name (PRD §16 auto_create_users).
 * The name comes from real source data (not invented), role = inventory_staff.
 * Email is a deterministic local address; employee_id = NULL (nama bukan NIK —
 * NIK asli diisi admin via menu Pengguna agar export menampilkan NIK benar).
 */
async function createUserFromEmployee(name, cfg) {
  const fullName = String(name).trim().slice(0, 120);
  if (!fullName) return null;
  const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 40);
  const email = `${slug}@invopro.local`;
  const roleRow = await db.get("SELECT id FROM roles WHERE name='inventory_staff' OR name='warehouse_user' ORDER BY id LIMIT 1");
  const roleId = roleRow ? roleRow.id : null;
  // deterministic password: not meant for login, user must be registered properly later
  const passHash = await hashPassword(cfg.auto_user_password || 'ChangeMe123!');
  const id = await db.insert(
    `INSERT INTO users (full_name, email, password_hash, employee_id, role_id, is_active, created_at)
     VALUES (?,?,?,?,?,1,?)`,
    [fullName, email, passHash, null, roleId, nowIso()],
  );
  return id;
}

async function resolveTaskType(code) {
  if (!code) return null;
  const tt = await db.get('SELECT id FROM master_task_types WHERE code = ? AND (deleted_at IS NULL)', [code]);
  return tt ? tt.id : null;
}

/**
 * Resolve a warehouse from: numeric id, code, or name. Falls back to the
 * configured default (cfg.default_warehouse_id) then the first active
 * warehouse — never fabricates one.
 */
async function resolveWarehouse(ref, cfg = {}) {
  if (ref !== null && ref !== undefined && ref !== '') {
    const s = String(ref).trim();
    if (/^\d+$/.test(s)) {
      const byId = await db.get('SELECT id FROM warehouses WHERE id = ?', [Number(s)]);
      if (byId) return byId.id;
    }
    const byCode = await db.get('SELECT id FROM warehouses WHERE code = ?', [s]);
    if (byCode) return byCode.id;
    const byName = await db.get('SELECT id FROM warehouses WHERE name = ?', [s]);
    if (byName) return byName.id;
  }
  if (cfg.default_warehouse_id) {
    const d = await db.get('SELECT id FROM warehouses WHERE id = ?', [Number(cfg.default_warehouse_id)]);
    if (d) return d.id;
  }
  const first = await db.get('SELECT id FROM warehouses WHERE is_active=1 ORDER BY id LIMIT 1');
  return first ? first.id : null;
}

async function resolveRule(taskTypeId) {
  if (!taskTypeId) return null;
  return db.get(
    `SELECT * FROM productivity_rules
     WHERE task_type_id = ? AND is_active = 1
       AND (effective_to IS NULL OR effective_to >= ?)
     ORDER BY version DESC LIMIT 1`,
    [taskTypeId, new Date().toISOString().slice(0, 10)],
  );
}

function computePoints(rule, quantity) {
  if (!rule) return 0;
  let pts = rule.base_points || 0;
  if (rule.points_per_unit && quantity != null && !Number.isNaN(quantity)) {
    pts += rule.points_per_unit * quantity;
  }
  if (rule.min_points != null) pts = Math.max(pts, rule.min_points);
  if (rule.max_points != null) pts = Math.min(pts, rule.max_points);
  return Math.round(pts);
}

// ---------------------------------------------------------------------------
// Core processing (generic — no per-template branch except source_shape switch,
// which is DATA-driven, not template-name-driven)
// ---------------------------------------------------------------------------
export async function processExcel(templateId, buffer, fileName, actorId, storedFile = null) {
  const tpl = await getTemplateById(templateId);
  if (!tpl) throw new Error('TEMPLATE_NOT_FOUND');

  const mappings = await db.all(
    'SELECT * FROM productivity_template_mappings WHERE template_id=?', [templateId],
  );
  const validations = await db.all(
    'SELECT * FROM productivity_template_validations WHERE template_id=?', [templateId],
  );
  const cfg = (tpl.config_json && typeof tpl.config_json === 'object') ? tpl.config_json : {};

  // G6: content-based idempotency — same file bytes = same hash, even if renamed.
  const fileHash = sha256(buffer);

  // PRD §6: create import batch record (traceability KPI -> batch -> file).
  // DB MANAGEMENT: stored_file = nama file UUID di uploads/ (untuk cleanup).
  const jobId = await db.insert(
    `INSERT INTO import_jobs (import_type, filename, uploaded_by, status, total_rows, template_id, storage_policy, file_hash, stored_file, created_at)
     VALUES ('TEMPLATE', ?, ?, 'PROCESSING', 0, ?, ?, ?, ?, ?)`,
    [fileName, actorId || null, tpl.id, cfg.storage_policy || 'APPEND', fileHash, storedFile, nowIso()],
  );

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.getWorksheet(tpl.sheet_name || wb.worksheets[0].name);
  if (!ws) throw new Error('SHEET_NOT_FOUND:' + tpl.sheet_name);

  const headerRow = tpl.header_row || 1;
  const headers = [];
  ws.getRow(headerRow).eachCell((c, i) => { headers[i] = (c.text || '').trim(); });

  const errors = [];
  const produced = [];
  const txRows = [];
  const skipped = [];

  // AGGREGATED: accumulate rows by grouping key, then emit ONE aggregated tx per group
  const aggregatedGroups = new Map();

  // G5: matrix reader — MARKOUT style (rows = metrics, columns = dates).
  // config_json.matrix = { date_header_row: 3, quantity_metric: "Total Qty MO( Suf )",
  //                        metric_rows: { "Total Qty MO( Suf )": "quantity", "Outbound Qty(Suf)": "outbound_qty", ... } }
  const matrixCfg = cfg.matrix;
  const matrixDates = [];
  const matrixAgg = new Map(); // date -> { employee, date, metrics:{}, row }

  if (matrixCfg) {
    const dateRow = ws.getRow(matrixCfg.date_header_row || 3);
    dateRow.eachCell((c, i) => {
      if (i <= 1) return;
      let t = (c.text || '').trim();
      // exceljs may expose a JS Date (or ISO string) — normalize to YYYY-MM-DD
      const raw = c.value;
      if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
        t = raw.toISOString().slice(0, 10);
      } else if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
        t = raw.slice(0, 10);
      } else if (t && /^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4}/.test(t)) {
        const d = new Date(t);
        if (!Number.isNaN(d.getTime())) t = d.toISOString().slice(0, 10);
      }
      if (t && /^\d{4}-\d{2}-\d{2}/.test(t)) matrixDates.push({ col: i, date: t.slice(0, 10) });
    });
  }

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;

    // ---- G5: matrix mode — rows are metrics, columns are dates ----
    if (matrixCfg) {
      const metricName = (row.getCell(1).value);
      const metricKey = metricName && typeof metricName === 'object' ? (metricName.text ?? metricName.result) : metricName;
      const mKey = metricKey ? String(metricKey).trim() : '';
      const metricField = matrixCfg.metric_rows ? matrixCfg.metric_rows[mKey] : null;
      if (!metricField) continue; // row is not a mapped metric (e.g. blank separator)
      for (const d of matrixDates) {
        const v = row.getCell(d.col).value;
        if (v === undefined || v === null || v === '') continue;
        const key = d.date;
        if (!matrixAgg.has(key)) {
          matrixAgg.set(key, { employee: actorId, date: d.date, metrics: {}, row: r });
        }
        const agg = matrixAgg.get(key);
        agg.metrics[metricField] = v;
      }
      continue;
    }

    const raw = {};
    Object.entries(headers).forEach(([i, h]) => { raw[h] = row.getCell(Number(i)).value; });

    // COLUMN MAPPING → normalized
    const norm = {};
    for (const m of mappings) {
      let v = raw[m.excel_column];
      v = applyTransform(v, m.transform);
      norm[m.wipms_field] = v;
    }

    // G3: actor attribution — employee mapping with transform 'actor' uses the
    // current logged-in user (never invented from source data).
    const actorMapping = mappings.find((m) => m.transform === 'actor');
    if (actorMapping) norm.employee = actorId;

    // G1+G2: data-driven row filter (config_json.row_filter or status_filter)
    const rowFilter = cfg.row_filter || tpl.status_filter;
    if (!matchesRowFilter(raw, norm, rowFilter)) {
      skipped.push({ row: r, reason: 'filtered' });
      continue;
    }

    // VALIDATION (data-driven)
    const rowErrors = [];
    for (const v of validations) {
      const fld = v.params_json?.field || 'employee';
      const val = norm[fld];
      switch (v.rule_type) {
        case 'REQUIRED':
          if (val === null || val === '' || val === undefined) rowErrors.push(v.message || `${fld} wajib`);
          break;
        case 'NUMERIC':
          if (val !== null && val !== '' && (Number.isNaN(Number(val)))) rowErrors.push(v.message || `${fld} harus numerik`);
          break;
        case 'DATE':
          if (val && Number.isNaN(new Date(val).getTime())) rowErrors.push(v.message || `${fld} tanggal tidak valid`);
          break;
        case 'EMPLOYEE_EXISTS': {
          // auto_create_users menangani pembuatan user dari nama — jangan
          // tolak row hanya karena user belum terdaftar (PRD §16).
          if (cfg.auto_create_users) break;
          const uid = await resolveEmployee(val);
          if (!uid && v.severity === 'ERROR') rowErrors.push(v.message || `Employee "${val}" tidak ditemukan`);
          break;
        }
        default: break;
      }
    }
    if (rowErrors.length) {
      errors.push({ row: r, errors: rowErrors });
      continue;
    }

    // G6: IDEMPOTENCY — same file bytes + row (content hash, not just filename)
    const dup = await db.get(
      'SELECT id FROM productivity_transactions WHERE file_hash=? AND source_row=? AND is_void=0 LIMIT 1',
      [fileHash, r],
    );
    if (dup) { skipped.push({ row: r, reason: 'duplicate' }); continue; }

    // EMPLOYEE RESOLUTION (PRD §16: auto_create_users creates from real name)
    let userId = await resolveEmployee(norm.employee);
    if (!userId && cfg.auto_create_users && norm.employee) {
      userId = await createUserFromEmployee(norm.employee, cfg);
    }
    if (!userId && tpl.source_shape !== 'AGGREGATED') {
      errors.push({ row: r, errors: ['Employee "' + norm.employee + '" tidak ditemukan'] });
      continue;
    }

    // TASK TYPE + RULE
    const taskTypeId = await resolveTaskType(tpl.task_type_code);
    const rule = await resolveRule(taskTypeId);
    if (!rule) {
      errors.push({ row: r, errors: [`Rule produktivitas tidak ditemukan untuk task_type_code="${tpl.task_type_code}"`] });
      continue;
    }

    if (tpl.source_shape === 'AGGREGATED') {
      // group by config.grouping fields (e.g. ["employee","date"]), sum metric field
      const metricField = cfg.metric_field || 'quantity';
      const gkey = (cfg.grouping || ['employee'])
        .map((f) => String(norm[f] ?? ''))
        .join('|');
      const agg = aggregatedGroups.get(gkey) || { employee: norm.employee, date: norm.date, sum: 0, count: 0, sku: norm.sku, bin: norm.bin };
      agg.sum += Number(norm[metricField] || 0);
      agg.count += 1;
      aggregatedGroups.set(gkey, agg);
      continue;
    }

    // PRD §3/§4: quantity productivity = row count (jumlah pick bin blank) bila
    // quantity_mode='row_count' — bukan received qty (yang hanya konteks).
    let qty = null;
    if (cfg.quantity_mode === 'row_count') qty = 1;
    else qty = norm.quantity != null ? Number(norm.quantity) : null;
    const points = computePoints(rule, qty);
    const period = (norm.date ? String(norm.date).slice(0, 10) : new Date().toISOString().slice(0, 10));

    // TASK GENERATION → spawn REAL ticket via authoritative ticketService
    let ticketId = null;
    if (tpl.creates_ticket && tpl.source_shape === 'TASK_GENERATION') {
      // PRD §I: SOURCE_KEY dedup — same template + excel row must NOT create a
      // second ticket, even when the file is replaced dozens of times a day
      // (file hash changes on every replace, so it cannot be the dedup key).
      const existingTicket = await db.get(
        'SELECT id FROM tickets WHERE source_template_id=? AND source_row=? LIMIT 1',
        [tpl.id, r],
      );
      if (existingTicket) {
        skipped.push({ row: r, reason: 'ticket_exists', ticketId: existingTicket.id });
        continue;
      }
      // warehouse resolved from id/code/name with configured default fallback
      // (excel WH codes like "HNB" are context; default_warehouse_id decides)
      const whId = await resolveWarehouse(norm.warehouse, cfg);
      // description with {field} placeholders substituted from normalized row
      const descTemplate = cfg.ticket_description || `Task dari template ${tpl.code}`;
      const description = descTemplate.replace(/\{(\w+)\}/g, (m, k) => (norm[k] !== undefined && norm[k] !== null ? String(norm[k]) : ''));
      const ticket = await ticketService.createTicket(
        { id: userId, role_id: 1, username: 'importer', full_name: norm.employee || 'Importer' },
        {
          description,
          task_type_id: taskTypeId,
          priority_id: cfg.priority_id || 2,
          warehouse_id: whId,
          quantity: qty,
          unit: norm.unit || null,
          source_template_id: tpl.id,
          source_row: r,
        },
        'template-engine',
      );
      ticketId = ticket?.id ?? null;
    }

    // PRD §19: for TASK_GENERATION with tx_on_import=false, this import only
    // spawns tickets — the productivity transaction comes from the existing
    // ticket flow (CLAIM→COMPLETE). Avoids double counting.
    if (cfg.tx_on_import === false && tpl.creates_ticket) {
      produced.push({ row: r, userId, ticketId, points: null, deferred: true });
      continue;
    }

    txRows.push({
      user_id: userId, template_id: tpl.id, template_version: tpl.version,
      source_type: tpl.source_type, source_id: r, ticket_id: ticketId,
      task_type_id: taskTypeId, warehouse_id: null, area_id: null, priority_id: null,
      quantity: qty, unit: norm.unit || null, rule_id: rule ? rule.id : null,
      rule_version: rule ? rule.version : null, points_earned: points,
      employee_ref: norm.employee || null, sku: norm.sku || null, bin_code: norm.bin || null,
      rule_ppu: rule ? rule.points_per_unit : 0, rule_bp: rule ? rule.base_points : 0,
      source_file: fileName, file_hash: fileHash, source_row: r, work_completed_at: period, period_date: period,
      metadata_json: JSON.stringify({ raw, ticket_id: ticketId, aggregated: false }),
    });
    produced.push({ row: r, userId, ticketId, points });
  }

  // Flush MATRIX groups (MARKOUT) into transactions — one per date, quantity
  // from the configured quantity_metric, all other metrics stored as metadata.
  if (matrixCfg) {
    for (const [dateKey, agg] of matrixAgg) {
      const quantityMetric = matrixCfg.quantity_metric || 'quantity';
      const qty = Number(agg.metrics[quantityMetric] ?? 0);
      // idempotency: same file hash + date
      const dup = await db.get(
        'SELECT id FROM productivity_transactions WHERE file_hash=? AND period_date=? AND is_void=0 LIMIT 1',
        [fileHash, dateKey],
      );
      if (dup) { skipped.push({ row: agg.row, reason: 'duplicate', date: dateKey }); continue; }
      const userId = actorId || await resolveEmployee(agg.employee);
      const taskTypeId = await resolveTaskType(tpl.task_type_code);
      const rule = await resolveRule(taskTypeId);
      if (!rule) { errors.push({ row: agg.row, errors: [`Rule produktivitas tidak ditemukan untuk task_type_code="${tpl.task_type_code}"`] }); continue; }
      const points = computePoints(rule, qty);
      // source_id must be unique per (file, date) — numeric date key (e.g. 20260801)
      const numericDate = Number(dateKey.replace(/\D/g, ''));
      txRows.push({
        user_id: userId, template_id: tpl.id, template_version: tpl.version,
        source_type: tpl.source_type, source_id: numericDate, ticket_id: null,
        task_type_id: taskTypeId, warehouse_id: null, area_id: null, priority_id: null,
        quantity: qty, unit: null, rule_id: rule ? rule.id : null, rule_version: rule ? rule.version : null,
        points_earned: points, employee_ref: String(agg.employee ?? ''), sku: null, bin_code: null,
        rule_ppu: rule ? rule.points_per_unit : 0, rule_bp: rule ? rule.base_points : 0,
        // source_row = numeric date key too (UNIQUE identity uses source_row —
        // metric row number is the SAME for every date in a matrix import)
        source_file: fileName, file_hash: fileHash, source_row: numericDate, work_completed_at: dateKey, period_date: dateKey,
        metadata_json: JSON.stringify({ matrix: true, date: dateKey, metrics: agg.metrics }),
      });
      produced.push({ row: agg.row, userId, aggregated: true, points, date: dateKey });
    }
  }

  // Flush AGGREGATED groups into transactions
  if (tpl.source_shape === 'AGGREGATED') {
    let aggIdx = 0;
    for (const [gkey, agg] of aggregatedGroups) {
      const userId = await resolveEmployee(agg.employee);
      const taskTypeId = await resolveTaskType(tpl.task_type_code);
      const rule = await resolveRule(taskTypeId);
      if (!rule) { errors.push({ row: null, errors: [`Rule produktivitas tidak ditemukan untuk task_type_code="${tpl.task_type_code}"`] }); continue; }
      const qty = agg.sum;
      const points = computePoints(rule, qty);
      const period = (agg.date ? String(agg.date).slice(0, 10) : new Date().toISOString().slice(0, 10));
      txRows.push({
        user_id: userId, template_id: tpl.id, template_version: tpl.version,
        source_type: tpl.source_type, source_id: ++aggIdx, ticket_id: null,
        task_type_id: taskTypeId, warehouse_id: null, area_id: null, priority_id: null,
        quantity: qty, unit: null, rule_id: rule ? rule.id : null, rule_version: rule ? rule.version : null,
        points_earned: points, employee_ref: agg.employee, sku: agg.sku, bin_code: agg.bin,
        rule_ppu: rule ? rule.points_per_unit : 0, rule_bp: rule ? rule.base_points : 0,
        source_file: fileName, file_hash: fileHash, source_row: agg.row || 0, work_completed_at: period, period_date: period,
        metadata_json: JSON.stringify({ grouped_by: gkey, row_count: agg.count, aggregated: true, metric: agg.metric || null }),
      });
      produced.push({ row: null, userId, aggregated: true, points });
    }
  }

  // INSERT transactions atomically (rollback on any failure → no half tx)
  await db.transaction(async () => {
    for (const tx of txRows) {
      await db.insert(
        `INSERT INTO productivity_transactions
          (user_id, source_type, source_id, ticket_id, task_type_id, warehouse_id, area_id, priority_id,
           quantity, unit, rule_id, rule_version, points_per_unit_snapshot, base_points_snapshot,
           points_earned, employee_ref, sku, bin_code, template_id, template_version,
           source_file, file_hash, source_row, work_completed_at, period_date, metadata_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          tx.user_id, tx.source_type, tx.source_id, tx.ticket_id, tx.task_type_id, tx.warehouse_id,
          tx.area_id, tx.priority_id, tx.quantity, tx.unit, tx.rule_id, tx.rule_version,
          tx.rule_ppu, tx.rule_bp,
          tx.points_earned, tx.employee_ref, tx.sku, tx.bin_code, tx.template_id, tx.template_version,
          tx.source_file, tx.file_hash, tx.source_row, tx.work_completed_at, tx.period_date, tx.metadata_json,
        ],
      );
    }
  });

  // PRD §6: finalize import batch + link transactions to it.
  const status = errors.length ? 'PARTIAL' : 'DONE';
  await db.run(
    `UPDATE import_jobs SET status=?, total_rows=?, valid_rows=?, invalid_rows=?,
       processed_rows=?, skipped_rows=?, error_rows=?, completed_at=?
     WHERE id=?`,
    [status, txRows.length + errors.length + skipped.length, txRows.length, errors.length,
      txRows.length, skipped.length, errors.length, nowIso(), jobId],
  );
  await db.run(
    'UPDATE productivity_transactions SET import_batch_id=? WHERE file_hash=? AND is_void=0',
    [jobId, fileHash],
  );

  // AUDIT (real, not mock)
  await insertAudit({
    userId: actorId || null,
    action: 'TEMPLATE_PROCESS',
    entity: 'productivity_templates',
    entityId: tpl.id,
    changes: { template_code: tpl.code, file: fileName, processed: txRows.length, errors: errors.length, skipped: skipped.length, import_batch_id: jobId },
    ip: 'template-engine',
  });

  return { import_batch_id: jobId, processed: txRows.length, errors, skipped, produced };
}

/**
 * G7: PREVIEW — read workbook, apply mapping + row filter + validation,
 * return normalized rows + per-row errors WITHOUT inserting anything.
 * Same code path as processExcel (no per-template branches).
 */
export async function previewExcel(templateId, buffer, actorId) {
  const tpl = await getTemplateById(templateId);
  if (!tpl) throw new Error('TEMPLATE_NOT_FOUND');

  const mappings = await db.all('SELECT * FROM productivity_template_mappings WHERE template_id=?', [templateId]);
  const validations = await db.all('SELECT * FROM productivity_template_validations WHERE template_id=?', [templateId]);
  const cfg = (tpl.config_json && typeof tpl.config_json === 'object') ? tpl.config_json : {};

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.getWorksheet(tpl.sheet_name || wb.worksheets[0].name);
  if (!ws) throw new Error('SHEET_NOT_FOUND:' + tpl.sheet_name);

  const headerRow = tpl.header_row || 1;
  const headers = [];
  ws.getRow(headerRow).eachCell((c, i) => { headers[i] = (c.text || '').trim(); });

  const rows = [];
  const errors = [];
  const matrixCfg = cfg.matrix;

  // matrix preview: one line per date, metrics summarized
  if (matrixCfg) {
    const dates = [];
    const dateRow = ws.getRow(matrixCfg.date_header_row || 3);
    dateRow.eachCell((c, i) => {
      if (i <= 1) return;
      let t = (c.text || '').trim();
      const raw = c.value;
      if (raw instanceof Date && !Number.isNaN(raw.getTime())) t = raw.toISOString().slice(0, 10);
      else if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) t = raw.slice(0, 10);
      else if (t && /^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4}/.test(t)) {
        const d = new Date(t);
        if (!Number.isNaN(d.getTime())) t = d.toISOString().slice(0, 10);
      }
      if (t && /^\d{4}-\d{2}-\d{2}/.test(t)) dates.push({ col: i, date: t.slice(0, 10) });
    });
    const metricsByDate = new Map();
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      if (!row.hasValues) continue;
      const metricName = row.getCell(1).value;
      const mKey = metricName && typeof metricName === 'object' ? (metricName.text ?? metricName.result) : metricName;
      const metricField = matrixCfg.metric_rows ? matrixCfg.metric_rows[String(mKey || '').trim()] : null;
      if (!metricField) continue;
      for (const d of dates) {
        const v = row.getCell(d.col).value;
        if (v === undefined || v === null || v === '') continue;
        const key = d.date;
        if (!metricsByDate.has(key)) metricsByDate.set(key, {});
        metricsByDate.get(key)[metricField] = v;
      }
    }
    const qMetric = matrixCfg.quantity_metric || 'quantity';
    for (const [date, metrics] of metricsByDate) {
      const qty = Number(metrics[qMetric] ?? 0);
      rows.push({ row: 0, date, quantity: qty, metrics, employee: actorId });
      if (!qty) errors.push({ row: 0, errors: [`Quantity (${qMetric}) kosong untuk tanggal ${date}`] });
    }
    return { template: tpl.code, shape: tpl.source_shape, sheet: tpl.sheet_name, totalRows: rows.length, valid: rows.length, invalid: 0, rows, errors };
  }

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;
    const raw = {};
    Object.entries(headers).forEach(([i, h]) => { raw[h] = row.getCell(Number(i)).value; });
    const norm = {};
    for (const m of mappings) norm[m.wipms_field] = applyTransform(raw[m.excel_column], m.transform);
    const actorMapping = mappings.find((m) => m.transform === 'actor');
    if (actorMapping) norm.employee = actorId;

    const rowFilter = cfg.row_filter || tpl.status_filter;
    if (!matchesRowFilter(raw, norm, rowFilter)) { errors.push({ row: r, errors: ['Filtered out (tidak memenuhi kondisi template)'], filtered: true }); continue; }

    const rowErrors = [];
    for (const v of validations) {
      const fld = v.params_json?.field || 'employee';
      const val = norm[fld];
      switch (v.rule_type) {
        case 'REQUIRED':
          if (val === null || val === '' || val === undefined) rowErrors.push(v.message || `${fld} wajib`);
          break;
        case 'NUMERIC':
          if (val !== null && val !== '' && Number.isNaN(Number(val))) rowErrors.push(v.message || `${fld} harus numerik`);
          break;
        case 'DATE':
          if (val && Number.isNaN(new Date(val).getTime())) rowErrors.push(v.message || `${fld} tanggal tidak valid`);
          break;
        default: break;
      }
    }
    if (rowErrors.length) { errors.push({ row: r, errors: rowErrors }); continue; }
    rows.push({ row: r, ...norm });
  }
  return {
    template: tpl.code, shape: tpl.source_shape, sheet: tpl.sheet_name,
    totalRows: rows.length + errors.filter((e) => !e.filtered).length, valid: rows.length,
    invalid: errors.filter((e) => !e.filtered).length, rows,
    errors: errors.filter((e) => !e.filtered),
  };
}
