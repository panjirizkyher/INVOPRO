/**
 * TASK 005B — Granular RBAC enforcement (backend authority, fail-closed).
 * Proves master/import/export endpoints enforce granular permissions via HTTP.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { seedProductivityDb } from './prod-fixtures.js';
import { createApp } from '../src/app.js';
import { getDb } from '../src/config/database.js';

let app, tokens;
const db = getDb();
beforeEach(async () => {
  await seedProductivityDb();
  const hash = bcrypt.hashSync('password123', 10);
  await db.run("UPDATE users SET password_hash=? WHERE email IN ('su@wipms.com','st@wipms.com','bm@wipms.com')", [hash]);
  app = express();
  app.use(createApp());
  const login = async (email) => {
    const r = await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });
    return r.body?.data?.token;
  };
  tokens = {
    su: await login('su@wipms.com'),       // super_user: ALL perms
    bm: await login('bm@wipms.com'),       // bin_only: master:bin:* only
    staff: await login('st@wipms.com'),     // inventory_staff: NO master/import/export
  };
});
// getDb imported at top
const A = (t) => ({ Authorization: `Bearer ${t}` });

describe('TASK 005B — Granular RBAC', () => {
  // build a valid rack hierarchy via super_user (needed for FK on bin)
  const makeRack = async () => {
    const wh = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(A(tokens.su))[0]).send({ name: 'RKWH', code: 'RKWH' });
    const ar = await request(app).post('/api/v1/master-data/area').set(...Object.entries(A(tokens.su))[0]).send({ warehouse_id: wh.body.data.id, name: 'RKA' });
    const zo = await request(app).post('/api/v1/master-data/zone').set(...Object.entries(A(tokens.su))[0]).send({ area_id: ar.body.data.id, name: 'RKZ' });
    const ra = await request(app).post('/api/v1/master-data/rack').set(...Object.entries(A(tokens.su))[0]).send({ zone_id: zo.body.data.id, name: 'RKR' });
    return ra.body.data.id;
  };

  // A. VIEW
  it('A. bin:view → GET bins 200', async () => {
    const r = await request(app).get('/api/v1/master-data/bin').set(...Object.entries(A(tokens.bm))[0]);
    expect(r.status).toBe(200);
  });
  it('A. no bin:view → GET bins 403', async () => {
    const r = await request(app).get('/api/v1/master-data/bin').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });

  // B. CREATE
  it('B. bin:create → POST 201', async () => {
    const rackId = await makeRack();
    const r = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.bm))[0]).send({ rack_id: rackId, bin_code: 'BCRB1' });
    expect(r.status).toBe(201);
  });
  it('B. no perm → POST 403', async () => {
    const rackId = await makeRack();
    const r = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.staff))[0]).send({ rack_id: rackId, bin_code: 'BCX1' });
    expect(r.status).toBe(403);
  });

  // C. UPDATE
  it('C. bin:update → PATCH 200', async () => {
    const rackId = await makeRack();
    const c = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.bm))[0]).send({ rack_id: rackId, bin_code: 'BCRB2' });
    const r = await request(app).patch(`/api/v1/master-data/bin/${c.body.data.id}`).set(...Object.entries(A(tokens.bm))[0]).send({ description: 'ok' });
    expect(r.status).toBe(200);
  });
  it('C. no perm → PATCH 403', async () => {
    const rackId = await makeRack();
    const c = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.su))[0]).send({ rack_id: rackId, bin_code: 'BCRB3' });
    const r = await request(app).patch(`/api/v1/master-data/bin/${c.body.data.id}`).set(...Object.entries(A(tokens.staff))[0]).send({ description: 'x' });
    expect(r.status).toBe(403);
  });

  // D. DELETE/DEACTIVATE
  it('D. bin:delete → deactivate 200', async () => {
    const rackId = await makeRack();
    const c = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.bm))[0]).send({ rack_id: rackId, bin_code: 'BCRB4' });
    const r = await request(app).patch(`/api/v1/master-data/bin/${c.body.data.id}/status`).set(...Object.entries(A(tokens.bm))[0]).send({ active: false });
    expect(r.status).toBe(200);
  });
  it('D. no perm → deactivate 403', async () => {
    const rackId = await makeRack();
    const c = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(A(tokens.su))[0]).send({ rack_id: rackId, bin_code: 'BCRB5' });
    const r = await request(app).patch(`/api/v1/master-data/bin/${c.body.data.id}/status`).set(...Object.entries(A(tokens.staff))[0]).send({ active: false });
    expect(r.status).toBe(403);
  });

  // E. RESOURCE ISOLATION
  it('E. bin_only can GET bin but GET item 403', async () => {
    const bin = await request(app).get('/api/v1/master-data/bin').set(...Object.entries(A(tokens.bm))[0]);
    expect(bin.status).toBe(200);
    const item = await request(app).get('/api/v1/master-data/item').set(...Object.entries(A(tokens.bm))[0]);
    expect(item.status).toBe(403);
  });

  // F. IMPORT
  it('F. no import:bin → import endpoint 403', async () => {
    const r = await request(app).post('/api/v1/import/bin').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });
  it('F. with import:bin → 200 (foundation: RBAC passes, reaches preview)', async () => {
    // valid .xlsx (bin columns) — preview status is 200 even if rows are invalid;
    // this proves import:bin authorization is granted (not 403) and the endpoint works.
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.columns = ['rack_code', 'bin_code', 'description'].map((c) => ({ header: c, key: c }));
    ws.addRow({ rack_code: 'RKWH1', bin_code: 'BCF1', description: 'foundation' });
    const tmp = path.join(process.cwd(), `rbac-f-${Date.now()}.xlsx`);
    await wb.xlsx.writeFile(tmp);
    try {
      const r = await request(app).post('/api/v1/import/bin').set(...Object.entries(A(tokens.su))[0]).attach('file', tmp);
      expect(r.status).toBe(200);
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  });

  // G. EXPORT
  it('G. no export:bin → export endpoint 403', async () => {
    const r = await request(app).get('/api/v1/export/bin').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });
  it('G. with export:bin → 200 (foundation)', async () => {
    const r = await request(app).get('/api/v1/export/bin').set(...Object.entries(A(tokens.su))[0]);
    expect(r.status).toBe(200);
  });

  // H. ADMIN / super_user retains access
  it('H. super_user retains full master access', async () => {
    const create = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(A(tokens.su))[0]).send({ name: 'WHSU', code: 'WSU' });
    expect(create.status).toBe(201);
    const list = await request(app).get('/api/v1/master-data/warehouse').set(...Object.entries(A(tokens.su))[0]);
    expect(list.status).toBe(200);
  });

  // I. FAIL CLOSED — unknown permission code → 403 (no silent allow)
  it('I. missing permission record → 403', async () => {
    // staff has no master:warehouse:view; should be denied
    const r = await request(app).get('/api/v1/master-data/warehouse').set(...Object.entries(A(tokens.staff))[0]);
    expect(r.status).toBe(403);
  });
});
