
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import db from './db.js';
import { authMiddleware, requirePerm, signToken, verifyPassword, getPermsForRole } from './auth.js';
import { geminiChat } from './gemini.js';
import path from 'path';
import fs from 'fs';

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
const limiter = rateLimit({ windowMs: 15*60*1000, max: 200 });
app.use('/api/', limiter);

const PORT = process.env.PORT || 4000;
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function auditLog(userId, action, table, recordId, changes, ip) {
  db.prepare(`INSERT INTO audit_logs (user_id, action, table_name, record_id, changes, ip_address) VALUES (?,?,?,?,?,?)`)
    .run(userId, action, table, recordId, JSON.stringify(changes || {}), ip || null);
}

// ---------- AUTH ----------
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !verifyPassword(password, u.password_hash)) return res.status(401).json({ ok: false, msg: 'Email/password salah' });
  const token = signToken(u);
  res.json({ ok: true, token, user: { id: u.id, email: u.email, full_name: u.full_name, role: u.role_id, perms: getPermsForRole(u.role_id) } });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ ok: true, user: { id: req.user.id, email: req.user.email, full_name: req.user.full_name, role: req.user.role_id, perms: Array.from(req.perms) } });
});

// ---------- TICKETS ----------
function ticketNo() {
  const d = new Date();
  const ym = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}`;
  const cnt = db.prepare("SELECT COUNT(*) c FROM tickets WHERE ticket_no LIKE ?").get(`TKT-${ym}-%`).c + 1;
  return `TKT-${ym}-${String(cnt).padStart(4,'0')}`;
}

app.get('/api/tickets', authMiddleware, (req, res) => {
  const u = req.user; const perms = req.perms;
  let sql = `SELECT t.*, r.name status_name, mt.name task_name, mp.name priority_name, u.full_name pic_name
             FROM tickets t
             LEFT JOIN master_status r ON r.id=t.status_id
             LEFT JOIN master_task_types mt ON mt.id=t.task_type_id
             LEFT JOIN master_priorities mp ON mp.id=t.priority_id
             LEFT JOIN users u ON u.id=t.pic_id WHERE 1=1`;
  const params = [];
  if (!perms.has('ticket:view_all')) { sql += ' AND t.reporter_id=?'; params.push(u.id); }
  sql += ' ORDER BY t.created_at DESC LIMIT 200';
  res.json({ ok: true, tickets: db.prepare(sql).all(...params) });
});

app.post('/api/tickets', authMiddleware, requirePerm('ticket:create'), (req, res) => {
  const b = req.body;
  const no = ticketNo();
  const statusOpen = db.prepare("SELECT id FROM master_status WHERE name='Open'").get().id;
  const info = db.prepare(`INSERT INTO tickets (ticket_no,reporter_id,department_id,warehouse_id,area_id,task_type_id,priority_id,status_id,description,custom_task,sla_minutes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(no, req.user.id, b.department_id, b.warehouse_id, b.area_id, b.task_type_id, b.priority_id, statusOpen, b.description, b.custom_task, b.sla_minutes);
  db.prepare("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)").run(info.lastInsertRowid, req.user.id, 'CREATE', no);
  res.json({ ok: true, ticket_id: info.lastInsertRowid, ticket_no: no });
});

