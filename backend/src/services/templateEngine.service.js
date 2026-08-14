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
import { getDb } from '../db/adapter.js';
import ticketService from './ticket.service.js';
import { insertAudit } from '../repositories/audit.repository.js';

const db = getDb();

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
  return db.get('SELECT * FROM productivity_templates WHERE id = ?', [id]);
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
    default: return s;
  }
}

async function resolveEmployee(ref) {
  if (!ref) return null;
  const s = String(ref).trim();
  // 1) employee_id (NIK) 2) email 3) username 4) full_name ILIKE
  let u = await db.get('SELECT id FROM users WHERE employee_id = ?', [s]);
  if (u) return u.id;
  u = await db.get('SELECT id FROM users WHERE email = ?', [s.toLowerCase()]);
  if (u) return u.id;
  u = await db.get('SELECT id FROM users WHERE username = ?', [s]);
  if (u) return u.id;
  u = await db.get('SELECT id FROM users WHERE full_name LIKE ?', [s]);
  if (u) return u.id;
  return null;
}

async function resolveTaskType(code) {
  if (!code) return null;
  const tt = await db.get('SELECT id FROM master_task_types WHERE code = ? AND (deleted_at IS NULL)', [code]);
  return tt ? tt.id : null;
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
export async function processExcel(templateId, buffer, fileName, actorId) {
  const tpl = await getTemplateById(templateId);
  if (!tpl) throw new Error('TEMPLATE_NOT_FOUND');

  const mappings = await db.all(
    'SELECT * FROM productivity_template_mappings WHERE template_id=?', [templateId],
  );
  const validations = await db.all(
    'SELECT * FROM productivity_template_validations WHERE template_id=?', [templateId],
  );
  const cfg = (tpl.config_json && typeof tpl.config_json === 'object') ? tpl.config_json : {};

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

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;
    const raw = {};
    Object.entries(headers).forEach(([i, h]) => { raw[h] = row.getCell(Number(i)).value; });

    // COLUMN MAPPING → normalized
    const norm = {};
    for (const m of mappings) {
      let v = raw[m.excel_column];
      v = applyTransform(v, m.transform);
      norm[m.wipms_field] = v;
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

    // IDEMPOTENCY: skip if same file+row already produced a non-void tx
    const dup = await db.get(
      'SELECT id FROM productivity_transactions WHERE source_file=? AND source_row=? AND is_void=0 LIMIT 1',
      [fileName, r],
    );
    if (dup) { skipped.push({ row: r, reason: 'duplicate' }); continue; }

    // EMPLOYEE RESOLUTION
    const userId = await resolveEmployee(norm.employee);
    if (!userId && tpl.source_shape !== 'AGGREGATED') {
      errors.push({ row: r, errors: [`Employee "${norm.employee}" tidak ditemukan`] });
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

    const qty = norm.quantity != null ? Number(norm.quantity) : null;
    const points = computePoints(rule, qty);
    const period = (norm.date ? String(norm.date).slice(0, 10) : new Date().toISOString().slice(0, 10));

    // TASK GENERATION → spawn REAL ticket via authoritative ticketService
    let ticketId = null;
    if (tpl.creates_ticket && tpl.source_shape === 'TASK_GENERATION') {
      const whId = norm.warehouse != null ? Number(norm.warehouse) : null;
      const ticket = await ticketService.createTicket(
        { id: userId, role_id: 1, username: 'importer', full_name: norm.employee || 'Importer' },
        {
          description: cfg.ticket_description || `Task dari template ${tpl.code}: ${norm.sku || norm.bin || ''}`,
          task_type_id: taskTypeId,
          priority_id: cfg.priority_id || 2,
          warehouse_id: whId,
          quantity: qty,
          unit: norm.unit || null,
        },
        'template-engine',
      );
      ticketId = ticket?.id ?? null;
    }

    txRows.push({
      user_id: userId, template_id: tpl.id, template_version: tpl.version,
      source_type: tpl.source_type, source_id: r, ticket_id: ticketId,
      task_type_id: taskTypeId, warehouse_id: null, area_id: null, priority_id: null,
      quantity: qty, unit: norm.unit || null, rule_id: rule ? rule.id : null,
      rule_version: rule ? rule.version : null, points_earned: points,
      employee_ref: norm.employee || null, sku: norm.sku || null, bin_code: norm.bin || null,
      rule_ppu: rule ? rule.points_per_unit : 0, rule_bp: rule ? rule.base_points : 0,
      source_file: fileName, source_row: r, work_completed_at: period, period_date: period,
      metadata_json: JSON.stringify({ raw, ticket_id: ticketId, aggregated: false }),
    });
    produced.push({ row: r, userId, ticketId, points });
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
        source_file: fileName, source_row: 0, work_completed_at: period, period_date: period,
        metadata_json: JSON.stringify({ grouped_by: gkey, row_count: agg.count, aggregated: true }),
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
           source_file, source_row, work_completed_at, period_date, metadata_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          tx.user_id, tx.source_type, tx.source_id, tx.ticket_id, tx.task_type_id, tx.warehouse_id,
          tx.area_id, tx.priority_id, tx.quantity, tx.unit, tx.rule_id, tx.rule_version,
          tx.rule_ppu, tx.rule_bp,
          tx.points_earned, tx.employee_ref, tx.sku, tx.bin_code, tx.template_id, tx.template_version,
          tx.source_file, tx.source_row, tx.work_completed_at, tx.period_date, tx.metadata_json,
        ],
      );
    }
  });

  // AUDIT (real, not mock)
  await insertAudit({
    userId: actorId || null,
    action: 'TEMPLATE_PROCESS',
    entity: 'productivity_templates',
    entityId: tpl.id,
    changes: { template_code: tpl.code, file: fileName, processed: txRows.length, errors: errors.length, skipped: skipped.length },
    ip: 'template-engine',
  });

  return { processed: txRows.length, errors, skipped, produced };
}
