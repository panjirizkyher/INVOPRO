import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import { getDb, getDriver } from '../src/db/adapter.js';
import { processExcel } from '../src/services/templateEngine.service.js';

const db = getDb();

// MARKOUT end-to-end on BOTH drivers — regression for the datetime('now')
// SQLite-only bug that crashed processExcel on PostgreSQL (import_jobs insert).
beforeAll(async () => {
  // SQLite test DB: template tables live in migrations/002 (not db.js DDL);
  // apply-migrations.js calls process.exit, so run it as a child process.
  if (getDriver() === 'sqlite') {
    const { execSync } = await import('node:child_process');
    execSync('node src/db/apply-migrations.js', { cwd: process.cwd(), stdio: 'pipe' });
  }
  const { seedTestData } = await import('./fixtures.js');
  await seedTestData();
  // task type MARK_OUT + rule (kalau belum ada di fixtures)
  let tt = await db.get("SELECT id FROM master_task_types WHERE code='MARK_OUT'");
  if (!tt) {
    tt = { id: await db.insert(
      `INSERT INTO master_task_types (name,code,category,default_unit,requires_quantity,allows_custom_name,display_order) VALUES ('Mark Out','MARK_OUT','MO','EA',0,0,3)`,
    ) };
  }
  const rule = await db.get('SELECT id FROM productivity_rules WHERE task_type_id=? AND is_active=1', [tt.id]);
  if (!rule) {
    await db.insert(
      `INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,min_points,max_points,effective_from,version,is_active,created_by)
       VALUES ('rule_MARKOUT',?, 'pcs', 50, 0, NULL, NULL, '2026-08-01', 1, 1, 1)`,
      [tt.id],
    );
  }
  // template MARKOUT
  let tpl = await db.get("SELECT id FROM productivity_templates WHERE code='MARKOUT'");
  if (!tpl) {
    tpl = { id: await db.insert(
      `INSERT INTO productivity_templates (code,name,source_type,source_shape,report_type_code,sheet_name,header_row,task_type_code,creates_ticket,is_active,version,effective_from,config_json)
       VALUES ('MARKOUT','Markout','DAILY_REPORT','AGGREGATED','MARKOUT','MarkOut',3,'MARK_OUT',0,1,1,?,?)`,
      ['2026-08-01', JSON.stringify({
        matrix: {
          date_header_row: 3,
          metric_rows: {
            'Total Qty MO (Suf)': 'quantity',
            'Outbound Qty (Suf)': 'outbound_qty',
            'Total Sku MO': 'total_sku_mo',
          },
        },
        storage_policy: 'APPEND',
        quantity_metric: 'quantity',
      })],
    ) };
  }
  // mapping matrix metrics (supaya matrix reader dapat)
  const m = await db.get('SELECT id FROM productivity_template_mappings WHERE template_id=? LIMIT 1', [tpl.id]);
  if (!m) {
    await db.insert(`INSERT INTO productivity_template_mappings (template_id, excel_column, wipms_field, required) VALUES (?,?,?,0)`, [tpl.id, 'Tanggal', 'date']);
  }
});

describe('template engine — processExcel dialect portability', () => {
  it('MARKOUT process works on both SQLite and PG (datetime fix)', async () => {
    const tpl = await db.get("SELECT id FROM productivity_templates WHERE code='MARKOUT'");
    expect(tpl).not.toBeNull();
    const su = await db.get('SELECT id FROM users ORDER BY id LIMIT 1');
    expect(su).not.toBeNull();
    const buf = fs.readFileSync('C:/Users/USER/Desktop/report kpi/Report Markout.xlsx');
    const res = await processExcel(tpl.id, buf, 'Report Markout.xlsx', su.id);
    expect(res.processed).toBeGreaterThan(0);
    expect(res.errors.length).toBe(0);
    const job = await db.get('SELECT id, status, processed_rows FROM import_jobs ORDER BY id DESC LIMIT 1');
    expect(job).not.toBeNull();
    expect(['DONE', 'PARTIAL']).toContain(job.status);
    expect(Number(job.processed_rows)).toBeGreaterThan(0);
    // tx created with points (rule MARK_OUT 50/unit)
    const tx = await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE template_id=? AND is_void=0', [tpl.id]);
    expect(Number(tx.c)).toBeGreaterThan(0);
  });
});
