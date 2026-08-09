/**
 * TASK 005A — Master Data backend tests.
 * Uses isolated DB from prod-fixtures (super_user has all master perms).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { seedProductivityDb } from './prod-fixtures.js';
import { createApp } from '../src/app.js';
import { getDb } from '../src/config/database.js';

let app, tokens;
beforeEach(async () => {
  seedProductivityDb();
  // prod-fixtures uses a non-verifiable hash; set a real bcrypt hash for login
  const dbh = getDb();
  const hash = bcrypt.hashSync('password123', 10);
  dbh.prepare("UPDATE users SET password_hash=? WHERE email IN ('su@wipms.com','st@wipms.com')").run(hash);
  app = express();
  app.use(createApp()); // standalone layered API
  const login = async (email) => {
    const r = await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });
    return r.body?.data?.token;
  };
  tokens = { su: await login('su@wipms.com'), staff: await login('st@wipms.com') };
});
const A = (t) => ({ Authorization: `Bearer ${t}` });
const SU = () => A(tokens.su);
const STAFF = () => A(tokens.staff);

describe('TASK 005A — Master Data', () => {
  it('1. CRUD: create / get / update / deactivate a warehouse', async () => {
    const create = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'WH Test', code: 'WHT', location: 'Jakarta' });
    expect(create.status).toBe(201);
    const id = create.body.data.id;
    const get = await request(app).get(`/api/v1/master-data/warehouse/${id}`).set(...Object.entries(SU())[0]);
    expect(get.status).toBe(200);
    const upd = await request(app).patch(`/api/v1/master-data/warehouse/${id}`).set(...Object.entries(SU())[0]).send({ name: 'WH Test 2' });
    expect(upd.status).toBe(200);
    expect(upd.body.data.name).toBe('WH Test 2');
    const deact = await request(app).patch(`/api/v1/master-data/warehouse/${id}/status`).set(...Object.entries(SU())[0]).send({ active: false });
    expect(deact.status).toBe(200);
    expect(deact.body.data.is_active).toBe(0);
    const list = await request(app).get('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]);
    expect(list.body.data.find((w) => w.id === id)).toBeUndefined();
  });

  it('2. pagination: page / per_page / total / total_pages', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: `WH${i}`, code: `C${i}` });
    }
    const r = await request(app).get('/api/v1/master-data/warehouse?page=1&per_page=2').set(...Object.entries(SU())[0]);
    expect(r.body.meta.page).toBe(1);
    expect(r.body.meta.per_page).toBe(2);
    expect(r.body.meta.total).toBeGreaterThanOrEqual(6);
    expect(r.body.meta.total_pages).toBeGreaterThanOrEqual(3);
    expect(r.body.data.length).toBe(2);
  });

  it('3. search filters rows', async () => {
    await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'SearchMe', code: 'SM1' });
    const r = await request(app).get('/api/v1/master-data/warehouse?search=SearchMe').set(...Object.entries(SU())[0]);
    expect(r.body.data.length).toBe(1);
    expect(r.body.data[0].name).toBe('SearchMe');
  });

  it('4. sort whitelist rejects arbitrary SQL column', async () => {
    const r = await request(app).get('/api/v1/master-data/warehouse?sort=name;DROP TABLE warehouses--').set(...Object.entries(SU())[0]);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.data)).toBe(true);
  });

  it('5. filter active/inactive', async () => {
    const c = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'Act', code: 'AC1' });
    await request(app).patch(`/api/v1/master-data/warehouse/${c.body.data.id}/status`).set(...Object.entries(SU())[0]).send({ active: false });
    const inactive = await request(app).get('/api/v1/master-data/warehouse?active=inactive').set(...Object.entries(SU())[0]);
    expect(inactive.body.data.find((w) => w.id === c.body.data.id)).toBeDefined();
    const active = await request(app).get('/api/v1/master-data/warehouse?active=active').set(...Object.entries(SU())[0]);
    expect(active.body.data.find((w) => w.id === c.body.data.id)).toBeUndefined();
  });

  it('6. soft delete keeps historical row', async () => {
    const c = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'Keep', code: 'KP1' });
    await request(app).patch(`/api/v1/master-data/warehouse/${c.body.data.id}/status`).set(...Object.entries(SU())[0]).send({ active: false });
    const row = getDb().prepare('SELECT * FROM warehouses WHERE id=?').get(c.body.data.id);
    expect(row.deleted_at).not.toBeNull();
  });

  it('7. hierarchy FK validation: bin requires valid rack', async () => {
    const bad = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(SU())[0]).send({ rack_id: 99999, bin_code: 'X1' });
    expect(bad.status).toBe(400);
    const goodWh = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'H', code: 'H1' });
    const goodArea = await request(app).post('/api/v1/master-data/area').set(...Object.entries(SU())[0]).send({ warehouse_id: goodWh.body.data.id, name: 'A' });
    const goodZone = await request(app).post('/api/v1/master-data/zone').set(...Object.entries(SU())[0]).send({ area_id: goodArea.body.data.id, name: 'Z' });
    const goodRack = await request(app).post('/api/v1/master-data/rack').set(...Object.entries(SU())[0]).send({ zone_id: goodZone.body.data.id, name: 'R' });
    const goodBin = await request(app).post('/api/v1/master-data/bin').set(...Object.entries(SU())[0]).send({ rack_id: goodRack.body.data.id, bin_code: 'B1' });
    expect(goodBin.status).toBe(201);
  });

  it('8. duplicate rejection (unique code)', async () => {
    await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'Dup', code: 'DUP1' });
    const dup = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'Dup2', code: 'DUP1' });
    expect(dup.status).toBe(409);
  });

  it('9. RBAC: staff without master perm gets 403', async () => {
    const r = await request(app).get('/api/v1/master-data/warehouse').set(...Object.entries(STAFF())[0]);
    expect(r.status).toBe(403);
  });

  it('10. audit log written on create', async () => {
    const c = await request(app).post('/api/v1/master-data/warehouse').set(...Object.entries(SU())[0]).send({ name: 'Aud', code: 'AU1' });
    const logs = getDb().prepare("SELECT * FROM audit_logs WHERE action='CREATE_MASTER' AND table_name='warehouses' AND record_id=?").all(c.body.data.id);
    expect(logs.length).toBe(1);
  });
});
