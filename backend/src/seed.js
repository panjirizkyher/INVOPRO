
import db from './db.js';
import bcrypt from 'bcryptjs';

const PERMISSIONS = [
  'ticket:create','ticket:view_own','ticket:view_all','ticket:claim','ticket:update','ticket:complete',
  'ticket:upload','ticket:assign','ticket:comment',
  'kpi:view_own','kpi:view_team','kpi:view_all','kpi:configure',
  'dashboard:view','dashboard:team','dashboard:productivity','report:view','report:export',
  'master:view','master:manage','config:system','config:permission','user:manage',
  // TASK 002: productivity permissions
  'productivity:view','productivity:rule:view','productivity:rule:create',
  'productivity:rule:update','productivity:rule:activate',
  // TASK 005: granular master data permissions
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
  { name:'supervisor', label:'Supervisor', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','kpi:view_all','dashboard:team','report:view','report:export','kpi:configure','productivity:view','productivity:rule:view'] },
  { name:'admin', label:'Admin', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_all','dashboard:team','report:view','report:export','kpi:configure','master:view','master:manage','user:manage','productivity:view','productivity:rule:view','productivity:rule:create','productivity:rule:update','productivity:rule:activate',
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
    'export:tickets','export:productivity','export:kpi','export:dashboard','export:daily_report','export:cycle_count','export:bin','export:item'] },
  { name:'super_user', label:'Super User', perms:[...PERMISSIONS] }
];

const insertPerm = db.prepare('INSERT OR IGNORE INTO permissions (code,label) VALUES (?,?)');
PERMISSIONS.forEach(p => insertPerm.run(p, p));

