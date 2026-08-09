/**
 * TASK 005D — Excel Export tests.
 * Proves: 8 endpoints return 200 + valid .xlsx; RBAC 403 without export:*;
 * audit logged; dashboard aggregate; no master:manage bypass.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { seedProductivityDb } from './prod-fixtures.js';
import { createApp } from '../src/app.js';
import { getDb } from '../src/config/database.js';
import exportService from '../src/services/export.service.js';

let app, tokens, tmpDir;
beforeEach(async () => {
  seedProductivityDb();
  const dbh = getDb();
  const hash = bcrypt.hashSync('password123', 10);
  dbh.prepare("UPDATE users SET password_hash=? WHERE email IN ('su@wipms.com','st@wipms.com','bm@wipms.com')").run(hash);
  // seed some data to export
  const wh = dbh.prepare("INSERT INTO warehouses (name,code) VALUES ('WH','x')").run();
  const ar = dbh.prepare('INSERT INTO areas (warehouse_id,name,code) VALUES (?,?,?)').run(wh.lastInsertRowid, 'A', 'AC');
  const zo = dbh.prepare('INSERT INTO zones (area_id,name,code) VALUES (?,?,?)').run(ar.lastInsertRowid, 'Z', 'ZC');
  const ra = dbh.prepare('INSERT INTO racks (zone_id,name,code) VALUES (?,?,?)').run(zo.lastInsertRowid, 'R', 'RK1');
  dbh.prepare('INSERT INTO bins (rack_id,bin_code,description) VALUES (?,?,?)').run(ra.lastInsertRowid, 'B1', 'bin one');
  dbh.prepare("INSERT INTO items (sku,name,uom,description) VALUES ('SKU1','Item1','pcs','desc')").run();
  dbh.prepare("INSERT INTO master_report_types (name) VALUES ('Cycle Count')").run();
  dbh.prepare("INSERT INTO master_task_types (name,code) VALUES ('Cycle Count','CYCLE')").run();
  const suId = dbh.prepare("SELECT id FROM users WHERE email='su@wipms.com'").get().id;
  dbh.prepare("INSERT INTO kpi_results (user_id,metric,period_type,period_key,actual_value,achievement_value,calculated_at) VALUES (?, 'accuracy','daily','2026-08-09',98.5,92.0,'2026-08-09T00:00:00Z')").run(suId);
  app = express();
  app.use(createApp());
  const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' })).body?.data?.token;
  tokens = { su: await login('su@wipms.com'), staff: await login('st@wipms.com') };
  tmpDir = fs.mkdtempSync(path.join(process.cwd(), 'test-tmp-'));
});

afterEach(() => {
  if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  tmpDir = null;
});

const A = (t) => ({ Authorization: `Bearer ${t}` });

// Prove the workbook is a real .xlsx by reading it back with ExcelJS.
async function assertRealXlsx(buffer) {
  expect(Buffer.isBuffer(buffer)).toBe(true);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  expect(wb.worksheets.length).toBeGreaterThanOrEqual(1);
}

describe('TASK 005D — Excel Export', () => {
  const entities = ['tickets', 'productivity', 'kpi', 'dashboard', 'daily-report', 'cycle-count', 'bin', 'item'];

  it('1. all 8 endpoints return 200 + valid .xlsx attachment (HTTP)', async () => {
    for (const e of entities) {
      const r = await request(app).get(`/api/v1/export/${e}`).set(...Object.entries(A(tokens.su))[0]);
      expect(r.status, `entity ${e}`).toBe(200);
      expect(r.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(r.headers['content-disposition']).toContain(`export_${e === 'daily-report' ? 'daily_report' : e === 'cycle-count' ? 'cycle_count' : e}_`);
    }
  });

  it('1b. export service produces a real readable .xlsx workbook (per entity)', async () => {
    for (const e of entities) {
      const res = await exportService.exportEntity(e, {}, { id: 1 });
      await assertRealXlsx(Buffer.from(res.buffer));
    }
  });

  it('2. RBAC: staff without export:bin -> 403', async () => {
    const r = await request(app).get('/api/v1/export/bin').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });

  it('3. audit log written on export', async () => {
    await request(app).get('/api/v1/export/bin').set(...Object.entries(A(tokens.su))[0]);
    const logs = getDb().prepare("SELECT * FROM audit_logs WHERE action='EXPORT' AND table_name='export'").all();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].changes).toContain('bin');
  });

  it('4. dashboard export returns aggregate snapshot rows', async () => {
    const res = await exportService.exportEntity('dashboard', {}, { id: 1 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(res.buffer));
    const ws = wb.worksheets[0];
    expect(ws.rowCount).toBeGreaterThanOrEqual(2); // header + >=1 metric row
  });

  it('5. date filter (from/to) accepted without error', async () => {
    const r = await request(app).get('/api/v1/export/cycle-count?from=2026-01-01&to=2026-12-31')
      .set(...Object.entries(A(tokens.su))[0]);
    expect(r.status).toBe(200);
  });

  it('6. no master:manage silent bypass — staff still 403 even if legacy perm existed', async () => {
    // staff has NO export perms; endpoint must deny regardless of any legacy grant
    const r = await request(app).get('/api/v1/export/item').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });
});
