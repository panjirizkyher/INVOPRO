/**
 * WIPMS seed — idempotent bootstrap data for dev/test.
 *
 * 005G part 2: ported to async DB adapter. INSERT OR IGNORE replaced with
 * idempotent insert-or-skip (catches unique-violation from either driver).
 */
import { getDb, nowIso } from './config/database.js';
import bcrypt from 'bcryptjs';

/** Insert a row, skipping silently if a unique constraint is hit (idempotent). */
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

const PERMISSIONS = [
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
  'template:view','template:create','template:update','template:activate','template:process',
  'chat:access',
];

const ROLES = [
  { name:'warehouse_user', label:'Warehouse User', perms:['ticket:create','ticket:view_own','ticket:upload','ticket:comment','productivity:view','chat:access',
    'master:warehouse:view','master:area:view','master:task_type:view','master:priority:view','master:status:view'] },
  { name:'inventory_staff', label:'Inventory Staff', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','kpi:view_own','productivity:view','chat:access',
    'master:warehouse:view','master:area:view','master:task_type:view','master:priority:view','master:status:view'] },
  { name:'leader', label:'Leader Inventory', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','dashboard:team','report:view','productivity:view','productivity:rule:view','chat:access'] },
  { name:'supervisor', label:'Supervisor', perms:['ticket:view_all','ticket:claim','ticket:update','ticket:complete','ticket:upload','ticket:comment','ticket:assign','kpi:view_own','kpi:view_team','kpi:view_all','dashboard:team','report:view','report:export','kpi:configure','productivity:view','productivity:rule:view','chat:access'] },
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
    'export:tickets','export:productivity','export:kpi','export:dashboard','export:daily_report','export:cycle_count','export:bin','export:item',
    'template:view','template:create','template:update','template:activate','template:process'] },
  { name:'super_user', label:'Super User', perms:[...PERMISSIONS] }
];

