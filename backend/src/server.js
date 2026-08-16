import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { getDb, nowIso } from './config/database.js';
import { authMiddleware, requirePerm, signToken, verifyPassword, getPermsForRole } from './auth.js';
import { geminiChat } from './gemini.js';
import kpiService from './services/kpi.service.js';
import path from 'path';
import fs from 'fs';

const app = express();
app.set('trust proxy', 1); // nginx di depan — X-Forwarded-For utk rate-limit akurat
app.use(cors());
app.use(express.json({ limit: '10mb' }));
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 2000 });
app.use('/api/', limiter);

const PORT = process.env.PORT || 4000;
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---- WIB date helpers (driver-agnostic; used in SQL as substr(...) bounds) ----
function todayUtc() { return new Date().toISOString().slice(0, 10); }
function todayWib() { return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10); }
function daysAgoUtc(n) { return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10); }
function daysAgoWib(n) { return new Date(Date.now() + 7 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10); }
function monthWib() { return todayWib().slice(0, 7); }

async function auditLog(userId, action, table, recordId, changes, ip) {
  await getDb().run(
    `INSERT INTO audit_logs (user_id, action, table_name, record_id, changes, ip_address) VALUES (?,?,?,?,?,?)`,
    [userId, action, table, recordId, JSON.stringify(changes || {}), ip || null]
  );
}

// ---------- AUTH ----------
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const u = await getDb().get('SELECT * FROM users WHERE email=?', [email]);
  if (!u || !verifyPassword(password, u.password_hash)) return res.status(401).json({ ok: false, msg: 'Email/password salah' });
  const token = signToken(u);
  res.json({ ok: true, token, user: { id: u.id, email: u.email, full_name: u.full_name, role: u.role_id, perms: getPermsForRole(u.role_id) } });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ ok: true, user: { id: req.user.id, email: req.user.email, full_name: req.user.full_name, role: req.user.role_id, perms: Array.from(req.perms) } });
});

// ---------- TICKETS ----------
async function ticketNo() {
  const d = new Date();
  const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
  const cnt = (await getDb().get('SELECT COUNT(*) c FROM tickets WHERE ticket_no LIKE ?', [`TKT-${ym}-%`])).c + 1;
  return `TKT-${ym}-${String(cnt).padStart(4, '0')}`;
}

app.get('/api/tickets', authMiddleware, async (req, res) => {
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
  res.json({ ok: true, tickets: await getDb().all(sql, params) });
});