app.post('/api/tickets/:id/claim', authMiddleware, requirePerm('ticket:claim'), (req, res) => {
  const id = req.params.id;
  const claimed = db.prepare("SELECT id FROM master_status WHERE name='Claimed'").get().id;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  if (!t) return res.status(404).json({ ok: false });
  if (t.pic_id) return res.status(400).json({ ok: false, msg: 'Sudah di-claim' });
  db.prepare("UPDATE tickets SET pic_id=?, status_id=?, start_time=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.user.id, claimed, id);
  db.prepare("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)").run(id, req.user.id, 'CLAIM', req.user.full_name);
  res.json({ ok: true });
});

app.post('/api/tickets/:id/complete', authMiddleware, requirePerm('ticket:complete'), (req, res) => {
  const id = req.params.id;
  const done = db.prepare("SELECT id FROM master_status WHERE name='Done'").get().id;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  db.prepare("UPDATE tickets SET status_id=?, finish_time=datetime('now'), processing_seconds=CAST((julianday(finish_time)-julianday(COALESCE(start_time,created_at)))*86400 AS INT), updated_at=datetime('now') WHERE id=?").run(done, id);
  db.prepare("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)").run(id, req.user.id, 'COMPLETE', 'Done');
  auditLog(req.user.id, 'COMPLETE_TICKET', 'tickets', id, { status_id: done }, req.ip);
  // Notification — KPI is derived from productivity_transactions, not computed here
  if (tDone.pic_id) db.prepare("INSERT INTO notifications (user_id,type,ref_id,message) VALUES (?,?,?,?)").run(tDone.pic_id, 'ticket_done', id, `Ticket ${tDone.ticket_no} selesai.`);
  res.json({ ok: true });
});

app.post('/api/tickets/:id/assign', authMiddleware, requirePerm('ticket:assign'), (req, res) => {
  const id = req.params.id;
  const { assignee_id } = req.body;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  if (t.pic_id) return res.status(400).json({ ok: false, msg: 'Ticket sudah memiliki PIC' });
  const claimed = db.prepare("SELECT id FROM master_status WHERE name='Claimed'").get().id;
  db.prepare("UPDATE tickets SET pic_id=?, status_id=?, start_time=datetime('now'), updated_at=datetime('now') WHERE id=?").run(assignee_id || req.user.id, claimed, id);
  db.prepare('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)').run(id, req.user.id, 'ASSIGN', assignee_id || req.user.id);
  auditLog(req.user.id, 'ASSIGN_TICKET', 'tickets', id, { assignee_id: assignee_id || req.user.id, status_id: claimed }, req.ip);
  res.json({ ok: true });
});

app.put('/api/tickets/:id', authMiddleware, requirePerm('ticket:update'), (req, res) => {
  const id = req.params.id;
  const { description, status_id, priority_id } = req.body;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  const updates = [];
  const params = [];
  if (description !== undefined) { updates.push('description=?'); params.push(description); }
  if (status_id !== undefined) { updates.push('status_id=?'); params.push(status_id); }
  if (priority_id !== undefined) { updates.push('priority_id=?'); params.push(priority_id); }
  if (!updates.length) return res.status(400).json({ ok: false, msg: 'Tidak ada pembaruan' });
  updates.push("updated_at=datetime('now')");
  params.push(id);
  db.prepare(`UPDATE tickets SET ${updates.join(', ')} WHERE id=?`).run(...params);
  db.prepare('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)').run(id, req.user.id, 'UPDATE', JSON.stringify(req.body));
  auditLog(req.user.id, 'UPDATE_TICKET', 'tickets', id, req.body, req.ip);
  res.json({ ok: true });
});

app.get('/api/master/task-types', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT id,name,default_weight,category FROM master_task_types ORDER BY id').all();
  res.json({ ok: true, task_types: rows });
});

app.get('/api/master/priorities', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT id,name,level,color FROM master_priorities ORDER BY level').all();
  res.json({ ok: true, priorities: rows });
});

app.get('/api/master/statuses', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT id,name,order_seq FROM master_status ORDER BY order_seq').all();
  res.json({ ok: true, statuses: rows });
});

app.get('/api/master/warehouses', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT id,name,code,location FROM warehouses ORDER BY id').all();
  res.json({ ok: true, warehouses: rows });
});

app.get('/api/master/areas', authMiddleware, (req, res) => {
  const warehouseId = req.query.warehouse_id;
  const query = warehouseId ? 'SELECT id,warehouse_id,name,code FROM areas WHERE warehouse_id=? ORDER BY id' : 'SELECT id,warehouse_id,name,code FROM areas ORDER BY id';
  const rows = warehouseId ? db.prepare(query).all(warehouseId) : db.prepare(query).all();
  res.json({ ok: true, areas: rows });
});

app.get('/api/master/report-types', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT id,name,category FROM master_report_types ORDER BY id').all();
  res.json({ ok: true, report_types: rows });
});

