/**
 * Seed the 3 real productivity templates (PICKBIN / CYCLE_COUNT / MARKOUT) + a
 * 4th extensibility template (RECEIVING_TEST) purely as DATA/config — no core
 * code change. Idempotent by template code. Uses the async adapter so it works
 * against BOTH sqlite (dev/test) and PostgreSQL (production) via DB_DRIVER env.
 * Usage: node src/db/seed-templates.js   (set DB_DRIVER=pg for production)
 */
import { getDb } from '../db/adapter.js';
const db = getDb();

const run = (sql, p = []) => db.run(sql, p);
const get = (sql, p = []) => db.get(sql, p);
const ins = (sql, p = []) => db.insert(sql, p);

async function ensureTaskType(code, name) {
  // cek by code ATAU name (seed.js insert task types by name tanpa code dulu —
  // kalau hanya cek code, nama yang sama akan di-insert lagi = DUPLIKAT)
  const ex = await get(
    'SELECT id FROM master_task_types WHERE code=? OR name=? ORDER BY is_active DESC, id ASC LIMIT 1',
    [code, name],
  );
  if (ex) {
    // pastikan baris aktif ini punya code yang benar
    await run('UPDATE master_task_types SET code=?, name=?, is_active=1 WHERE id=?', [code, name, ex.id]);
    return ex.id;
  }
  return ins('INSERT INTO master_task_types (code,name,default_weight,is_active) VALUES (?,?,1,1)', [code, name]);
}
const PUT = await ensureTaskType('PUTAWAY', 'Putaway / Pickbin');
const CYC = await ensureTaskType('CYCLE_COUNT', 'Cycle Count');
const MRK = await ensureTaskType('MARK_OUT', 'Mark Out');
const REC = await ensureTaskType('RECEIVING_TEST', 'Receiving Test');

async function ensureRule(taskTypeId, code, base, perUnit) {
  const ex = await get('SELECT id FROM productivity_rules WHERE task_type_id=? AND is_active=1', [taskTypeId]);
  if (ex) return ex.id;
  const eff = new Date().toISOString().slice(0, 10);
  return ins(
    `INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,min_points,max_points,effective_from,version,is_active)
     VALUES (?,?,?,?,?,?,?,?,1,1)`,
    [`rule_${code}`, taskTypeId, 'pcs', perUnit, base, null, null, eff],
  );
}
await ensureRule(PUT, 'PUTAWAY', 5, 1);
await ensureRule(CYC, 'CYCLE_COUNT', 10, 0);
await ensureRule(MRK, 'MARK_OUT', 2, 0.5);
await ensureRule(REC, 'RECEIVING_TEST', 3, 1);

async function ensureTemplate(code, name, sourceType, sourceShape, taskTypeCode, opts = {}) {
  const ex = await get('SELECT id FROM productivity_templates WHERE code=?', [code]);
  if (ex) return ex.id;
  const eff = new Date().toISOString().slice(0, 10);
  return ins(
    `INSERT INTO productivity_templates (code,name,source_type,source_shape,task_type_code,
       sheet_name,header_row,creates_ticket,grouping,config_json,version,is_active,effective_from)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,1,?)`,
    [code, name, sourceType, sourceShape, taskTypeCode, opts.sheet || null, opts.headerRow || 1,
     opts.createsTicket ? 1 : 0, opts.grouping ? JSON.stringify(opts.grouping) : null,
     opts.config ? JSON.stringify(opts.config) : '{}', eff],
  );
}
async function setMaps(tplId, maps) {
  await run('DELETE FROM productivity_template_mappings WHERE template_id=?', [tplId]);
  for (const m of maps) {
    await ins('INSERT INTO productivity_template_mappings (template_id,excel_column,wipms_field,transform,required) VALUES (?,?,?,?,?)',
      [tplId, m.excel_column, m.wipms_field, m.transform || null, m.required ? 1 : 0]);
  }
}
async function setVals(tplId, vals) {
  await run('DELETE FROM productivity_template_validations WHERE template_id=?', [tplId]);
  for (const v of vals) {
    await ins('INSERT INTO productivity_template_validations (template_id,rule_type,params_json,message,severity) VALUES (?,?,?,?,?)',
      [tplId, v.rule_type, JSON.stringify(v.params || {}), v.message || null, v.severity || 'ERROR']);
  }
}

