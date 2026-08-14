/**
 * Test fixtures. Seeds roles, permissions, master data and users into the
 * isolated test database created by tests/setup.js.
 *
 * 005G part 2 (PG): driver-aware via getDb() adapter — SQLite (dev/test) and
 * PostgreSQL (production). INSERT OR IGNORE is SQLite-only syntax, so inserts
 * use a try/catch unique-violation helper identical to src/seed.js.
 */
import bcrypt from 'bcryptjs';
import { getDb } from '../src/config/database.js';

const PERMISSIONS = [
  'ticket:create', 'ticket:view_own', 'ticket:view_all', 'ticket:claim',
  'ticket:update', 'ticket:complete', 'ticket:upload', 'ticket:assign',
  'ticket:comment', 'kpi:view_own', 'kpi:view_team', 'kpi:view_all',
  'kpi:configure', 'dashboard:view', 'dashboard:team', 'dashboard:productivity',
  'report:view', 'report:export', 'master:view', 'master:manage',
  'config:system', 'config:permission', 'user:manage',
];

const ROLES = {
  warehouse_user: ['ticket:create', 'ticket:view_own', 'ticket:upload', 'ticket:comment'],
  inventory_staff: [
    'ticket:view_all', 'ticket:claim', 'ticket:update', 'ticket:complete',
    'ticket:upload', 'ticket:comment', 'kpi:view_own',
  ],
  leader: [
    'ticket:view_all', 'ticket:claim', 'ticket:update', 'ticket:complete',
    'ticket:upload', 'ticket:comment', 'ticket:assign', 'kpi:view_own',
  ],
  super_user: [...PERMISSIONS],
};

/** Insert ignoring unique-violation (works on sqlite + pg). */
async function insertIgnore(sql, params) {
  try {
    await getDb().run(sql, params);
  } catch (e) {
    if (e && (e.code === 'SQLITE_CONSTRAINT_UNIQUE' || e.code === '23505' || /unique/i.test(String(e.message || '')))) {
      return; // already seeded
    }
    throw e;
  }
}

export async function seedTestData() {
  const db = getDb();

  // permissions
  for (const p of PERMISSIONS) await insertIgnore('INSERT INTO permissions (code,label) VALUES (?,?)', [p, p]);

  // roles + links
  const roleIds = {};
  for (const [name, perms] of Object.entries(ROLES)) {
    await insertIgnore('INSERT INTO roles (name,label) VALUES (?,?)', [name, name]);
    const row = await db.get('SELECT id FROM roles WHERE name=?', [name]);
    roleIds[name] = row.id;
    for (const p of perms) {
      await insertIgnore(
        'INSERT INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?',
        [roleIds[name], p]
      );
    }
  }

  // master data
  await insertIgnore("INSERT INTO master_status (id,name) VALUES (1,'Open')", []);
  await insertIgnore("INSERT INTO master_status (id,name) VALUES (2,'Claimed')", []);
  await insertIgnore("INSERT INTO master_status (id,name) VALUES (3,'Process')", []);
  await insertIgnore("INSERT INTO master_status (id,name) VALUES (4,'Done')", []);

  await insertIgnore("INSERT INTO master_priorities (id,name) VALUES (1,'LOW')", []);
  await insertIgnore("INSERT INTO master_priorities (id,name) VALUES (2,'MEDIUM')", []);

  await insertIgnore("INSERT INTO master_task_types (id,name,code,category,default_unit,requires_quantity,allows_custom_name,display_order) VALUES (1,'Tambah BIN','ADD_BIN','BIN','BIN',0,0,1)", []);
  await insertIgnore("INSERT INTO master_task_types (id,name,code,category,default_unit,requires_quantity,allows_custom_name,display_order) VALUES (2,'Cycle Count','CYCLE_COUNT','COUNT','LOCATION',0,0,2)", []);

  // TASK 002: default productivity rules so ticket completion resolves a rule.
  // NOTE: rules must be created AFTER users so created_by (super_user) resolves.
  const nowIsoFx = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const prioFx = JSON.stringify({ LOW: 100, MEDIUM: 100, HIGH: 150, CRITICAL: 200 });

  await insertIgnore("INSERT INTO warehouses (id,name) VALUES (1,'WH Utama')", []);
  await insertIgnore("INSERT INTO areas (id,warehouse_id,name) VALUES (1,1,'Area A')", []);

  // users
  const hash = bcrypt.hashSync('password123', 10);
  const users = {
    warehouse: { email: 'warehouse@wipms.test', role: 'warehouse_user', name: 'Warehouse User' },
    staff: { email: 'staff@wipms.test', role: 'inventory_staff', name: 'Inventory Staff' },
    staff2: { email: 'staff2@wipms.test', role: 'inventory_staff', name: 'Inventory Staff 2' },
    leader: { email: 'leader@wipms.test', role: 'leader', name: 'Leader' },
    super: { email: 'super@wipms.test', role: 'super_user', name: 'Super User' },
  };

  const out = {};
  for (const [key, u] of Object.entries(users)) {
    await insertIgnore(
      `INSERT INTO users (email, username, password_hash, full_name, role_id, warehouse_id, is_active)
       VALUES (?,?,?,?,?,1,1)`,
      [u.email, u.email.split('@')[0], hash, u.name, roleIds[u.role]]
    );
    const row = await db.get('SELECT * FROM users WHERE email=?', [u.email]);
    out[key] = { ...row, password: 'password123' };
  }

  // rules AFTER users: created_by resolves to the super_user id
  const suRow = await db.get("SELECT id FROM users WHERE role_id=(SELECT id FROM roles WHERE name='super_user') LIMIT 1");
  const insRuleFx = async (name, ttId, unit, ppu, base, prio, bonus, penalty, creatorId) => {
    await db.run(
      `INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,priority_multiplier,sla_bonus_percent,sla_penalty_percent,effective_from,version,is_active,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,1,1,?)`,
      [name, ttId, unit, ppu, base, prio, bonus, penalty, nowIsoFx, creatorId]
    );
  };
  await insRuleFx('Tambah BIN default', 1, 'BIN', 100, 0, prioFx, 10, -20, suRow.id);
  await insRuleFx('Cycle Count default', 2, 'LOCATION', 100, 0, prioFx, 10, -20, suRow.id);
  await insRuleFx('Global base', null, 'TICKET', 0, 100, prioFx, 0, 0, suRow.id);

  return { users: out, roleIds };
}

/** Login helper returning a bearer token. */
export async function loginAs(request, app, email, password = 'password123') {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return res.body?.data?.token;
}
