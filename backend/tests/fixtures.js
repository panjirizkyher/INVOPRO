/**
 * Test fixtures. Seeds roles, permissions, master data and users into the
 * isolated test database created by tests/setup.js.
 */
import bcrypt from 'bcryptjs';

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

export async function seedTestData() {
  const { getDb } = await import('../src/config/database.js');
  const db = getDb();

  // permissions
  const insPerm = db.prepare('INSERT OR IGNORE INTO permissions (code,label) VALUES (?,?)');
  for (const p of PERMISSIONS) insPerm.run(p, p);

  // roles + links
  const roleIds = {};
  for (const [name, perms] of Object.entries(ROLES)) {
    db.prepare('INSERT OR IGNORE INTO roles (name,label) VALUES (?,?)').run(name, name);
    roleIds[name] = db.prepare('SELECT id FROM roles WHERE name=?').get(name).id;
    const link = db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?'
    );
    for (const p of perms) link.run(roleIds[name], p);
  }

  // master data
  db.prepare("INSERT OR IGNORE INTO master_status (id,name) VALUES (1,'Open')").run();
  db.prepare("INSERT OR IGNORE INTO master_status (id,name) VALUES (2,'Claimed')").run();
  db.prepare("INSERT OR IGNORE INTO master_status (id,name) VALUES (3,'Process')").run();
  db.prepare("INSERT OR IGNORE INTO master_status (id,name) VALUES (4,'Done')").run();

  db.prepare("INSERT OR IGNORE INTO master_priorities (id,name) VALUES (1,'LOW')").run();
  db.prepare("INSERT OR IGNORE INTO master_priorities (id,name) VALUES (2,'MEDIUM')").run();

  db.prepare("INSERT OR IGNORE INTO master_task_types (id,name) VALUES (1,'Tambah BIN')").run();
  db.prepare("INSERT OR IGNORE INTO master_task_types (id,name) VALUES (2,'Cycle Count')").run();

  db.prepare("INSERT OR IGNORE INTO warehouses (id,name) VALUES (1,'WH Utama')").run();
  db.prepare("INSERT OR IGNORE INTO areas (id,warehouse_id,name) VALUES (1,1,'Area A')").run();

  // users
  const hash = bcrypt.hashSync('password123', 10);
  const users = {
    warehouse: { email: 'warehouse@wipms.test', role: 'warehouse_user', name: 'Warehouse User' },
    staff: { email: 'staff@wipms.test', role: 'inventory_staff', name: 'Inventory Staff' },
    staff2: { email: 'staff2@wipms.test', role: 'inventory_staff', name: 'Inventory Staff 2' },
    leader: { email: 'leader@wipms.test', role: 'leader', name: 'Leader' },
    super: { email: 'super@wipms.test', role: 'super_user', name: 'Super User' },
  };

  const ins = db.prepare(
    `INSERT OR IGNORE INTO users (email, username, password_hash, full_name, role_id, warehouse_id, is_active)
     VALUES (?,?,?,?,?,1,1)`
  );
  const out = {};
  for (const [key, u] of Object.entries(users)) {
    ins.run(u.email, u.email.split('@')[0], hash, u.name, roleIds[u.role]);
    const row = db.prepare('SELECT * FROM users WHERE email=?').get(u.email);
    out[key] = { ...row, password: 'password123' };
  }

  return { users: out, roleIds };
}

/** Login helper returning a bearer token. */
export async function loginAs(request, app, email, password = 'password123') {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return res.body?.data?.token;
}
