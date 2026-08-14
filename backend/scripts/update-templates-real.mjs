/**
 * One-shot: update the 3 real templates with mappings/config matching the ACTUAL
 * Excel files (G4) + actor attribution (G3) + row filters (G1/G2) + matrix (G5).
 * Excel column names verified against the real files:
 *  - Pickbin: WH | Pick bin | Pick bin Storage type | Article Code | Article Name | DropZone
 *             | Container Code | Carton Qty. | Carton Unit | Received Qty (Picking unit)
 *             | Picking Unit | Inbound Putaway Identifier | Stay time
 *             | Receiving and Palletizing Confirmed By | Receive and palletize time
 *  - Adjustment: ID | Warehouse | WO number | Task num | Task line item number | Status
 *             | Approval Status | Task type | Article Code | Article name | Planned Qty.
 *             | Planned amount of stock loss and gain | Actual cfm. Qty.
 *             | Actual Loss/Gain Amount | ... (57 cols)
 *  - Markout: matrix rows: Outbound Qty(Suf) | Persentage | Total Sku MO |
 *             Total Qty MO( Suf ) | Total Qty MO in Pharmacy | Total Qty MO in H&B
 *             | Total Value MO | Qty Item Reason MO | reasons | % Item MO | Total %
 */
import { getDb } from '../src/db/adapter.js';

const db = getDb();

async function setTemplate(code, patch) {
  const t = await db.get('SELECT id FROM productivity_templates WHERE code=?', [code]);
  if (!t) { console.log('MISSING TEMPLATE', code); return; }
  const sets = [];
  const vals = [];
  for (const [k, v] of Object.entries(patch)) {
    sets.push(`${k}=?`);
    vals.push(v === undefined ? null : v);
  }
  vals.push(t.id);
  await db.run(`UPDATE productivity_templates SET ${sets.join(',')} WHERE id=?`, vals);
  console.log('UPDATED', code);
}

async function setMappings(code, mappings) {
  const t = await db.get('SELECT id FROM productivity_templates WHERE code=?', [code]);
  await db.run('DELETE FROM productivity_template_mappings WHERE template_id=?', [t.id]);
  for (const m of mappings) {
    await db.insert(
      'INSERT INTO productivity_template_mappings (template_id, excel_column, wipms_field, transform, required) VALUES (?,?,?,?,?)',
      [t.id, m.excel_column, m.wipms_field, m.transform || null, m.required ? 1 : 0],
    );
  }
  console.log('MAPPINGS', code, mappings.length);
}

async function setValidations(code, validations) {
  const t = await db.get('SELECT id FROM productivity_templates WHERE code=?', [code]);
  await db.run('DELETE FROM productivity_template_validations WHERE template_id=?', [t.id]);
  for (const v of validations) {
    await db.insert(
      'INSERT INTO productivity_template_validations (template_id, rule_type, params_json, message, severity) VALUES (?,?,?,?,?)',
      [t.id, v.rule_type, JSON.stringify(v.params_json || {}), v.message || null, v.severity || 'ERROR'],
    );
  }
  console.log('VALIDATIONS', code, validations.length);
}

// ---------------------------------------------------------------- PICKBIN
await setTemplate('PICKBIN', {
  source_type: 'EXCEL_IMPORT',
  source_shape: 'TASK_GENERATION',
  sheet_name: 'To be putaway task',
  header_row: 1,
  task_type_code: 'PUTAWAY',
  point_rule_code: null,
  creates_ticket: 1,
  status_filter: null,
  config_json: JSON.stringify({
    // Deskripsi ticket menampilkan lokasi BIN (storage type) + artikel (Panji)
    ticket_description: 'Pickbin task: {article_name} ({sku}) — Lokasi BIN: {storage_type}, Container: {container_code}, Qty: {received_qty} {unit}',
    priority_id: 2,
    // G1: PRIMARY CONDITION — only rows where Pick bin is blank are candidates
    row_filter: [{ field: 'Pick bin', op: 'blank' }],
    // Storage policy (PRD §3): file berisi aktivitas harian per-row (bukan
    // cumulative snapshot) -> APPEND. KPI ledger tidak pernah di-reset.
    storage_policy: 'APPEND',
    // quantity productivity = jumlah pick bin blank (1 per row), bukan received qty
    quantity_mode: 'row_count',
    // PRD §19: import hanya membuat TICKET — transaction dari CLAIM→COMPLETE
    tx_on_import: false,
  }),
});
await setMappings('PICKBIN', [
  { excel_column: 'WH', wipms_field: 'warehouse', required: 0 },
  { excel_column: 'Pick bin Storage type', wipms_field: 'storage_type', required: 0 },
  { excel_column: 'Article Code', wipms_field: 'sku', required: 1 },
  { excel_column: 'Article Name', wipms_field: 'article_name', required: 0 },
  { excel_column: 'Container Code', wipms_field: 'container_code', required: 0 },
  { excel_column: 'Carton Qty.', wipms_field: 'carton_qty', transform: 'number', required: 0 },
  { excel_column: 'Carton Unit', wipms_field: 'carton_unit', required: 0 },
  { excel_column: 'Received Qty (Picking unit)', wipms_field: 'received_qty', transform: 'number', required: 0 },
  { excel_column: 'Picking Unit', wipms_field: 'unit', required: 0 },
  { excel_column: 'Inbound Putaway Identifier', wipms_field: 'inbound_identifier', required: 0 },
  { excel_column: 'Receive and palletize time', wipms_field: 'date', transform: 'date', required: 0 },
  // G3: performer = current logged-in user (never invented from source)
  { excel_column: 'Article Code', wipms_field: 'employee', transform: 'actor', required: 0 },
]);
await setValidations('PICKBIN', [
  { rule_type: 'REQUIRED', params_json: { field: 'sku' }, severity: 'ERROR' },
  { rule_type: 'NUMERIC', params_json: { field: 'quantity' }, severity: 'ERROR' },
]);