app.post('/api/tickets', authMiddleware, requirePerm('ticket:create'), async (req, res) => {
  const b = req.body;
  const no = await ticketNo();
  const statusOpen = (await getDb().get("SELECT id FROM master_status WHERE name='Open'")).id;
  const id = await getDb().insert(`INSERT INTO tickets (ticket_no,reporter_id,department_id,warehouse_id,area_id,task_type_id,priority_id,status_id,description,custom_task,sla_minutes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [no, req.user.id, b.department_id, b.warehouse_id, b.area_id, b.task_type_id, b.priority_id, statusOpen, b.description, b.custom_task, b.sla_minutes]);
  await getDb().run("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)", [id, req.user.id, 'CREATE', no]);
  res.json({ ok: true, ticket_id: id, ticket_no: no });
});

app.post('/api/tickets/:id/claim', authMiddleware, requirePerm('ticket:claim'), async (req, res) => {
  const id = req.params.id;
  const claimed = (await getDb().get("SELECT id FROM master_status WHERE name='Claimed'")).id;
  const t = await getDb().get('SELECT * FROM tickets WHERE id=?', [id]);
  if (!t) return res.status(404).json({ ok: false });
  if (t.pic_id) return res.status(400).json({ ok: false, msg: 'Sudah di-claim' });
  await getDb().run("UPDATE tickets SET pic_id=?, status_id=?, start_time=?, updated_at=? WHERE id=?",
    [req.user.id, claimed, nowIso(), nowIso(), id]);
  await getDb().run("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)", [id, req.user.id, 'CLAIM', req.user.full_name]);
  res.json({ ok: true });
});

app.post('/api/tickets/:id/complete', authMiddleware, requirePerm('ticket:complete'), async (req, res) => {
  const id = req.params.id;
  const done = (await getDb().get("SELECT id FROM master_status WHERE name='Done'")).id;
  const t = await getDb().get('SELECT * FROM tickets WHERE id=?', [id]);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  // duration computed in JS (replaces SQLite julianday)
  let durationSeconds = null;
  const start = t.start_time || t.created_at;
  if (start) {
    const ms = new Date(t.finish_time || nowIso().replace(' ', 'T') + 'Z') - new Date(start.replace(' ', 'T') + 'Z');
    if (!isNaN(ms)) durationSeconds = Math.max(0, Math.round(ms / 1000));
  }
  await getDb().run("UPDATE tickets SET status_id=?, finish_time=?, processing_seconds=?, updated_at=? WHERE id=?",
    [done, nowIso(), durationSeconds, nowIso(), id]);
  await getDb().run("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)", [id, req.user.id, 'COMPLETE', 'Done']);
  await auditLog(req.user.id, 'COMPLETE_TICKET', 'tickets', id, { status_id: done }, req.ip);
  if (t.pic_id) await getDb().run("INSERT INTO notifications (user_id,type,ref_id,message) VALUES (?,?,?,?)",
    [t.pic_id, 'ticket_done', id, `Ticket ${t.ticket_no} selesai.`]);
  res.json({ ok: true });
});

app.post('/api/tickets/:id/assign', authMiddleware, requirePerm('ticket:assign'), async (req, res) => {
  const id = req.params.id;
  const { assignee_id } = req.body;
  const t = await getDb().get('SELECT * FROM tickets WHERE id=?', [id]);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  if (t.pic_id) return res.status(400).json({ ok: false, msg: 'Ticket sudah memiliki PIC' });
  const claimed = (await getDb().get("SELECT id FROM master_status WHERE name='Claimed'")).id;
  await getDb().run("UPDATE tickets SET pic_id=?, status_id=?, start_time=?, updated_at=? WHERE id=?",
    [assignee_id || req.user.id, claimed, nowIso(), nowIso(), id]);
  await getDb().run('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)',
    [id, req.user.id, 'ASSIGN', assignee_id || req.user.id]);
  await auditLog(req.user.id, 'ASSIGN_TICKET', 'tickets', id, { assignee_id: assignee_id || req.user.id, status_id: claimed }, req.ip);
  res.json({ ok: true });
});

app.put('/api/tickets/:id', authMiddleware, requirePerm('ticket:update'), async (req, res) => {
  const id = req.params.id;
  const { description, status_id, priority_id } = req.body;
  const t = await getDb().get('SELECT * FROM tickets WHERE id=?', [id]);
  if (!t) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  const updates = [];
  const params = [];
  if (description !== undefined) { updates.push('description=?'); params.push(description); }
  if (status_id !== undefined) { updates.push('status_id=?'); params.push(status_id); }
  if (priority_id !== undefined) { updates.push('priority_id=?'); params.push(priority_id); }
  if (!updates.length) return res.status(400).json({ ok: false, msg: 'Tidak ada pembaruan' });
  updates.push('updated_at=?');
  params.push(nowIso(), id);
  await getDb().run(`UPDATE tickets SET ${updates.join(', ')} WHERE id=?`, params);
  await getDb().run('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)', [id, req.user.id, 'UPDATE', JSON.stringify(req.body)]);
  await auditLog(req.user.id, 'UPDATE_TICKET', 'tickets', id, req.body, req.ip);
  res.json({ ok: true });
});

app.get('/api/master/task-types', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT id,name,default_weight,category FROM master_task_types ORDER BY id');
  res.json({ ok: true, task_types: rows });
});

app.get('/api/master/priorities', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT id,name,level,color FROM master_priorities ORDER BY level');
  res.json({ ok: true, priorities: rows });
});

app.get('/api/master/statuses', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT id,name,order_seq FROM master_status ORDER BY order_seq');
  res.json({ ok: true, statuses: rows });
});

app.get('/api/master/warehouses', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT id,name,code,location FROM warehouses ORDER BY id');
  res.json({ ok: true, warehouses: rows });
});

app.get('/api/master/areas', authMiddleware, async (req, res) => {
  const warehouseId = req.query.warehouse_id;
  const query = warehouseId ? 'SELECT id,warehouse_id,name,code FROM areas WHERE warehouse_id=? ORDER BY id' : 'SELECT id,warehouse_id,name,code FROM areas ORDER BY id';
  const rows = warehouseId ? await getDb().all(query, [warehouseId]) : await getDb().all(query);
  res.json({ ok: true, areas: rows });
});

app.get('/api/master/report-types', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT id,name,category FROM master_report_types ORDER BY id');
  res.json({ ok: true, report_types: rows });
});

app.post('/api/daily-reports', authMiddleware, requirePerm('report:view'), async (req, res) => {
  const { report_type_id, date, qty, unit, location, start_time, finish_time, duration_seconds, note } = req.body;
  if (!report_type_id || !date) return res.status(400).json({ ok: false, msg: 'report_type_id dan date diperlukan' });
  const id = await getDb().insert(`INSERT INTO daily_reports (user_id,report_type_id,date,qty,unit,location,start_time,finish_time,duration_seconds,note) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [req.user.id, report_type_id, date, qty || 0, unit || '', location || '', start_time || '', finish_time || '', duration_seconds || 0, note || '']);
  await auditLog(req.user.id, 'CREATE_DAILY_REPORT', 'daily_reports', id, req.body, req.ip);
  res.json({ ok: true, report_id: id });
});