async function seed() {
  const db = getDb();
  for (const p of PERMISSIONS) {
    await insertIgnore('INSERT INTO permissions (code,label) VALUES (?,?)', [p, p]);
  }

  const roleIds = {};
  for (const r of ROLES) {
    await insertIgnore('INSERT INTO roles (name,label) VALUES (?,?)', [r.name, r.label]);
    const rid = (await db.get('SELECT id FROM roles WHERE name=?', [r.name])).id;
    roleIds[r.name] = rid;
    for (const p of r.perms) {
      await insertIgnore('INSERT INTO role_permissions (role_id,permission_id) SELECT ?, id FROM permissions WHERE code=?', [rid, p]);
    }
  }

  // Master data — check-then-insert (idempotent on BOTH drivers: these tables
  // have no UNIQUE(name) constraint, so insertIgnore/INSERT OR IGNORE cannot
  // dedupe them. Running seed twice must not produce duplicate master rows.
  const def = async (t, rows) => {
    for (const x of rows) {
      const exists = await db.get(`SELECT id FROM ${t} WHERE name = ?`, [x]);
      if (!exists) await db.run(`INSERT INTO ${t} (name) VALUES (?)`, [x]);
    }
  };
  await def('master_departments', ['Inventory','Quality','Outbound','Inbound','Engineering']);
  await def('master_task_types', ['Tambah BIN','Hapus BIN','Update BIN','Relokasi Barang','Cycle Count','Stock Opname','Mark Out','Investigasi Selisih','Label BIN','Update Master','Lainnya']);
  await def('master_priorities', ['Low','Medium','High','Critical']);
  await def('master_report_types', ['Cycle Count','Stock Opname','Mark Out','Relocation','Bin Creation','Bin Deletion','Investigation','Adjustment','Lainnya']);
  await def('master_status', ['Open','Claimed','Process','Done']);

  // SLA per task type (menit) + bobot poin (default_weight) — default operasional
  // Nilai mengikuti reference Lovable (screenshot Aturan SLA).
  const slaDefaults = [
    ['Tambah BIN', 30, 1], ['Hapus BIN', 30, 1], ['Update BIN', 30, 1],
    ['Relokasi Barang', 240, 2], ['Cycle Count', 1440, 1], ['Stock Opname', 1440, 3],
    ['Mark Out', 120, 0.5], ['Investigasi Selisih', 480, 2], ['Label BIN', 60, 0.5],
    ['Update Master', 120, 1], ['Lainnya', 240, 1],
  ];
  for (const [ttName, minutes, weight] of slaDefaults) {
    const tt = await db.get('SELECT id FROM master_task_types WHERE name = ?', [ttName]);
    if (!tt) continue;
    await db.run('UPDATE master_task_types SET default_weight=? WHERE id=?', [weight, tt.id]);
    const sl = await db.get('SELECT id FROM sla_config WHERE task_type_id = ?', [tt.id]);
    if (sl) await db.run('UPDATE sla_config SET minutes=? WHERE id=?', [minutes, sl.id]);
    else await db.run('INSERT INTO sla_config (task_type_id, minutes, is_active) VALUES (?,?,1)', [tt.id, minutes]);
  }
  // Warehouses — real INVOPRO locations (idempotent by code)
  const whList = [
    ['320 Main DC', 'WH01', 'Main DC'],
    ['323 Reverse', 'WH02', 'Reverse'],
    ['337 Ecommerce', 'WH03', 'Ecommerce'],
    ['379 Reverse Ecom', 'WH04', 'Reverse Ecom'],
  ];
  for (const [name, code, loc] of whList) {
    const ex = await db.get('SELECT id FROM warehouses WHERE code = ?', [code]);
    if (ex) await db.run('UPDATE warehouses SET name=?, location=? WHERE id=?', [name, loc, ex.id]);
    else await insertIgnore('INSERT INTO warehouses (name,code,location) VALUES (?,?,?)', [name, code, loc]);
  }

  // Areas — real INVOPRO areas for the main DC (idempotent by code)
  const wh01 = await db.get("SELECT id FROM warehouses WHERE code='WH01'");
  if (wh01) {
    for (const [name, code] of [['ALKES', 'ALKES'], ['PHARMACY', 'PHARMACY'], ['MAIN DC', 'MAIN_DC'], ['WHB', 'WHB'], ['WHA', 'WHA']]) {
      const ex = await db.get('SELECT id FROM areas WHERE code = ?', [code]);
      if (ex) await db.run('UPDATE areas SET name=?, warehouse_id=? WHERE id=?', [name, wh01.id, ex.id]);
      else await insertIgnore('INSERT INTO areas (warehouse_id, name, code) VALUES (?,?,?)', [wh01.id, name, code]);
    }
  }

  // KPI rules default
  const now = nowIso();
  const suRow = await db.get("SELECT id FROM users WHERE email='admin@wipms.com'");
  const su = suRow ? suRow.id : 1;
  const kpiSeed = [
    ['Target Produktivitas Bulanan','KPI_PROD_M','PRODUCTIVITY_POINTS',500,'POINTS'],
    ['Target Penyelesaian','KPI_COMPRATE_M','COMPLETION_RATE',95,'PERCENT'],
    ['Target SLA','KPI_SLA_M','SLA_ACHIEVEMENT',90,'PERCENT'],
    ['Target Waktu Selesai','KPI_AVGTIME_M','AVERAGE_COMPLETION_TIME',3600,'SECONDS'],
    ['Target Task Selesai','KPI_TASKS_M','COMPLETED_TASKS',40,'COUNT'],
    ['Target Kuantitas','KPI_QTY_M','QUANTITY_COMPLETED',1000,'COUNT'],
  ];
  for (const [name, code, metric, target, unit] of kpiSeed) {
    await insertIgnore(`INSERT INTO kpi_rules (name,code,metric,target_value,unit,period_type,scope,effective_from,is_active,version,created_by,created_at)
      VALUES (?,?,?,?,?,?,?,?,1,1,?,?)`, [name, code, metric, target, unit, 'MONTHLY', 'GLOBAL', now, su, now]);
  }

  // SLA default
  const slaMap = { 'Tambah BIN':30,'Hapus BIN':30,'Update BIN':30,'Mark Out':120,'Cycle Count':1440,'Relokasi Barang':240,'Stock Opname':1440,'Putaway / Pickbin':30,'Receiving Test':30,'Investigasi Selisih':480,'Label BIN':60,'Update Master':120,'Lainnya':240 };
  const taskTypes = await db.all('SELECT id,name FROM master_task_types');
  for (const t of taskTypes) {
    if (slaMap[t.name]) await insertIgnore('INSERT INTO sla_config (task_type_id,minutes) VALUES (?,?)', [t.id, slaMap[t.name]]);
  }

  // Seed users (password: password123)
  const r = (n) => roleIds[n];
  const users = [
    ['user@wipms.com','whuser','Warehouse User',r('warehouse_user')],
    ['staff@wipms.com','staff','Inventory Staff',r('inventory_staff')],
    ['leader@wipms.com','leader','Leader Inventory',r('leader')],
    ['sup@wipms.com','sup','Supervisor',r('supervisor')],
    ['admin@wipms.com','admin','Admin',r('admin')],
    ['su@wipms.com','su','Super User',r('super_user')],
  ];
  for (const [email, username, fullName, roleId] of users) {
    await insertIgnore('INSERT INTO users (email,username,password_hash,full_name,role_id) VALUES (?,?,?,?,?)',
      [email, username, bcrypt.hashSync('password123', 10), fullName, roleId]);
  }

  // ---- TASK 002: task type productivity metadata ----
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
  for (const [name, m] of Object.entries(TT_META)) {
    await db.run(`UPDATE master_task_types SET code=?, category=?, default_unit=?, requires_quantity=?, allows_custom_name=?, display_order=? WHERE name=?`,
      [m.code, m.category, m.default_unit, m.rq, m.custom, m.order, name]);
  }

  // ---- TASK 002: default productivity rules ----
  const defaultPrioMult = JSON.stringify({ LOW:100, MEDIUM:100, HIGH:150, CRITICAL:200 });
  const nowIsoTs = nowIso();
  const suRow2 = await db.get("SELECT id FROM users WHERE role_id=(SELECT id FROM roles WHERE name='super_user') LIMIT 1");
  const suId = suRow2 ? suRow2.id : su;
  const ttAll = await db.all('SELECT id,name,default_unit,requires_quantity FROM master_task_types');
  for (const t of ttAll) {
    const m = TT_META[t.name];
    if (!m) continue;
    await insertIgnore(`INSERT INTO productivity_rules
      (name, task_type_id, unit, points_per_unit, base_points, priority_multiplier, sla_bonus_percent, sla_penalty_percent, effective_from, version, is_active, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,1,1,?)`,
      [`${t.name} default`, t.id, m.default_unit, m.ppu, m.base, defaultPrioMult, 10, -20, nowIsoTs, suId]);
  }
  await insertIgnore('INSERT INTO productivity_rules (name, task_type_id, unit, points_per_unit, base_points, priority_multiplier, sla_bonus_percent, sla_penalty_percent, effective_from, version, is_active, created_by) VALUES (?,?,?,?,?,?,?,?,?,1,1,?)',
    ['Global ticket completion base', null, 'TICKET', 0, 100, defaultPrioMult, 0, 0, nowIsoTs, suId]);

  console.log('SEED DONE. Roles:', Object.keys(roleIds).length, '| Users: 6 | Perms:', PERMISSIONS.length);
}

seed().catch((e) => { console.error('SEED FAILED', e); process.exit(1); });