// ---- PICKBIN (TASK_GENERATION: each row -> ticket + tx) ----
const pic = await ensureTemplate('PICKBIN', 'Pickbin Productivity', 'TICKET', 'TASK_GENERATION', 'PUTAWAY', {
  sheet: 'To be putaway task', headerRow: 1, createsTicket: true,
  config: { ticket_description: 'Pickbin task', priority_id: 2, auto_create_users: true, storage_policy: 'APPEND' },
});
await setMaps(pic, [
  { excel_column: 'Article Code', wipms_field: 'sku', required: true },
  { excel_column: 'Pick bin', wipms_field: 'bin', required: false },
  { excel_column: 'WH', wipms_field: 'warehouse', transform: 'number', required: false },
  { excel_column: 'Received Qty (Picking unit)', wipms_field: 'quantity', transform: 'number', required: false },
  { excel_column: 'Picking Unit', wipms_field: 'unit', required: false },
  { excel_column: 'Receive and palletize time', wipms_field: 'date', transform: 'date', required: false },
  { excel_column: 'Receiving and Palletizing Confirmed By', wipms_field: 'employee', required: true },
]);
await setVals(pic, [
  { rule_type: 'REQUIRED', params: { field: 'employee' }, message: 'Employee wajib' },
  { rule_type: 'EMPLOYEE_EXISTS', params: { field: 'employee' }, message: 'Employee tidak ditemukan' },
]);
// Panji: import TIDAK harus employee terdaftar — auto-create user baru
await run(
  'UPDATE productivity_templates SET config_json=? WHERE id=?',
  [JSON.stringify({ ticket_description: 'Pickbin task', priority_id: 2, auto_create_users: true, storage_policy: 'APPEND' }), pic],
);

// ---- CYCLE_COUNT (TRANSACTIONAL: 1 row = 1 tx) ----
// Panji 2026-08-26: format template BERUBAH — kolom Name (employee),
// Article Code, Bin Code; hanya ambil baris dengan "Adjustments result"
// = Created / No need adjust (EXPIRED & PENDING ADJUSTMENT di-skip).
const cyc = await ensureTemplate('CYCLE_COUNT', 'Cycle Count Productivity', 'EXCEL_IMPORT', 'TRANSACTIONAL', 'CYCLE_COUNT', {
  sheet: null, headerRow: 1, config: { priority_id: 2, quantity_mode: 'row_count', auto_create_users: true, storage_policy: 'APPEND' },
});
await setMaps(cyc, [
  { excel_column: 'Name', wipms_field: 'employee', required: true },
  { excel_column: 'Article Code', wipms_field: 'sku', required: false },
  { excel_column: 'Bin Code', wipms_field: 'bin', required: false },
]);
// update template yang sudah ada: sheet_name=null (pakai sheet pertama) + status_filter baru
await run(
  'UPDATE productivity_templates SET sheet_name=NULL, config_json=?, status_filter=? WHERE id=?',
  [JSON.stringify({ priority_id: 2, quantity_mode: 'row_count', auto_create_users: true, storage_policy: 'APPEND' }),
   JSON.stringify([{ field: 'Adjustments result', op: 'in', value: ['Created', 'No need adjust'] }]), cyc],
);
await setVals(cyc, [
  { rule_type: 'REQUIRED', params: { field: 'employee' }, message: 'Founder wajib' },
  { rule_type: 'EMPLOYEE_EXISTS', params: { field: 'employee' }, message: 'Founder tidak ditemukan' },
]);

// ---- MARKOUT (AGGREGATED: report already aggregated) ----
const mrk = await ensureTemplate('MARKOUT', 'Markout Productivity', 'DAILY_REPORT', 'AGGREGATED', 'MARK_OUT', {
  sheet: 'MarkOut', headerRow: 1, grouping: ['employee', 'date'], config: { metric_field: 'quantity', priority_id: 2 },
});
await setMaps(mrk, [
  { excel_column: 'Tanggal', wipms_field: 'date', transform: 'date', required: false },
  { excel_column: 'Total Qty MO ( Suf )', wipms_field: 'quantity', transform: 'number', required: false },
  { excel_column: 'NIK', wipms_field: 'employee', required: false },
]);
await setVals(mrk, []);

// ---- #4 RECEIVING_TEST (extensibility proof: config only, no core change) ----
const rec = await ensureTemplate('RECEIVING_TEST', 'Receiving Test', 'EXCEL_IMPORT', 'TRANSACTIONAL', 'RECEIVING_TEST', {
  sheet: 'Sheet1', headerRow: 1, config: { priority_id: 2 },
});
await setMaps(rec, [
  { excel_column: 'NIK', wipms_field: 'employee', required: true },
  { excel_column: 'Qty', wipms_field: 'quantity', transform: 'number', required: false },
  { excel_column: 'Tanggal', wipms_field: 'date', transform: 'date', required: false },
]);
await setVals(rec, [
  { rule_type: 'REQUIRED', params: { field: 'employee' }, message: 'NIK wajib' },
  { rule_type: 'EMPLOYEE_EXISTS', params: { field: 'employee' }, message: 'NIK tidak ditemukan' },
]);

console.log('SEED TEMPLATES OK:', { pic, cyc, mrk, rec });
process.exit(0);
