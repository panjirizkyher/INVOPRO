/**
 * TASK 002 fixtures: minimal isolated DB with
 * roles/permissions, users, master_task_types (with productivity metadata),
 * and a default productivity rule per task type.
 * Mirrors seed.js but trimmed for unit speed.
 */
import db from '../src/db.js';
import { getDb, nowIso } from '../src/config/database.js';

const PERMS = [
  'ticket:create','ticket:view_own','ticket:view_all','ticket:claim','ticket:update','ticket:complete',
  'ticket:upload','ticket:assign','ticket:comment',
  'kpi:view_own','kpi:view_team','kpi:view_all','kpi:configure',
  'dashboard:view','dashboard:team','dashboard:productivity','report:view','report:export',
  'master:view','master:manage','config:system','config:permission','user:manage',
  'productivity:view','productivity:rule:view','productivity:rule:create',
  'productivity:rule:update','productivity:rule:activate'
];

const ROLES = [
  { name:'warehouse_user', label:'Warehouse User', perms:['ticket:create','ticket:view_own','ticket:upload','ticket:comment','productivity:view'] },
  { name:'inventory_staff', label:'Inventory Staff', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','kpi:view_own','productivity:view'] },
  { name:'leader', label:'Leader Inventory', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','dashboard:team','report:view','productivity:view','productivity:rule:view'] },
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

export function seedProductivityDb() {
  db; // side-effect import initializes schema
  const dbh = getDb();
  dbh.pragma('foreign_keys = ON');
  dbh.exec('DELETE FROM productivity_transactions; DELETE FROM productivity_rules; DELETE FROM kpi_results; DELETE FROM kpi_rules; DELETE FROM tickets; DELETE FROM users; DELETE FROM role_permissions; DELETE FROM roles; DELETE FROM permissions; DELETE FROM master_task_types; DELETE FROM master_priorities; DELETE FROM master_status; DELETE FROM areas; DELETE FROM warehouses;');

  // master data needed by ticket.service
  dbh.exec(`INSERT INTO master_priorities (id,name) VALUES (1,'Low'),(2,'Medium'),(3,'High'),(4,'Critical')`);
  dbh.exec(`INSERT INTO master_status (id,name,order_seq) VALUES (1,'Open',1),(2,'Claimed',2),(3,'In Progress',3),(4,'Done',4)`);
  dbh.exec(`INSERT INTO warehouses (id,name) VALUES (1,'Gudang Pusat')`);
  dbh.exec(`INSERT INTO areas (id,name,warehouse_id) VALUES (1,'Area A',1)`);

  const insP = dbh.prepare('INSERT OR IGNORE INTO permissions (code, label) VALUES (?, ?)');
  PERMS.forEach((p) => insP.run(p, p));
  const roleIds = {};
  for (const r of ROLES) {
    dbh.prepare('INSERT OR IGNORE INTO roles (name,label) VALUES (?,?)').run(r.name, r.label);
    const rid = dbh.prepare('SELECT id FROM roles WHERE name=?').get(r.name).id;
    roleIds[r.name] = rid;
    const link = dbh.prepare('INSERT OR IGNORE INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?');
    r.perms.forEach((p) => link.run(rid, p));
  }
  const insU = dbh.prepare('INSERT INTO users (email,username,password_hash,full_name,role_id) VALUES (?,?,?,?,?)');
  const mkHash = '$2a$10$testhash';
  const WH = insU.run('wh@wipms.com','wh','x','WH',roleIds.warehouse_user).lastInsertRowid;
  const ST = insU.run('st@wipms.com','st','x','ST',roleIds.inventory_staff).lastInsertRowid;
  const ST2 = insU.run('st2@wipms.com','st2','x','ST2',roleIds.inventory_staff).lastInsertRowid;
  const SU = insU.run('su@wipms.com','su','x','SU',roleIds.super_user).lastInsertRowid;

  const insTt = dbh.prepare('INSERT INTO master_task_types (name,code,category,default_unit,requires_quantity,allows_custom_name,display_order) VALUES (?,?,?,?,?,0,?)');
  const ttIds = {};
  TT.forEach((t, i) => {
    const id = insTt.run(t[0], t[1], t[2], t[3], t[4], i + 1).lastInsertRowid;
    ttIds[t[1]] = { id: Number(id), meta: t };
  });

  const insRule = dbh.prepare('INSERT INTO productivity_rules (name,task_type_id,unit,points_per_unit,base_points,priority_multiplier,sla_bonus_percent,sla_penalty_percent,effective_from,version,is_active,created_by) VALUES (?,?,?,?,?,?,?,?,?,1,1,?)');
  const prio = JSON.stringify({ LOW:100, MEDIUM:100, HIGH:150, CRITICAL:200 });
  const now = nowIso();
  for (const t of TT) {
    const tid = ttIds[t[1]].id;
    insRule.run(`${t[0]} default`, tid, t[3], t[5], t[6], prio, t[7], t[8], now, SU);
  }
  insRule.run('Global base', null, 'TICKET', 0, 100, prio, 0, 0, now, SU);

  return { db, ids: { wh: Number(WH), st: Number(ST), st2: Number(ST2), su: Number(SU), tt: ttIds } };
}
