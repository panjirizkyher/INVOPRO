/**
 * Chat internal (Panji, ala Chatwoot) — pesan 1:1 antar user.
 * Kontak = semua user aktif yang punya perm chat:access (role atau override).
 * Driver-agnostic (nowIso UTC string untuk created_at/read_at).
 */
import { getDb } from '../config/database.js';
import { getPermissions } from '../middleware/rbac.middleware.js';
import notifyService from './notify.service.js';
import { ValidationError, NotFoundError } from '../utils/errors.js';

function now() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

/** Semua user aktif terdaftar + flag can_chat (punya perm chat:access). */
export async function listChatContacts(me) {
  const db = getDb();
  const all = await db.all(
    `SELECT id, full_name, email, role_id FROM users WHERE is_active = 1 ORDER BY full_name`,
  );
  const out = [];
  for (const u of all) {
    if (u.id === me.id) continue;
    const perms = await getPermissions(u.role_id, u.id);
    out.push({
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      can_chat: perms.has('chat:access') ? 1 : 0,
    });
  }
  return out;
}

/** Daftar percakapan: partner + pesan terakhir + unread count. */
export async function listConversations(me) {
  const db = getDb();
  // pasangan unik yang melibatkan me (driver-agnostic, tanpa correlated subquery)
  const pairs = await db.all(
    `SELECT DISTINCT
       CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS partner_id
       FROM chat_messages
      WHERE sender_id = ? OR recipient_id = ?`,
    [me.id, me.id, me.id],
  );
  const out = [];
  for (const p of pairs) {
    const pid = Number(p.partner_id);
    const last = await db.get(
      `SELECT body, created_at FROM chat_messages
        WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
        ORDER BY created_at DESC, id DESC LIMIT 1`,
      [me.id, pid, pid, me.id],
    );
    const unreadRow = await db.get(
      `SELECT COUNT(*) AS c FROM chat_messages
        WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL`,
      [me.id, pid],
    );
    const partner = await db.get('SELECT id, full_name, email FROM users WHERE id = ?', [pid]).catch(() => null);
    out.push({
      partner_id: pid,
      partner_name: partner?.full_name ?? `User ${pid}`,
      partner_email: partner?.email ?? '',
      last_body: last?.body ?? null,
      last_at: last?.created_at ?? null,
      unread: Number(unreadRow?.c ?? 0),
    });
  }
  out.sort((a, b) => String(b.last_at ?? '').localeCompare(String(a.last_at ?? '')));
  return out;
}

/** Pesan dengan partner tertentu (terbaru dulu? — tampilkan ascending di FE). */
export async function listMessages(me, partnerId, limit = 100) {
  const db = getDb();
  const rows = await db.all(
    `SELECT id, sender_id, recipient_id, body, is_system, read_at, created_at
       FROM chat_messages
      WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
      ORDER BY created_at ASC LIMIT ?`,
    [me.id, partnerId, partnerId, me.id, Number(limit)],
  );
  return rows.map((r) => ({
    id: r.id,
    sender_id: r.sender_id,
    body: r.body,
    is_system: Number(r.is_system || 0),
    read_at: r.read_at,
    created_at: r.created_at,
  }));
}

/** Kirim pesan 1:1. recipient harus punya chat:access & aktif. */
export async function sendMessage(me, recipientId, body) {
  const db = getDb();
  const text = String(body ?? '').trim();
  if (!text) throw new ValidationError('Pesan tidak boleh kosong.');
  if (text.length > 2000) throw new ValidationError('Pesan maksimal 2000 karakter.');
  const rec = await db.get('SELECT id, full_name, role_id FROM users WHERE id = ? AND is_active = 1', [recipientId]);
  if (!rec) throw new NotFoundError('Penerima tidak ditemukan.');
  const perms = await getPermissions(rec.role_id, rec.id);
  if (!perms.has('chat:access')) throw new ValidationError('Penerima tidak punya akses chat.');

  const ts = now();
  // db.insert return id langsung (PG RETURNING id, SQLite lastInsertRowid)
  const id = await db.insert(
    'INSERT INTO chat_messages (sender_id, recipient_id, body, is_system, read_at, created_at) VALUES (?,?,?,0,NULL,?)',
    [me.id, recipientId, text, ts],
  );
  const message = {
    id,
    sender_id: me.id,
    recipient_id: recipientId,
    body: text,
    is_system: 0,
    read_at: null,
    created_at: ts,
  };
  notifyService.broadcastChat(message);
  return message;
}

/** Tandai semua pesan dari partner sbg terbaca. */
export async function markRead(me, partnerId) {
  const db = getDb();
  const ts = now();
  await db.run(
    'UPDATE chat_messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL',
    [ts, me.id, partnerId],
  );
  return { ok: true };
}

// ---------------------------------------------------------------- general

/** Pesan forum bersama (general chat) — dengan nama pengirim. */
export async function listGeneralMessages(limit = 100) {
  const db = getDb();
  const rows = await db.all(
    `SELECT m.id, m.user_id, m.body, m.created_at,
            u.full_name AS sender_name, u.email AS sender_email
       FROM chat_general_messages m
       LEFT JOIN users u ON u.id = m.user_id
      ORDER BY m.created_at ASC LIMIT ?`,
    [Number(limit)],
  );
  return rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    body: r.body,
    created_at: r.created_at,
    sender_name: r.sender_name ?? `User ${r.user_id}`,
    sender_email: r.sender_email ?? '',
  }));
}

/** Kirim pesan ke forum bersama. */
export async function sendGeneralMessage(me, body) {
  const db = getDb();
  const text = String(body ?? '').trim();
  if (!text) throw new ValidationError('Pesan tidak boleh kosong.');
  if (text.length > 2000) throw new ValidationError('Pesan maksimal 2000 karakter.');
  const ts = now();
  // db.insert return id langsung (PG RETURNING id, SQLite lastInsertRowid)
  const id = await db.insert(
    'INSERT INTO chat_general_messages (user_id, body, created_at) VALUES (?,?,?)',
    [me.id, text, ts],
  );
  const message = {
    id,
    user_id: me.id,
    body: text,
    created_at: ts,
    sender_name: me.full_name ?? me.email ?? `User ${me.id}`,
    sender_email: me.email ?? '',
  };
  notifyService.broadcastGeneral(message);
  return message;
}

export default { listChatContacts, listConversations, listMessages, sendMessage, markRead, listGeneralMessages, sendGeneralMessage };
