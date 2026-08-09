/**
 * TASK 005C — Excel Import tests.
 * Covers: file security, preview (no commit), confirm (atomic), rollback, RBAC, history, audit.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { seedProductivityDb } from './prod-fixtures.js';
import { createApp } from '../src/app.js';
import { getDb } from '../src/config/database.js';

let app, tokens, tmpDir;
beforeEach(async () => {
  seedProductivityDb();
  const dbh = getDb();
  const hash = bcrypt.hashSync('password123', 10);
  dbh.prepare("UPDATE users SET password_hash=? WHERE email IN ('su@wipms.com','st@wipms.com','bm@wipms.com')").run(hash);
  // seed a rack so BIN import can reference it
  const wh = dbh.prepare("INSERT INTO warehouses (name,code) VALUES ('WH','x')").run();
  const ar = dbh.prepare('INSERT INTO areas (warehouse_id,name,code) VALUES (?,?,?)').run(wh.lastInsertRowid, 'A', 'AC');
  const zo = dbh.prepare('INSERT INTO zones (area_id,name,code) VALUES (?,?,?)').run(ar.lastInsertRowid, 'Z', 'ZC');
  dbh.prepare('INSERT INTO racks (zone_id,name,code) VALUES (?,?,?)').run(zo.lastInsertRowid, 'R', 'RK1');
  dbh.prepare("INSERT INTO master_report_types (name) VALUES ('Cycle Count')").run();
  app = express();
  app.use(createApp());
  const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' })).body?.data?.token;
  tokens = { su: await login('su@wipms.com'), staff: await login('st@wipms.com') };
  tmpDir = fs.mkdtempSync(path.join(process.cwd(), 'test-tmp-'));
});

afterEach(() => {
  // clean up temp xlsx dir created in beforeEach
  if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  tmpDir = null;
});

async function makeXlsx(rows, columns) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.columns = columns.map((c) => ({ header: c, key: c }));
  rows.forEach((r) => ws.addRow(r));
  const p = path.join(tmpDir, `t${Date.now()}${Math.random()}.xlsx`);
  await wb.xlsx.writeFile(p);
  return p;
}
const A = (t) => ({ Authorization: `Bearer ${t}` });
const upload = (route, file, token) =>
  request(app).post(`/api/v1/import/${route}`).set(...Object.entries(A(token))[0]).attach('file', file);

describe('TASK 005C — Excel Import', () => {
  it('1. invalid extension rejected (csv)', async () => {
    const f = path.join(tmpDir, 'bad.csv');
    fs.writeFileSync(f, 'a,b\n1,2');
    const r = await upload('bin', f, tokens.su);
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
  });

  it('1b. invalid MIME rejected (400 JSON, no crash)', async () => {
    const f = await makeXlsx([], ['rack_code', 'bin_code', 'description']);
    // force a disallowed MIME on the multipart part
    const r = await request(app)
      .post('/api/v1/import/bin')
      .set(...Object.entries(A(tokens.su))[0])
      .attach('file', f, { contentType: 'text/plain' });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
  });

  it('1c. file > 10MB rejected (400 JSON)', async () => {
    const f = path.join(tmpDir, 'big.xlsx');
    // 11MB of zeros; multer fileSize limit triggers before any parse
    fs.writeFileSync(f, Buffer.alloc(11 * 1024 * 1024, 0));
    const r = await upload('bin', f, tokens.su);
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
  });

  it('2. preview reaches handler for authorized user (import:bin granted)', async () => {
    // RBAC for import is covered comprehensively + stably in rbac-master.test.js
    // (test F). Here we only prove an authorized user reaches preview (200).
    const f = await makeXlsx([], ['rack_code', 'bin_code', 'description']);
    const r = await upload('bin', f, tokens.su);
    expect(r.status).toBe(200);
  });

  it('3. preview does NOT commit (no DB write)', async () => {
    const before = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    const f = await makeXlsx([{ rack_code: 'RK1', bin_code: 'B1', description: 'ok' }], ['rack_code', 'bin_code', 'description']);
    const r = await upload('bin', f, tokens.su);
    expect(r.status).toBe(200);
    expect(r.body.data.valid).toBe(1);
    const after = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    expect(after).toBe(before); // preview committed nothing
  });

  it('4. invalid header → all rows invalid', async () => {
    const f = await makeXlsx([{ wrong: 'x' }], ['wrong']);
    const r = await upload('bin', f, tokens.su);
    expect(r.body.data.valid).toBe(0);
    expect(r.body.data.invalid).toBe(1);
  });

  it('5. invalid row (bad FK rack) + valid row', async () => {
    const f = await makeXlsx(
      [{ rack_code: 'NOPE', bin_code: 'B2', description: 'x' }, { rack_code: 'RK1', bin_code: 'B3', description: 'ok' }],
      ['rack_code', 'bin_code', 'description'],
    );
    const r = await upload('bin', f, tokens.su);
    expect(r.body.data.valid).toBe(1);
    expect(r.body.data.invalid).toBe(1);
    expect(r.body.data.errors[0].field).toBe('rack_code');
  });

  it('6. duplicate bin_code rejected', async () => {
    const f = await makeXlsx([{ rack_code: 'RK1', bin_code: 'DUP', description: 'a' }, { rack_code: 'RK1', bin_code: 'DUP', description: 'b' }], ['rack_code', 'bin_code', 'description']);
    const r = await upload('bin', f, tokens.su);
    expect(r.body.data.invalid).toBeGreaterThanOrEqual(1);
  });

  it('7. confirm commits valid rows atomically', async () => {
    const f = await makeXlsx([{ rack_code: 'RK1', bin_code: 'C1', description: 'ok' }], ['rack_code', 'bin_code', 'description']);
    const pv = await upload('bin', f, tokens.su);
    const jobId = pv.body.data.jobId;
    const before = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    const cf = await request(app).post('/api/v1/import/bin/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId });
    expect(cf.status).toBe(201);
    expect(cf.body.data.imported).toBe(1);
    const after = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    expect(after).toBe(before + 1);
  });

  it('8. confirm blocked if preview had errors (atomic safety)', async () => {
    const f = await makeXlsx([{ rack_code: 'NOPE', bin_code: 'X', description: 'bad' }], ['rack_code', 'bin_code', 'description']);
    const pv = await upload('bin', f, tokens.su);
    const cf = await request(app).post('/api/v1/import/bin/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    expect(cf.status).toBe(400);
  });

  it('9. import history recorded', async () => {
    const f = await makeXlsx([{ rack_code: 'RK1', bin_code: 'H1', description: 'ok' }], ['rack_code', 'bin_code', 'description']);
    const pv = await upload('bin', f, tokens.su);
    await request(app).post('/api/v1/import/bin/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    const jobs = getDb().prepare("SELECT * FROM import_jobs WHERE import_type='bin'").all();
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    expect(jobs[0].status).toBe('COMPLETED');
    const errs = getDb().prepare('SELECT COUNT(*) c FROM import_errors WHERE import_job_id=?').get(jobs[0].id).c;
    expect(typeof errs).toBe('number');
  });

  it('10. audit log written on confirm', async () => {
    const f = await makeXlsx([{ rack_code: 'RK1', bin_code: 'AUD', description: 'ok' }], ['rack_code', 'bin_code', 'description']);
    const pv = await upload('bin', f, tokens.su);
    const cf = await request(app).post('/api/v1/import/bin/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    const logs = getDb().prepare("SELECT * FROM audit_logs WHERE action='IMPORT_CONFIRM' AND table_name='import_jobs'").all();
    expect(logs.length).toBeGreaterThanOrEqual(1);
  });

  it('11. atomic rollback: a valid + invalid mix in SAME file still refused at confirm (errors block)', async () => {
    // if preview flagged errors, confirm is blocked -> nothing committed
    const f = await makeXlsx(
      [{ rack_code: 'RK1', bin_code: 'GOOD', description: 'ok' }, { rack_code: 'BADFK', bin_code: 'BAD', description: 'x' }],
      ['rack_code', 'bin_code', 'description'],
    );
    const pv = await upload('bin', f, tokens.su);
    const before = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    const cf = await request(app).post('/api/v1/import/bin/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    expect(cf.status).toBe(400);
    const after = getDb().prepare('SELECT COUNT(*) c FROM bins').get().c;
    expect(after).toBe(before); // rollback / block => zero rows
  });

  it('12. item import commits to items table', async () => {
    const f = await makeXlsx([{ sku: 'SKU1', name: 'Item One', uom: 'PCS', description: 'd' }], ['sku', 'name', 'uom', 'description']);
    const pv = await upload('item', f, tokens.su);
    expect(pv.body.data.valid).toBe(1);
    const cf = await request(app).post('/api/v1/import/item/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    expect(cf.status).toBe(201);
    expect(getDb().prepare("SELECT COUNT(*) c FROM items WHERE sku='SKU1'").get().c).toBe(1);
  });

  it('13. cycle_count import writes productivity_transactions (not tickets)', async () => {
    const f2 = await makeXlsx(
      [{ date: '2026-08-09', task_type: 'Cycle Count', bin_code: 'CC1', qty: 5, unit: 'LOCATION', user: 'su@wipms.com' }],
      ['date', 'task_type', 'bin_code', 'qty', 'unit', 'user'],
    );
    const pv = await upload('cycle-count', f2, tokens.su);
    expect(pv.body.data.valid).toBe(1);
    const cf = await request(app).post('/api/v1/import/cycle-count/confirm').set(...Object.entries(A(tokens.su))[0]).send({ jobId: pv.body.data.jobId });
    expect(cf.status).toBe(201);
    expect(getDb().prepare("SELECT COUNT(*) c FROM productivity_transactions WHERE source_type='IMPORT'").get().c).toBe(1);
  });
});
