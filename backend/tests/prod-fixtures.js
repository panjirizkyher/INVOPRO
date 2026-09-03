/**
 * TASK 002 fixtures: minimal isolated DB with
 * roles/permissions, users, master_task_types (with productivity metadata),
 * and a default productivity rule per task type.
 * Mirrors seed.js but trimmed for unit speed.
 *
 * 005G part 2 (PG): driver-aware via getDb() adapter. SQLite-only syntax
 * (INSERT OR IGNORE, db.prepare) replaced with adapter calls + unique-aware
 * insert helper so the SAME fixtures work against PostgreSQL.
 */
import { getDb, nowIso } from '../src/config/database.js';

const PERMS = [
  'ticket:create','ticket:view_own','ticket:view_all','ticket:claim','ticket:update','ticket:complete',
  'ticket:upload','ticket:assign','ticket:comment',
  'kpi:view_own','kpi:view_team','kpi:view_all','kpi:configure',
  'dashboard:view','dashboard:team','dashboard:productivity','report:view','report:export',
  'master:view','master:manage','config:system','config:permission','user:manage',
  'productivity:view','productivity:rule:view','productivity:rule:create',
  'productivity:rule:update','productivity:rule:activate',
  'master:warehouse:view','master:warehouse:create','master:warehouse:update','master:warehouse:delete',
  'master:area:view','master:area:create','master:area:update','master:area:delete',
  'master:zone:view','master:zone:create','master:zone:update','master:zone:delete',
  'master:rack:view','master:rack:create','master:rack:update','master:rack:delete',
  'master:bin:view','master:bin:create','master:bin:update','master:bin:delete',
  'master:item:view','master:item:create','master:item:update','master:item:delete',
  'master:task_type:view','master:task_type:create','master:task_type:update','master:task_type:delete',
  'master:priority:view','master:priority:create','master:priority:update','master:priority:delete',
  'master:status:view','master:status:create','master:status:update','master:status:delete',
  'master:report_type:view','master:report_type:create','master:report_type:update','master:report_type:delete',
  'master:department:view','master:department:create','master:department:update','master:department:delete',
  'master:sla:view','master:sla:create','master:sla:update','master:sla:delete',
  'master:kpi_rule:view','master:kpi_rule:create','master:kpi_rule:update','master:kpi_rule:delete',
  'master:productivity_rule:view','master:productivity_rule:create','master:productivity_rule:update','master:productivity_rule:delete',
  'master:user:view','master:user:create','master:user:update','master:user:delete',
  'master:role:view','master:role:create','master:role:update','master:role:delete',
  'master:permission:view','master:permission:create','master:permission:update','master:permission:delete',
  'import:bin','import:item','import:daily_report','import:cycle_count',
  'export:tickets','export:productivity','export:kpi','export:dashboard','export:daily_report','export:cycle_count','export:bin','export:item',
];