const roleIds = {};
for (const r of ROLES) {
  db.prepare('INSERT OR IGNORE INTO roles (name,label) VALUES (?,?)').run(r.name, r.label);
  const rid = db.prepare('SELECT id FROM roles WHERE name=?').get(r.name).id;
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

// KPI rules default (metric-based, configurable + versioned — TASK 003)
const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
const kpiRule = db.prepare(`INSERT OR IGNORE INTO kpi_rules (name,code,metric,target_value,unit,period_type,scope,effective_from,is_active,version,created_by,created_at)
  VALUES (?,?,?,?,?,?,?,?,1,1,?,?)`);
const su = db.prepare("SELECT id FROM users WHERE email='admin@wipms.com'").get()?.id || 1;
kpiRule.run('Target Produktivitas Bulanan','KPI_PROD_M','PRODUCTIVITY_POINTS',500,'POINTS','MONTHLY','GLOBAL',now,su,now);
kpiRule.run('Target Penyelesaian','KPI_COMPRATE_M','COMPLETION_RATE',95,'PERCENT','MONTHLY','GLOBAL',now,su,now);
kpiRule.run('Target SLA','KPI_SLA_M','SLA_ACHIEVEMENT',90,'PERCENT','MONTHLY','GLOBAL',now,su,now);
kpiRule.run('Target Waktu Selesai','KPI_AVGTIME_M','AVERAGE_COMPLETION_TIME',3600,'SECONDS','MONTHLY','GLOBAL',now,su,now);
kpiRule.run('Target Task Selesai','KPI_TASKS_M','COMPLETED_TASKS',40,'COUNT','MONTHLY','GLOBAL',now,su,now);
kpiRule.run('Target Kuantitas','KPI_QTY_M','QUANTITY_COMPLETED',1000,'COUNT','MONTHLY','GLOBAL',now,su,now);

// SLA default
const sla = db.prepare('INSERT OR IGNORE INTO sla_config (task_type_id,minutes) VALUES (?,?)');
const slaMap = { 'Tambah BIN':30,'Mark Out':120,'Cycle Count':1440,'Relokasi Barang':240,'Stock Opname':1440 };
db.prepare('SELECT id,name FROM master_task_types').all().forEach(t => { if (slaMap[t.name]) sla.run(t.id, slaMap[t.name]); });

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

// ---- TASK 002: task type productivity metadata ----
// code, category, default_unit, requires_quantity, allows_custom_name, display_order, points_per_unit(centi), base(centi)
const TT_META = {
  'Tambah BIN':        { code:'ADD_BIN',        category:'BIN',         default_unit:'BIN',      rq:1, custom:0, order:1, ppu:100,  base:0 },
  'Hapus BIN':         { code:'REMOVE_BIN',     category:'BIN',         default_unit:'BIN',      rq:1, custom:0, order:2, ppu:100,  base:0 },
  'Update BIN':        { code:'UPDATE_BIN',     category:'BIN',         default_unit:'BIN',      rq:1, custom:0, order:3, ppu:100,  base:0 },
  'Relokasi Barang':   { code:'RELOCATION',     category:'RELOCATION',  default_unit:'LOCATION', rq:1, custom:0, order:4, ppu:200,  base:0 },
  'Cycle Count':       { code:'CYCLE_COUNT',    category:'COUNT',       default_unit:'LOCATION', rq:1, custom:0, order:5, ppu:100,  base:0 },
  'Stock Opname':      { code:'STOCK_OPNAME',   category:'COUNT',       default_unit:'LOCATION', rq:1, custom:0, order:6, ppu:100,  base:0 },
  'Mark Out':          { code:'MARK_OUT',       category:'OUTBOUND',    default_unit:'ITEM',     rq:1, custom:0, order:7, ppu:50,   base:0 },
  'Investigasi Selisih':{ code:'INVESTIGATION', category:'INVESTIGATION',default_unit:'CASE',     rq:1, custom:0, order:8, ppu:100,  base:0 },
  'Label BIN':         { code:'LABEL_BIN',      category:'BIN',         default_unit:'BIN',      rq:1, custom:0, order:9, ppu:100,  base:0 },
  'Update Master':     { code:'UPDATE_MASTER',  category:'MASTER',      default_unit:null,       rq:0, custom:0, order:10, ppu:0,   base:100 },
  'Lainnya':           { code:'OTHER',          category:'OTHER',       default_unit:null,       rq:0, custom:1, order:11, ppu:0,   base:100 }
};
const updTt = db.prepare(`UPDATE master_task_types SET code=?, category=?, default_unit=?, requires_quantity=?, allows_custom_name=?, display_order=? WHERE name=?`);
for (const [name, m] of Object.entries(TT_META)) {
  updTt.run(m.code, m.category, m.default_unit, m.rq, m.custom, m.order, name);
}

// ---- TASK 002: default productivity rules (per task type, v1, effective now) ----
// priority_multiplier stored as centi (100 = x1.00)
const defaultPrioMult = JSON.stringify({ LOW:100, MEDIUM:100, HIGH:150, CRITICAL:200 });
const nowIso = new Date().toISOString().replace('T',' ').slice(0,19);
const insRule = db.prepare(`INSERT INTO productivity_rules
  (name, task_type_id, unit, points_per_unit, base_points, priority_multiplier, sla_bonus_percent, sla_penalty_percent, effective_from, version, is_active, created_by)
  VALUES (?,?,?,?,?,?,?,?,?,1,1, (SELECT id FROM users WHERE role_id=(SELECT id FROM roles WHERE name='super_user') LIMIT 1))`);
const ttAll = db.prepare('SELECT id,name,default_unit,requires_quantity FROM master_task_types').all();
for (const t of ttAll) {
  const m = TT_META[t.name];
  if (!m) continue;
  insRule.run(
    `${t.name} default`,
    t.id,
    m.default_unit,
    m.ppu,      // centi-points per unit
    m.base,     // centi-points base
    defaultPrioMult,
    10,         // +10% within SLA
    -20,        // -20% past SLA
    nowIso
  );
}
// Global "ticket completed" base rule
insRule.run('Global ticket completion base', null, 'TICKET', 0, 100, defaultPrioMult, 0, 0, nowIso);

console.log('SEED DONE. Roles:', Object.keys(roleIds).length, '| Users: 6 | Perms:', PERMISSIONS.length);