app.post('/api/daily-reports', authMiddleware, requirePerm('report:view'), (req, res) => {
  const { report_type_id, date, qty, unit, location, start_time, finish_time, duration_seconds, note } = req.body;
  if (!report_type_id || !date) return res.status(400).json({ ok: false, msg: 'report_type_id dan date diperlukan' });
  const info = db.prepare(`INSERT INTO daily_reports (user_id,report_type_id,date,qty,unit,location,start_time,finish_time,duration_seconds,note) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(req.user.id, report_type_id, date, qty || 0, unit || '', location || '', start_time || '', finish_time || '', duration_seconds || 0, note || '');
  auditLog(req.user.id, 'CREATE_DAILY_REPORT', 'daily_reports', info.lastInsertRowid, req.body, req.ip);
  res.json({ ok: true, report_id: info.lastInsertRowid });
});

app.get('/api/daily-reports', authMiddleware, (req, res) => {
  const rows = db.prepare(`SELECT d.*, u.full_name user_name, rt.name report_type
    FROM daily_reports d
    LEFT JOIN users u ON u.id=d.user_id
    LEFT JOIN master_report_types rt ON rt.id=d.report_type_id
    ORDER BY d.date DESC, d.created_at DESC`).all();
  res.json({ ok: true, reports: rows });
});

app.get('/api/tickets/:id', authMiddleware, (req, res) => {
  const id = req.params.id;
  const t = db.prepare(`SELECT t.*, r.name status_name, mt.name task_name, mp.name priority_name,
      u.full_name pic_name, w.name warehouse_name, a.name area_name
    FROM tickets t
    LEFT JOIN master_status r ON r.id=t.status_id
    LEFT JOIN master_task_types mt ON mt.id=t.task_type_id
    LEFT JOIN master_priorities mp ON mp.id=t.priority_id
    LEFT JOIN users u ON u.id=t.pic_id
    LEFT JOIN warehouses w ON w.id=t.warehouse_id
    LEFT JOIN areas a ON a.id=t.area_id
    WHERE t.id = ?`).get(id);
  if (!t) return res.status(404).json({ ok: false });
  const comments = db.prepare(`SELECT c.*, u.full_name user_name
    FROM ticket_comments c LEFT JOIN users u ON u.id=c.user_id
    WHERE c.ticket_id=? ORDER BY c.created_at`).all(id);
  const history = db.prepare(`SELECT h.*, u.full_name user_name
    FROM ticket_history h LEFT JOIN users u ON u.id=h.user_id
    WHERE h.ticket_id=? ORDER BY h.created_at`).all(id);
  const images = db.prepare('SELECT * FROM ticket_images WHERE ticket_id=?').all(id);
  res.json({ ok: true, ticket: t, comments, history, images });
});

app.post('/api/tickets/:id/comments', authMiddleware, requirePerm('ticket:comment'), (req, res) => {
  const id = req.params.id;
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ ok: false, msg: 'Komentar tidak boleh kosong' });
  const ticket = db.prepare('SELECT id FROM tickets WHERE id=?').get(id);
  if (!ticket) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  const info = db.prepare('INSERT INTO ticket_comments (ticket_id,user_id,text) VALUES (?,?,?)').run(id, req.user.id, text.trim());
  db.prepare('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)').run(id, req.user.id, 'COMMENT', text.trim().slice(0, 160));
  res.json({ ok: true, comment_id: info.lastInsertRowid });
});

// ---------- DASHBOARD ----------
app.get('/api/dashboard', authMiddleware, (req, res) => {
  const today = new Date().toISOString().slice(0,10);
  const month = today.slice(0,7);

  const stats = db.prepare(`SELECT
    COUNT(*) total,
    SUM(CASE WHEN s.name='Open' THEN 1 ELSE 0 END) open,
    SUM(CASE WHEN s.name='Process' THEN 1 ELSE 0 END) process,
    SUM(CASE WHEN s.name='Done' THEN 1 ELSE 0 END) done,
    SUM(CASE WHEN s.name='Open' AND datetime(t.created_at) < datetime('now','-1 day') THEN 1 ELSE 0 END) overdue
    FROM tickets t LEFT JOIN master_status s ON s.id=t.status_id WHERE date(t.created_at)=?`).get(today);

  const productivityToday = db.prepare(`SELECT COALESCE(SUM(points_earned),0) total FROM productivity_transactions WHERE is_void=0 AND date(datetime(created_at,'+7 hours'))=?`).get(today).total;
  const productivityMonth = db.prepare(`SELECT COALESCE(SUM(points_earned),0) total FROM productivity_transactions WHERE is_void=0 AND strftime('%Y-%m', datetime(created_at,'+7 hours'))=?`).get(month).total;
  const avgCompletionSec = db.prepare(`SELECT AVG(processing_seconds) avg_sec FROM tickets WHERE processing_seconds IS NOT NULL`).get().avg_sec || 0;
  const avgCompletionTime = Math.round(avgCompletionSec);

  const leaderboard = db.prepare(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts, COUNT(DISTINCT pt.id) tickets
    FROM users u JOIN productivity_transactions pt ON pt.user_id=u.id
    WHERE pt.is_void=0 AND date(datetime(pt.created_at,'+7 hours'))=?
    GROUP BY u.id ORDER BY pts DESC LIMIT 10`).all(today);

  const topPerformer = leaderboard[0] || { full_name: '-', pts: 0 };
  const bottomPerformer = db.prepare(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts
    FROM users u JOIN productivity_transactions pt ON pt.user_id=u.id
    WHERE pt.is_void=0 AND date(datetime(pt.created_at,'+7 hours'))=?
    GROUP BY u.id ORDER BY pts ASC LIMIT 1`).get(today) || { full_name: '-', pts: 0 };

  const ticketTrend = db.prepare(`SELECT date(created_at) date, COUNT(*) count FROM tickets WHERE date(created_at) >= date('now','-6 days') GROUP BY date(created_at) ORDER BY date(created_at)`).all();
  const productivityTrend = db.prepare(`SELECT date(datetime(created_at,'+7 hours')) date, COALESCE(SUM(points_earned),0) count FROM productivity_transactions WHERE is_void=0 AND date(datetime(created_at,'+7 hours')) >= date('now','-6 days') GROUP BY date ORDER BY date`).all();

  res.json({ ok: true, stats, leaderboard, date: today, productivityToday, productivityMonth, avgCompletionTime, topPerformer, bottomPerformer, ticketTrend, productivityTrend });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0').get(req.user.id).c;
  res.json({ ok: true, notifications: rows, unread });
});
app.post('/api/notifications/:id/read', authMiddleware, (req, res) => {
  db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// ---------- KPI RULES (Super User config) ----------
app.get('/api/kpi/rules', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM kpi_rules ORDER BY id').all();
  res.json({ ok: true, rules: rows });
});
app.put('/api/kpi/rules/:id', authMiddleware, requirePerm('kpi:configure'), (req, res) => {
  const { base_points, multiplier, bonus_before_sla_pct, penalty_after_sla_pct, critical_multiplier, is_active } = req.body;
  db.prepare(`UPDATE kpi_rules SET base_points=?, multiplier=?, bonus_before_sla_pct=?, penalty_after_sla_pct=?, critical_multiplier=?, is_active=?, updated_by=? WHERE id=?`)
    .run(base_points, multiplier, bonus_before_sla_pct, penalty_after_sla_pct, critical_multiplier, is_active ? 1 : 0, req.user.id, req.params.id);
  db.prepare("INSERT INTO config_history (table_name,record_id,field,new_val,changed_by) VALUES ('kpi_rules',?,'bobot',?,?)").run(req.params.id, JSON.stringify(req.body), req.user.id);
  res.json({ ok: true });
});
app.post('/api/kpi/recompute', authMiddleware, requirePerm('kpi:configure'), (req, res) => {
  const result = kpiService.recalculate((req.body.period_type || 'MONTHLY').toUpperCase());
  res.json({ ok: true, ...result });
});

// ---------- EXCEL/CSV EXPORT ----------
app.get('/api/export/:type', authMiddleware, requirePerm('report:export'), (req, res) => {
  const { type } = req.params;
  let rows, headers, filename;
  if (type === 'tickets') {
    rows = db.prepare(`SELECT t.ticket_no, mt.name task, mp.name priority, s.name status, u.full_name pic, t.created_at FROM tickets t LEFT JOIN master_task_types mt ON mt.id=t.task_type_id LEFT JOIN master_priorities mp ON mp.id=t.priority_id LEFT JOIN master_status s ON s.id=t.status_id LEFT JOIN users u ON u.id=t.pic_id ORDER BY t.created_at DESC`).all();
    headers = ['ticket_no','task','priority','status','pic','created_at'];
  } else if (type === 'productivity') {
    rows = db.prepare(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts, COUNT(DISTINCT pt.id) tickets FROM users u LEFT JOIN productivity_transactions pt ON pt.user_id=u.id WHERE pt.is_void=0 GROUP BY u.id ORDER BY pts DESC`).all();
    headers = ['full_name','points','tickets'];
  } else if (type === 'kpi') {
    rows = db.prepare(`SELECT u.full_name, pt.period_type, pt.period_key, COALESCE(SUM(pt.actual_value),0) val FROM users u LEFT JOIN kpi_results pt ON pt.user_id=u.id GROUP BY u.id, pt.period_key ORDER BY pt.period_key DESC`).all();
    headers = ['full_name','period_type','period_key','value'];
  } else {
    return res.status(400).json({ ok: false, msg: 'unknown type' });
  }
  filename = `wipms_${type}_${Date.now()}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let csv = headers.join(',') + '\n';
  for (const r of rows) csv += headers.map(h => esc(r[h])).join(',') + '\n';
  res.send(csv);
});

// ---------- HEALTH ----------
app.get('/api/health', (req, res) => res.json({ ok: true, ts: Date.now() }));


// ---------- AI ASSIST (Gemini free) ----------
app.post('/api/ai/chat', authMiddleware, async (req, res) => {
  const { prompt, history } = req.body;
  if (!prompt) return res.status(400).json({ ok: false, msg: 'prompt required' });
  try {
    const text = await geminiChat(prompt, history || []);
    res.json({ ok: true, text });
  } catch (e) { res.status(500).json({ ok: false, msg: String(e) }); }
});

// ---------- LAYERED API (TASK 001) ----------
// Mounted BEFORE the SPA catch-all so /api/v1/* is not swallowed by app.get('*').
import { createApp } from './app.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
const layeredRouter = createApp({ withAliases: false, withCatchAll: false });
app.use(layeredRouter);
// error handling for the layered API (server.js owns the error middleware)
app.use('/api/v1', errorHandler);
app.use('/api/auth', errorHandler);
app.use('/api/tickets', errorHandler);

const distPath = path.join(process.cwd(), '../frontend/dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => console.log(`WIPMS backend on :${PORT}`));