// ---------------------------------------------------------------- CYCLE_COUNT (Adjustment)
await setTemplate('CYCLE_COUNT', {
  source_type: 'EXCEL_IMPORT',
  source_shape: 'TRANSACTIONAL',
  sheet_name: 'Stock Gain or Loss Task',
  header_row: 1,
  task_type_code: 'CYCLE_COUNT',
  point_rule_code: null,
  creates_ticket: 0,
  // G2: filter per PANDUAN — Approval Status=Approved, Status in Create/Confirm, exclude cancel/pending
  status_filter: JSON.stringify([
    { field: 'Approval Status', op: 'eq', value: 'Approved' },
    { field: 'Status', op: 'in', value: ['Created', 'Create', 'Confirmed', 'Confirm'] },
  ]),
  config_json: JSON.stringify({
    priority_id: 2,
    storage_policy: 'APPEND',
    // PANDUAN MENGHITUNG KPI: hitung total status create+confirm yg approved.
    // quantity productivity = jumlah row/bin valid (row_count), Actual
    // Loss/Gain Amount = metrik report (disimpan di metadata, bukan quantity
    // productivity — kalau dipakai quantity, poin jadi absurd: rupiah x ppu).
    quantity_mode: 'row_count',
    // KPI PER FOUNDER: user dibuat otomatis dari nama founder di kolom Founder
    auto_create_users: true,
  }),
});
await setMappings('CYCLE_COUNT', [
  { excel_column: 'ID', wipms_field: 'source_id', transform: 'number', required: 1 },
  { excel_column: 'Warehouse', wipms_field: 'warehouse_code', required: 0 },
  { excel_column: 'WO number', wipms_field: 'wo_number', required: 0 },
  { excel_column: 'Task num', wipms_field: 'task_number', required: 0 },
  { excel_column: 'Status', wipms_field: 'status', required: 0 },
  { excel_column: 'Approval Status', wipms_field: 'approval_status', required: 0 },
  { excel_column: 'Task type', wipms_field: 'task_type', required: 0 },
  { excel_column: 'Article Code', wipms_field: 'sku', required: 0 },
  { excel_column: 'Article name', wipms_field: 'article_name', required: 0 },
  { excel_column: 'Actual cfm. Qty.', wipms_field: 'qty_confirmed', transform: 'number', required: 0 },
  { excel_column: 'Actual Loss/Gain Amount', wipms_field: 'quantity', transform: 'number', required: 0 },
  // Kolom Founder (kolom 54 di file asli) = user yang mengerjakan cycle count.
  // KPI dihitung PER FOUNDER (contoh: FARHAN ZUHAENI = 32). User auto-create
  // dari nama founder bila belum terdaftar (config auto_create_users).
  { excel_column: 'Founder', wipms_field: 'employee', required: 1 },
]);
await setValidations('CYCLE_COUNT', [
  { rule_type: 'REQUIRED', params_json: { field: 'source_id' }, severity: 'ERROR' },
]);

// ---------------------------------------------------------------- MARKOUT (matrix)
await setTemplate('MARKOUT', {
  source_type: 'DAILY_REPORT',
  source_shape: 'AGGREGATED',
  sheet_name: 'MarkOut',
  header_row: 1,
  task_type_code: 'MARK_OUT',
  point_rule_code: null,
  creates_ticket: 0,
  status_filter: null,
  config_json: JSON.stringify({
    priority_id: 2,
    storage_policy: 'APPEND',
    // G5: matrix — rows are metrics, columns are dates
    matrix: {
      date_header_row: 3,
      quantity_metric: 'quantity',
      metric_rows: {
        'Outbound Qty(Suf)': 'outbound_qty',
        'Persentage': 'percentage',
        'Total Sku MO': 'total_sku_mo',
        'Total Qty MO( Suf )': 'quantity',
        'Total Qty MO in Pharmacy': 'total_qty_mo_pharmacy',
        'Total Qty MO in H&B': 'total_qty_mo_hb',
        'Total Value MO': 'total_value_mo',
        '- Picker & Checker Not Take Product': 'reason_picker_checker',
        '- Not Found Product on Pickbin & Reserve': 'reason_not_found',
        '- No Let Down Activity/ Late Letdown': 'reason_no_letdown',
        '- Wrong Put Away': 'reason_wrong_putaway',
        '- No Licence pharmacy': 'reason_no_licence',
      },
    },
  }),
});
// MARKOUT: performer = actor (DAILY_REPORT handled in engine), no excel mappings needed
await setMappings('MARKOUT', []);
await setValidations('MARKOUT', []);

console.log('DONE');
process.exit(0);