app.get('/api/daily-reports', authMiddleware, async (req, res) => {
  const rows = await getDb().all(`SELECT d.*, u.full_name user_name, rt.name report_type
    FROM daily_reports d
    LEFT JOIN users u ON u.id=d.user_id
    LEFT JOIN master_report_types rt ON rt.id=d.report_type_id
    ORDER BY d.date DESC, d.created_at DESC`);
  res.json({ ok: true, reports: rows });
});

app.get('/api/tickets/:id', authMiddleware, async (req, res) => {
  const id = req.params.id;
  const t = await getDb().get(`SELECT t.*, r.name status_name, mt.name task_name, mp.name priority_name,
      u.full_name pic_name, w.name warehouse_name, a.name area_name
    FROM tickets t
    LEFT JOIN master_status r ON r.id=t.status_id
    LEFT JOIN master_task_types mt ON mt.id=t.task_type_id
    LEFT JOIN master_priorities mp ON mp.id=t.priority_id
    LEFT JOIN users u ON u.id=t.pic_id
    LEFT JOIN warehouses w ON w.id=t.warehouse_id
    LEFT JOIN areas a ON a.id=t.area_id
    WHERE t.id = ?`, [id]);
  if (!t) return res.status(404).json({ ok: false });
  const comments = await getDb().all(`SELECT c.*, u.full_name user_name
    FROM ticket_comments c LEFT JOIN users u ON u.id=c.user_id
    WHERE c.ticket_id=? ORDER BY c.created_at`, [id]);
  const history = await getDb().all(`SELECT h.*, u.full_name user_name
    FROM ticket_history h LEFT JOIN users u ON u.id=h.user_id
    WHERE h.ticket_id=? ORDER BY h.created_at`, [id]);
  const images = await getDb().all('SELECT * FROM ticket_images WHERE ticket_id=?', [id]);
  res.json({ ok: true, ticket: t, comments, history, images });
});

app.post('/api/tickets/:id/comments', authMiddleware, requirePerm('ticket:comment'), async (req, res) => {
  const id = req.params.id;
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ ok: false, msg: 'Komentar tidak boleh kosong' });
  const ticket = await getDb().get('SELECT id FROM tickets WHERE id=?', [id]);
  if (!ticket) return res.status(404).json({ ok: false, msg: 'Ticket tidak ditemukan' });
  const commentId = await getDb().insert('INSERT INTO ticket_comments (ticket_id,user_id,text) VALUES (?,?,?)', [id, req.user.id, text.trim()]);
  await getDb().run('INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)', [id, req.user.id, 'COMMENT', text.trim().slice(0, 160)]);
  res.json({ ok: true, comment_id: commentId });
});

