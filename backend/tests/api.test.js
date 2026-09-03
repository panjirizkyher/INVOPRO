import { describe, it, expect, beforeAll } from 'vitest';
import express from 'express';
import request from 'supertest';

let app;
let users;
let tokens = {};

beforeAll(async () => {
  const { seedTestData } = await import('./fixtures.js');
  const seeded = await seedTestData();
  users = seeded.users;

  const { createApp } = await import('../src/app.js');
  app = express();
  app.use(createApp()); // standalone layered API (withCatchAll defaults true)

  for (const key of ['warehouse', 'staff', 'staff2', 'leader', 'super']) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: users[key].email, password: 'password123' });
    tokens[key] = res.body?.data?.token;
  }
});

const auth = (t) => ({ Authorization: `Bearer ${t}` });

// ------------------------------------------------------------------ 1,2
describe('authentication', () => {
  it('1. login success returns token + permissions', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: users.staff.email, password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(Array.isArray(res.body.data.permissions)).toBe(true);
    expect(res.body.data.permissions).toContain('ticket:claim');
    // never leak the hash
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('2. login with invalid password is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: users.staff.email, password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('2b. invalid payload is rejected by the validation boundary', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveProperty('password');
  });
});

// ------------------------------------------------------------------ 3,4
describe('protected endpoints', () => {
  it('3. request without token is rejected', async () => {
    const res = await request(app).get('/api/v1/tickets');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('NO_TOKEN');
  });

  it('4. request with an invalid token is rejected', async () => {
    const res = await request(app)
      .get('/api/v1/tickets')
      .set(auth('this.is.not.a.valid.jwt'));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

// ------------------------------------------------------------------ 5
describe('RBAC', () => {
  it('5. warehouse user cannot claim (permission denied)', async () => {
    const created = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({
        description: 'rbac check',
        task_type_id: 1,
        priority_id: 1,
        warehouse_id: 1,
      });
    expect(created.status).toBe(201);

    const res = await request(app)
      .post(`/api/v1/tickets/${created.body.data.id}/claim`)
      .set(auth(tokens.warehouse));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('5b. permission is enforced server-side even for a valid session', async () => {
    // warehouse_user lacks ticket:assign
    const res = await request(app)
      .post('/api/v1/tickets/1/assign')
      .set(auth(tokens.warehouse))
      .send({ assignee_id: users.staff.id });
    expect(res.status).toBe(403);
  });

  it('5c. assign menerima param assignedTo (Panji: kirim tugas dari FE)', async () => {
    const create = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({ description: 'assign-assignedTo-test', task_type_id: 1, priority_id: 1, warehouse_id: 1, quantity: 1 });
    const id = create.body.data.id;
    const res = await request(app)
      .post(`/api/v1/tickets/${id}/assign`)
      .set(auth(tokens.super))
      .send({ assignedTo: users.staff.id });
    expect(res.status).toBe(200);
    const detail = await request(app).get(`/api/v1/tickets/${id}`).set(auth(tokens.super));
    const t = detail.body.data.ticket || detail.body.data;
    expect(t.pic_id).toBe(users.staff.id);
    expect(t.status_name.toLowerCase()).toBe('claimed');
  });
});

// ------------------------------------------------------------------ 6..10
describe('ticket workflow', () => {
  async function newTicket() {
    const res = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({
        description: 'workflow ticket',
        task_type_id: 1,
        priority_id: 1,
        warehouse_id: 1,
        area_id: 1,
      });
    return res.body.data;
  }

  it('6. create ticket persists with OPEN status and WIP number', async () => {
    const res = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({
        description: 'ticket baru',
        task_type_id: 2,
        priority_id: 2,
        warehouse_id: 1,
        area_id: 1,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.ticket_no).toMatch(/^WIP-\d{8}-\d{4}$/);
    expect(res.body.data.status_name).toBe('Open');
    expect(res.body.data.pic_id).toBeNull();

    // readable back through the detail endpoint (this route did not exist before)
    const detail = await request(app)
      .get(`/api/v1/tickets/${res.body.data.id}`)
      .set(auth(tokens.staff));
    expect(detail.status).toBe(200);
    expect(detail.body.data.ticket.id).toBe(res.body.data.id);
  });

  it('6b. create ticket rejects invalid master data references', async () => {
    const res = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({
        description: 'bad refs',
        task_type_id: 9999,
        priority_id: 1,
        warehouse_id: 1,
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('7. inventory staff can claim an open ticket', async () => {
    const t = await newTicket();
    const res = await request(app)
      .post(`/api/v1/tickets/${t.id}/claim`)
      .set(auth(tokens.staff));

    expect(res.status).toBe(200);
    expect(res.body.data.pic_id).toBe(users.staff.id);
    expect(res.body.data.status_name).toBe('Claimed');
    expect(res.body.data.start_time).toBeTruthy();
  });

  it('8. a second staff cannot claim an already-claimed ticket', async () => {
    const t = await newTicket();

    const first = await request(app)
      .post(`/api/v1/tickets/${t.id}/claim`)
      .set(auth(tokens.staff));
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/v1/tickets/${t.id}/claim`)
      .set(auth(tokens.staff2));

    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/sudah/i);

    // PIC must still be the first claimer
    const detail = await request(app)
      .get(`/api/v1/tickets/${t.id}`)
      .set(auth(tokens.staff));
    expect(detail.body.data.ticket.pic_id).toBe(users.staff.id);
  });

  it('9. PIC can complete and duration is persisted', async () => {
    const t = await newTicket();
    await request(app).post(`/api/v1/tickets/${t.id}/claim`).set(auth(tokens.staff));

    const res = await request(app)
      .post(`/api/v1/tickets/${t.id}/complete`)
      .set(auth(tokens.staff));

    expect(res.status).toBe(200);
    expect(res.body.data.status_name).toBe('Done');
    expect(res.body.data.finish_time).toBeTruthy();
    // the old implementation always produced NULL here
    expect(res.body.data.processing_seconds).not.toBeNull();
    expect(typeof res.body.data.processing_seconds).toBe('number');
    expect(res.body.data.processing_seconds).toBeGreaterThanOrEqual(0);
  });

  it('10. OPEN -> DONE directly is rejected', async () => {
    const t = await newTicket();

    const res = await request(app)
      .post(`/api/v1/tickets/${t.id}/complete`)
      .set(auth(tokens.staff));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');

    const detail = await request(app)
      .get(`/api/v1/tickets/${t.id}`)
      .set(auth(tokens.staff));
    expect(detail.body.data.ticket.status_name).toBe('Open');
  });

  it('10b. DONE -> PROCESS is rejected', async () => {
    const t = await newTicket();
    await request(app).post(`/api/v1/tickets/${t.id}/claim`).set(auth(tokens.staff));
    await request(app).post(`/api/v1/tickets/${t.id}/complete`).set(auth(tokens.staff));

    const res = await request(app)
      .post(`/api/v1/tickets/${t.id}/claim`)
      .set(auth(tokens.staff2));

    expect(res.status).toBe(409);
  });

  it('10c. status cannot be changed through the generic update endpoint', async () => {
    const t = await newTicket();
    const res = await request(app)
      .put(`/api/v1/tickets/${t.id}`)
      .set(auth(tokens.staff))
      .send({ status_id: 4 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STATUS_CHANGE_NOT_ALLOWED');
  });
});

// ------------------------------------------------------------------ audit
describe('audit trail', () => {
  it('records create, claim and complete in ticket history', async () => {
    const c = await request(app)
      .post('/api/v1/tickets')
      .set(auth(tokens.warehouse))
      .send({ description: 'audit', task_type_id: 1, priority_id: 1, warehouse_id: 1 });
    const id = c.body.data.id;

    await request(app).post(`/api/v1/tickets/${id}/claim`).set(auth(tokens.staff));
    await request(app).post(`/api/v1/tickets/${id}/complete`).set(auth(tokens.staff));

    const detail = await request(app)
      .get(`/api/v1/tickets/${id}`)
      .set(auth(tokens.staff));

    const actions = detail.body.data.history.map((h) => h.action);
    expect(actions).toContain('CREATE');
    expect(actions).toContain('CLAIM');
    expect(actions).toContain('COMPLETE');
  });
});

// ------------------------------------------------------------------ errors
describe('error handling', () => {
  it('unknown route returns the standard envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND', message: 'Endpoint tidak ditemukan.', details: null },
    });
  });

  it('missing ticket returns 404 without leaking SQL', async () => {
    const res = await request(app)
      .get('/api/v1/tickets/999999')
      .set(auth(tokens.super));
    expect(res.status).toBe(404);
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/SELECT|sqlite|SQLITE/i);
  });
});