const ROLES = [
  { name:'warehouse_user', label:'Warehouse User', perms:['ticket:create','ticket:view_own','ticket:upload','ticket:comment','productivity:view'] },
  { name:'inventory_staff', label:'Inventory Staff', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','kpi:view_own','productivity:view'] },
  { name:'leader', label:'Leader Inventory', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','dashboard:team','report:view','productivity:view','productivity:rule:view'] },
  { name:'bin_only', label:'Bin Only Manager', perms:['master:bin:view','master:bin:create','master:bin:update','master:bin:delete'] },
  { name:'super_user', label:'Super User', perms:[...PERMS] }
];

// [name, code, category, default_unit, requires_quantity, ppuCent, baseCent, slaBonus, slaPenalty]
const TT = [
  ['Tambah BIN','ADD_BIN','BIN','BIN',1,100,0,10,-20],
  ['Hapus BIN','REMOVE_BIN','BIN','BIN',1,100,0,10,-20],
  ['Update BIN','UPDATE_BIN','BIN','BIN',1,100,0,10,-20],
  ['Relokasi Barang','RELOCATION','RELOCATION','LOCATION',1,100,0,10,-20],
  ['Cycle Count','CYCLE_COUNT','COUNT','LOCATION',1,100,0,10,-20],
  ['Stock Opname','STOCK_OPNAME','COUNT','LOCATION',1,100,0,10,-20],
  ['Mark Out','MARK_OUT','OUTBOUND','ITEM',1,50,0,10,-20],
  ['Investigasi Selisih','INVESTIGATION','INVESTIGATION','CASE',1,100,0,10,-20],
  ['Label BIN','LABEL_BIN','BIN','BIN',1,100,0,10,-20],
  ['Update Master','UPDATE_MASTER','MASTER',null,0,0,100,0,0],
  ['Lainnya','OTHER','OTHER',null,0,0,100,0,0]
];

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

export async function seedProductivityDb() {
  const db = getDb();

  // Reset in FK-safe order (children before parents)
  await db.run('DELETE FROM import_errors');
  await db.run('DELETE FROM import_jobs');
  await db.run('DELETE FROM audit_logs');
  await db.run('DELETE FROM productivity_transactions');
  await db.run('DELETE FROM productivity_rules');
  await db.run('DELETE FROM kpi_results');
  await db.run('DELETE FROM kpi_rules');
  await db.run('DELETE FROM tickets');
  await db.run('DELETE FROM ticket_images');
  await db.run('DELETE FROM ticket_comments');
  await db.run('DELETE FROM ticket_history');
  await db.run('DELETE FROM daily_reports'); // FK user_id -> users
  await db.run('DELETE FROM report_daily_inventory'); // Panji — tabel anak users (uploaded_by)
  await db.run('DELETE FROM report_daily_inventory_uploads');
  await db.run('DELETE FROM chat_general_messages'); // FK anak dari users — hapus dulu
  await db.run('DELETE FROM chat_messages');
  await db.run('DELETE FROM notifications'); // FK anak dari users — hapus dulu (notif assign)
  await db.run('DELETE FROM users'); // SETELAH semua tabel anak users, SEBELUM roles
  await db.run('DELETE FROM role_permissions');
  await db.run('DELETE FROM roles');
  await db.run('DELETE FROM permissions');
  await db.run('DELETE FROM sla_config'); // FK anak dari master_task_types — hapus dulu
  await db.run('DELETE FROM master_task_types');
  await db.run('DELETE FROM master_priorities');
  await db.run('DELETE FROM master_status');
  await db.run('DELETE FROM master_report_types');
  await db.run('DELETE FROM master_departments');
  await db.run('DELETE FROM sla_config');
  await db.run('DELETE FROM items');
  await db.run('DELETE FROM bins');
  await db.run('DELETE FROM racks');
  await db.run('DELETE FROM zones');
  await db.run('DELETE FROM areas');
  await db.run('DELETE FROM warehouses');

  // Postgres: DELETE does NOT reset SERIAL sequences (SQLite AUTOINCREMENT does).
  // Reset every sequence so auto-generated ids start from 1 again, matching
  // SQLite behaviour and keeping fixtures deterministic across test files.
  if (db.driver === 'pg') {
    const seqTables = [
      'areas', 'audit_logs', 'bins', 'import_errors', 'import_jobs', 'items',
      'kpi_results', 'kpi_rules', 'master_departments', 'master_priorities',
      'master_report_types', 'master_status', 'master_task_types',
      'permissions', 'productivity_rules', 'productivity_transactions',
      'racks', 'roles', 'sla_config', 'ticket_comments',
      'ticket_history', 'ticket_images', 'tickets', 'users', 'warehouses', 'zones',
    ];
    for (const t of seqTables) {
      await db.run(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), 1, false) WHERE EXISTS (SELECT 1 FROM information_schema.sequences WHERE sequence_name = pg_get_serial_sequence('${t}', 'id'))`);
    }
  }

  // master data needed by ticket.service
  await db.run(`INSERT INTO master_priorities (id,name) VALUES (1,'Low'),(2,'Medium'),(3,'High'),(4,'Critical')`);
  await db.run(`INSERT INTO master_status (id,name,order_seq) VALUES (1,'Open',1),(2,'Claimed',2),(3,'In Progress',3),(4,'Done',4)`);
  await db.run(`INSERT INTO warehouses (id,name) VALUES (1,'Gudang Pusat')`);
  await db.run(`INSERT INTO areas (id,name,warehouse_id) VALUES (1,'Area A',1)`);

  for (const p of PERMS) await insertIgnore('INSERT INTO permissions (code, label) VALUES (?, ?)', [p, p]);

  const roleIds = {};
  for (const r of ROLES) {
    await insertIgnore('INSERT INTO roles (name,label) VALUES (?,?)', [r.name, r.label]);
    const rid = (await db.get('SELECT id FROM roles WHERE name=?', [r.name])).id;
    roleIds[r.name] = rid;
    for (const p of r.perms) {
      await insertIgnore('INSERT INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?', [rid, p]);
    }
  }

  const mkHash = '$2a$10$testhash';
  const insU = async (email, username, name, roleId) =>
    db.insert('INSERT INTO users (email,username,password_hash,full_name,role_id) VALUES (?,?,?,?,?)',
      [email, username, mkHash, name, roleId]);
  const WH = await insU('wh@wipms.com','wh','WH',roleIds.warehouse_user);
  const ST = await insU('st@wipms.com','st','ST',roleIds.inventory_staff);
  const ST2 = await insU('st2@wipms.com','st2','ST2',roleIds.inventory_staff);
  const SU = await insU('su@wipms.com','su','SU',roleIds.super_user);
  const BM = await insU('bm@wipms.com','bm','BM',roleIds.bin_only);

  const ttIds = {};
  for (const [i, t] of TT.entries()) {
    const id = await db.insert(
      'INSERT INTO master_task_types (name,code,category,default_unit,requires_quantity,allows_custom_name,display_order) VALUES (?,?,?,?,?,0,?)',
      [t[0], t[1], t[2], t[3], t[4], i + 1]
    );
    ttIds[t[1]] = { id: Number(id), meta: t };
  }

  const prio = JSON.stringify({ LOW: 100, MEDIUM: 100, HIGH: 150, CRITICAL: 200 });
  const now = nowIso();
  for (const t of TT) {
    const tid = ttIds[t[1]].id;
    await db.run(
      'INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,priority_multiplier,sla_bonus_percent,sla_penalty_percent,effective_from,version,is_active,created_by) VALUES (?,?,?,?,?,?,?,?,?,1,1,?)',
      [`${t[0]} default`, tid, t[3], t[5], t[6], prio, t[7], t[8], now, SU]
    );
  }
  await db.run(
    'INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,priority_multiplier,sla_bonus_percent,sla_penalty_percent,effective_from,version,is_active,created_by) VALUES (?,?,?,?,?,?,?,?,?,1,1,?)',
    ['Global base', null, 'TICKET', 0, 100, prio, 0, 0, now, SU]
  );

  return { db, ids: { wh: Number(WH), st: Number(ST), st2: Number(ST2), su: Number(SU), bm: Number(BM), tt: ttIds } };
}
