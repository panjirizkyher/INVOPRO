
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
  db.prepare("UPDATE tickets SET pic_id=?, status_id=?, start_time=datetime('now') WHERE id=?").run(req.user.id, claimed, id);
  db.prepare("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)").run(id, req.user.id, 'CLAIM', req.user.full_name);
  res.json({ ok: true });
});

app.post('/api/tickets/:id/complete', authMiddleware, requirePerm('ticket:complete'), (req, res) => {
  const id = req.params.id;
  const done = db.prepare("SELECT id FROM master_status WHERE name='Done'").get().id;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  db.prepare("UPDATE tickets SET status_id=?, finish_time=datetime('now'), processing_seconds=CAST((julianday(finish_time)-julianday(COALESCE(start_time,created_at)))*86400 AS INT) WHERE id=?").run(done, id);
  db.prepare("INSERT INTO ticket_history (ticket_id,user_id,action,to_val) VALUES (?,?,?,?)").run(id, req.user.id, 'COMPLETE', 'Done');
  res.json({ ok: true });
});

app.get('/api/tickets/:id', authMiddleware, (req, res) => {
  const id = req.params.id;
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
  if (!t) return res.status(404).json({ ok: false });
  const comments = db.prepare('SELECT * FROM ticket_comments WHERE ticket_id=? ORDER BY created_at').all(id);
  const history = db.prepare('SELECT * FROM ticket_history WHERE ticket_id=? ORDER BY created_at').all(id);
  const images = db.prepare('SELECT * FROM ticket_images WHERE ticket_id=?').all(id);
  res.json({ ok: true, ticket: t, comments, history, images });
});

// ---------- DASHBOARD ----------
app.get('/api/dashboard', authMiddleware, (req, res) => {
  const today = new Date().toISOString().slice(0,10);
  const stats = db.prepare(`SELECT
    COUNT(*) total,
    SUM(CASE WHEN s.name='Open' THEN 1 ELSE 0 END) open,
    SUM(CASE WHEN s.name='Process' THEN 1 ELSE 0 END) process,
    SUM(CASE WHEN s.name='Done' THEN 1 ELSE 0 END) done,
    SUM(CASE WHEN s.name='Open' AND datetime(t.created_at) < datetime('now','-1 day') THEN 1 ELSE 0 END) overdue
    FROM tickets t LEFT JOIN master_status s ON s.id=t.status_id WHERE date(t.created_at)=?`).get(today);
  const leaderboard = db.prepare(`SELECT u.full_name, COALESCE(SUM(k.points),0) pts, COUNT(DISTINCT t.id) tickets
    FROM users u LEFT JOIN kpi_scores k ON k.user_id=u.id LEFT JOIN tickets t ON t.pic_id=u.id
    GROUP BY u.id ORDER BY pts DESC LIMIT 10`).all();
  res.json({ ok: true, stats, leaderboard, date: today });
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

app.listen(PORT, () => console.log(`WIPMS backend on :${PORT}`));
