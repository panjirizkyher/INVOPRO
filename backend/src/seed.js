
import db from './db.js';
import bcrypt from 'bcryptjs';

const PERMISSIONS = [
  'ticket:create','ticket:view_own','ticket:view_all','ticket:claim','ticket:update','ticket:complete',
  'ticket:upload','ticket:assign','ticket:comment',
  'kpi:view_own','kpi:view_team','kpi:view_all','kpi:configure',
  'dashboard:view','dashboard:team','dashboard:productivity','report:view','report:export',
  'master:view','master:manage','config:system','config:permission','user:manage'
];

const ROLES = [
  { name:'warehouse_user', label:'Warehouse User', perms:['ticket:create','ticket:view_own','ticket:upload','ticket:comment'] },
  { name:'inventory_staff', label:'Inventory Staff', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','kpi:view_own'] },
  { name:'leader', label:'Leader Inventory', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','dashboard:team','report:view'] },
  { name:'supervisor', label:'Supervisor', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','kpi:view_all','dashboard:team','report:view','report:export','kpi:configure'] },
  { name:'admin', label:'Admin', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_all','dashboard:team','report:view','report:export','kpi:configure','master:view','master:manage','user:manage'] },
  { name:'super_user', label:'Super User', perms:[...PERMISSIONS] }
];

const insertPerm = db.prepare('INSERT OR IGNORE INTO permissions (code,label) VALUES (?,?)');
PERMISSIONS.forEach(p => insertPerm.run(p, p));

const roleIds = {};
for (const r of ROLES) {
  const info = db.prepare('INSERT OR IGNORE INTO roles (name,label) VALUES (?,?)').run(r.name, r.label);
  const rid = info.lastInsertRowid || db.prepare('SELECT id FROM roles WHERE name=?').get(r.name).id;
  roleIds[r.name] = rid;
  const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?');
  r.perms.forEach(p => link.run(rid, p));
}

// Master data
const def = (t, rows) => { const i = db.prepare(`INSERT OR IGNORE INTO ${t} (name) VALUES (?)`); rows.forEach(x=>i.run(x)); };
def('master_departments', ['Inventory','Quality','Outbound','Inbound','Engineering']);
def('master_task_types', ['Tambah BIN','Hapus BIN','Update BIN','Relokasi Barang','Cycle Count','Stock Opname','Mark Out','Investigasi Selisih','Label BIN','Update Master','Lainnya']);
def('master_priorities', ['Low','Medium','High','Critical']);
def('master_report_types', ['Cycle Count','Stock Opname','Mark Out','Relocation','Bin Creation','Bin Deletion','Investigation','Adjustment','Lainnya']);
def('master_status', ['Open','Claimed','Process','Done']);
db.prepare('INSERT OR IGNORE INTO warehouses (name,code,location) VALUES (?,?,?)').run('Warehouse Pusat','WH01','Jakarta');

// KPI rules default
const kpiRule = db.prepare('INSERT OR IGNORE INTO kpi_rules (name,target_type,ref_id,base_points,bonus_before_sla_pct,penalty_after_sla_pct,critical_multiplier) VALUES (?,?,?,?,?,?,?)');
const tt = db.prepare('SELECT id,name FROM master_task_types');
tt.all().forEach(t => {
  const w = { 'Tambah BIN':1,'Cycle Count':1,'Mark Out':0.5,'Relokasi Barang':2,'Hapus BIN':1,'Update BIN':1 }.hasOwnProperty(t.name) ? ({'Tambah BIN':1,'Cycle Count':1,'Mark Out':0.5,'Relokasi Barang':2,'Hapus BIN':1,'Update BIN':1}[t.name]) : 1;
  kpiRule.run(t.name+' base', 'task_type', t.id, w, 10, -20, 2);
});

// SLA default
const sla = db.prepare('INSERT OR IGNORE INTO sla_config (task_type_id,minutes) VALUES (?,?)');
const slaMap = { 'Tambah BIN':30,'Mark Out':120,'Cycle Count':1440,'Relokasi Barang':240,'Stock Opname':1440 };
tt.all().forEach(t => { if (slaMap[t.name]) sla.run(t.id, slaMap[t.name]); });

// Seed users (password: password123)
const hash = bcrypt.hashSync('password123', 10);
const insUser = db.prepare('INSERT OR IGNORE INTO users (email,username,password_hash,full_name,role_id) VALUES (?,?,?,?,?)');
const r = (n) => roleIds[n];
insUser.run('user@wipms.com','whuser',bcrypt.hashSync('password123',10),'Warehouse User',r('warehouse_user'));
insUser.run('staff@wipms.com','staff',bcrypt.hashSync('password123',10),'Inventory Staff',r('inventory_staff'));
insUser.run('leader@wipms.com','leader',bcrypt.hashSync('password123',10),'Leader Inventory',r('leader'));
insUser.run('sup@wipms.com','sup',bcrypt.hashSync('password123',10),'Supervisor',r('supervisor'));
insUser.run('admin@wipms.com','admin',bcrypt.hashSync('password123',10),'Admin',r('admin'));
insUser.run('su@wipms.com','su',bcrypt.hashSync('password123',10),'Super User',r('super_user'));

console.log('SEED DONE. Roles:', Object.keys(roleIds).length, '| Users: 6 | Perms:', PERMISSIONS.length);
