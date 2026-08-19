/**
 * User + RBAC data access.
 * The only place user/role/permission SQL exists.
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb } from '../config/database.js';

export async function findByEmail(email) {
  return getDb()
    .get(
      `SELECT u.*, r.name AS role_name, r.label AS role_label
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.email = ?`,
      [email]
    );
}

export async function findById(id) {
  return getDb()
    .get(
      `SELECT u.id, u.email, u.username, u.full_name, u.role_id, u.department_id,
              u.warehouse_id, u.is_active, u.created_at,
              r.name AS role_name, r.label AS role_label
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.id = ?`,
      [id]
    );
}

/** Includes password_hash — for auth flows only. */
export async function findByIdWithSecret(id) {
  return getDb().get('SELECT * FROM users WHERE id = ?', [id]);
}

export async function listPermissionCodes(roleId, userId = null) {
  const db = getDb();
  const base = await db.all(
    `SELECT p.code
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?`,
    [roleId]
  );
  const codes = new Set(base.map((r) => r.code));
  if (userId != null) {
    // GRANULAR PERMISSION MATRIX: per-user override di atas role.
    const overrides = await db.all(
      `SELECT p.code, up.granted
         FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
        WHERE up.user_id = ?`,
      [userId]
    );
    for (const o of overrides) {
      if (o.granted === 1 || o.granted === true) codes.add(o.code);
      else codes.delete(o.code);
    }
  }
  return [...codes];
}

/** Full permission catalog + per-user override map (for the matrix UI). */
export async function listPermissionsWithOverrides(userId) {
  const db = getDb();
  const all = await db.all('SELECT id, code FROM permissions ORDER BY code');
  const overrides = await db.all(
    'SELECT permission_id, granted FROM user_permissions WHERE user_id = ?',
    [userId]
  );
  const ovMap = new Map(overrides.map((o) => [o.permission_id, o.granted === 1 || o.granted === true]));
  return { all, overrides: ovMap };
}

/** Replace a user's override set atomically (delete + insert). */
export async function replaceUserPermissions(userId, grants, updatedBy) {
  const db = getDb();
  await db.run('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
  for (const [permissionId, granted] of grants) {
    await db.run(
      'INSERT INTO user_permissions (user_id, permission_id, granted, updated_by, updated_at) VALUES (?,?,?,?,?)',
      [userId, permissionId, granted ? 1 : 0, updatedBy, new Date().toISOString().replace('T', ' ').slice(0, 19)]
    );
  }
}

export async function listUsers({ limit = 50, offset = 0 } = {}) {
  return getDb()
    .all(
      `SELECT u.id, u.email, u.full_name, u.is_active, r.name AS role_name
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        ORDER BY u.id
        LIMIT ? OFFSET ?`,
      [limit, offset]
    );
}

export async function countUsers() {
  return (await getDb().get('SELECT COUNT(*) AS c FROM users')).c;
}

/**
 * Hapus user (Panji) — HANYA jika user tidak punya riwayat data.
 * Cek referensi FK: tickets, productivity, audit, chat, laporan, uploads.
 * Return { refs: string[] } jika ada referensi (tidak boleh hard delete).
 */
export async function deleteUser(userId) {
  const db = getDb();
  const refs = [];
  const check = async (table, label) => {
    const r = await db.get(`SELECT COUNT(*) AS c FROM ${table} WHERE user_id = ?`, [userId]).catch(() => null);
    if (r && Number(r.c) > 0) refs.push(label);
  };
  const checkTicket = async (col, label) => {
    const r = await db.get(`SELECT COUNT(*) AS c FROM tickets WHERE ${col} = ?`, [userId]).catch(() => null);
    if (r && Number(r.c) > 0) refs.push(label);
  };
  await checkTicket('reporter_id', 'tiket yang dibuat');
  await checkTicket('pic_id', 'tiket yang dikerjakan');
  await check('productivity_transactions', 'riwayat produktivitas');
  await check('audit_logs', 'riwayat audit');
  await check('chat_messages', 'pesan chat');
  await check('chat_general_messages', 'pesan forum');
  await check('daily_reports', 'laporan harian');
  await check('ticket_images', 'lampiran tiket');
  if (refs.length) return { ok: false, refs };
  // bersih: hapus override permission + user
  await db.run('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
  await db.run('DELETE FROM users WHERE id = ?', [userId]);
  return { ok: true };
}

export async function listUserOptions() {
  return getDb().all(
    `SELECT u.id, u.email, u.full_name, u.employee_id, r.name AS role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.is_active = 1
      ORDER BY u.full_name COLLATE NOCASE, u.id`,
  );
}

export default {
  findByEmail,
  findById,
  findByIdWithSecret,
  listPermissionCodes,
  listPermissionsWithOverrides,
  replaceUserPermissions,
  listUsers,
  countUsers,
  deleteUser,
  listUserOptions,
};