// ---------- DASHBOARD ----------
app.get('/api/dashboard', authMiddleware, async (req, res) => {
  const today = todayUtc();
  const month = monthWib();

  const stats = await getDb().get(`SELECT
    COUNT(*) total,
    SUM(CASE WHEN s.name='Open' THEN 1 ELSE 0 END) open,
    SUM(CASE WHEN s.name='Process' THEN 1 ELSE 0 END) process,
    SUM(CASE WHEN s.name='Done' THEN 1 ELSE 0 END) done,
    SUM(CASE WHEN s.name='Open' AND substr(t.created_at,1,10) < ? THEN 1 ELSE 0 END) overdue
    FROM tickets t LEFT JOIN master_status s ON s.id=t.status_id WHERE substr(t.created_at,1,10)=?`, [today, today]);

  const productivityToday = (await getDb().get(`SELECT COALESCE(SUM(points_earned),0) total FROM productivity_transactions WHERE is_void=0 AND period_date=?`, [todayWib()])).total;
  const productivityMonth = (await getDb().get(`SELECT COALESCE(SUM(points_earned),0) total FROM productivity_transactions WHERE is_void=0 AND substr(period_date,1,7)=?`, [month])).total;
  const avgCompletionSec = (await getDb().get(`SELECT AVG(processing_seconds) avg_sec FROM tickets WHERE processing_seconds IS NOT NULL`)).avg_sec || 0;
  const avgCompletionTime = Math.round(avgCompletionSec);

  const leaderboard = await getDb().all(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts, COUNT(DISTINCT pt.id) tickets
    FROM users u JOIN productivity_transactions pt ON pt.user_id=u.id
    WHERE pt.is_void=0 AND pt.period_date=?
    GROUP BY u.id ORDER BY pts DESC LIMIT 10`, [todayWib()]);

  const topPerformer = leaderboard[0] || { full_name: '-', pts: 0 };
  const bottomPerformer = (await getDb().get(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts
    FROM users u JOIN productivity_transactions pt ON pt.user_id=u.id
    WHERE pt.is_void=0 AND pt.period_date=?
    GROUP BY u.id ORDER BY pts ASC LIMIT 1`, [todayWib()])) || { full_name: '-', pts: 0 };

  const ticketTrend = await getDb().all(`SELECT substr(created_at,1,10) date, COUNT(*) count FROM tickets WHERE substr(created_at,1,10) >= ? GROUP BY substr(created_at,1,10) ORDER BY date`, [daysAgoUtc(6)]);
  const productivityTrend = await getDb().all(`SELECT period_date date, COALESCE(SUM(points_earned),0) count FROM productivity_transactions WHERE is_void=0 AND period_date >= ? GROUP BY period_date ORDER BY date`, [daysAgoWib(6)]);

  res.json({ ok: true, stats, leaderboard, date: today, productivityToday, productivityMonth, avgCompletionTime, topPerformer, bottomPerformer, ticketTrend, productivityTrend });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  const unread = (await getDb().get('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0', [req.user.id])).c;
  res.json({ ok: true, notifications: rows, unread });
});
app.post('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  await getDb().run('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

// ---------- KPI RULES (Super User config) ----------
app.get('/api/kpi/rules', authMiddleware, async (req, res) => {
  const rows = await getDb().all('SELECT * FROM kpi_rules ORDER BY id');
  res.json({ ok: true, rules: rows });
});
app.put('/api/kpi/rules/:id', authMiddleware, requirePerm('kpi:configure'), async (req, res) => {
  const { base_points, multiplier, bonus_before_sla_pct, penalty_after_sla_pct, critical_multiplier, is_active } = req.body;
  await getDb().run(`UPDATE kpi_rules SET base_points=?, multiplier=?, bonus_before_sla_pct=?, penalty_after_sla_pct=?, critical_multiplier=?, is_active=?, updated_by=? WHERE id=?`,
    [base_points, multiplier, bonus_before_sla_pct, penalty_after_sla_pct, critical_multiplier, is_active ? 1 : 0, req.user.id, req.params.id]);
  await getDb().run("INSERT INTO config_history (table_name,record_id,field,new_val,changed_by) VALUES ('kpi_rules',?,'bobot',?,?)", [req.params.id, JSON.stringify(req.body), req.user.id]);
  res.json({ ok: true });
});
app.post('/api/kpi/recompute', authMiddleware, requirePerm('kpi:configure'), async (req, res) => {
  const result = await kpiService.recalculate((req.body.period_type || 'MONTHLY').toUpperCase());
  res.json({ ok: true, ...result });
});

// ---------- EXCEL/CSV EXPORT ----------
app.get('/api/export/:type', authMiddleware, requirePerm('report:export'), async (req, res) => {
  const { type } = req.params;
  let rows, headers, filename;
  if (type === 'tickets') {
    rows = await getDb().all(`SELECT t.ticket_no, mt.name task, mp.name priority, s.name status, u.full_name pic, t.created_at FROM tickets t LEFT JOIN master_task_types mt ON mt.id=t.task_type_id LEFT JOIN master_priorities mp ON mp.id=t.priority_id LEFT JOIN master_status s ON s.id=t.status_id LEFT JOIN users u ON u.id=t.pic_id ORDER BY t.created_at DESC`);
    headers = ['ticket_no', 'task', 'priority', 'status', 'pic', 'created_at'];
  } else if (type === 'productivity') {
    rows = await getDb().all(`SELECT u.full_name, COALESCE(SUM(pt.points_earned),0) pts, COUNT(DISTINCT pt.id) tickets FROM users u LEFT JOIN productivity_transactions pt ON pt.user_id=u.id WHERE pt.is_void=0 GROUP BY u.id ORDER BY pts DESC`);
    headers = ['full_name', 'points', 'tickets'];
  } else if (type === 'kpi') {
    rows = await getDb().all(`SELECT u.full_name, pt.period_type, pt.period_key, COALESCE(SUM(pt.actual_value),0) val FROM users u LEFT JOIN kpi_results pt ON pt.user_id=u.id GROUP BY u.id, pt.period_key ORDER BY pt.period_key DESC`);
    headers = ['full_name', 'period_type', 'period_key', 'value'];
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
import { createApp } from './app.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import notifyService from './services/notify.service.js';

// SSE — notifikasi real-time ticket baru (Panji). Auth via query token
// (EventSource tidak bisa set header Authorization).
app.get('/api/v1/events', (req, res) => {
  const user = notifyService.verifySseToken(req.query.token);
  if (!user) {
    res.status(401).json({ success: false, error: { message: 'Token tidak valid' } });
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // nginx: jangan buffer SSE
  });
  res.write('event: connected\ndata: {}\n\n');
  const cleanup = notifyService.addClient(res);
  req.on('close', cleanup);
});

const layeredRouter = createApp({ withAliases: false, withCatchAll: false });
app.use(layeredRouter);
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

// Serve uploaded ticket attachments (UUID filenames, outside web root) under /uploads.
// Required so the frontend can display images uploaded via POST /tickets/:id/images.
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1h' }));

app.listen(PORT, () => {
  console.log(`WIPMS backend on :${PORT}`);
  // Retensi otomatis chat (Panji): hapus pesan > retentionMonths setiap 24 jam.
  // Di-test skip (isTest), di prod berjalan sebagai interval sederhana.
  if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
    (async () => {
      try {
        const { getTyped } = await import('./repositories/settings.repository.js');
        const chatService = (await import('./services/chat.service.js')).default;
        const runPrune = async () => {
          try {
            const months = Number(getTyped('chat.retention_months') ?? 6);
            const r = await chatService.pruneOldMessages(months);
            if (r.dmDeleted || r.gmDeleted) console.log(`[chat-retention] hapus ${r.dmDeleted} DM, ${r.gmDeleted} forum (retensi ${months} bln)`);
          } catch (e) { console.warn('[chat-retention] gagal:', e.message); }
        };
        await runPrune(); // jalankan sekali saat start
        setInterval(runPrune, 24 * 3600 * 1000); // lalu setiap 24 jam
      } catch { /* setting/repo belum siap — lewati */ }
    })();
  }
});
