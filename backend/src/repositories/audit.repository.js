/**
 * Audit log + notification data access (PRD §28, §31).
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb, nowIso } from '../config/database.js';

export async function insertAudit({ userId, action, entity, entityId, changes = null, ip = null }) {
  await getDb()
    .run(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, changes, ip_address, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      [
        userId,
        action,
        entity,
        entityId,
        changes ? JSON.stringify(changes) : null,
        ip,
        nowIso(),
      ]
    );
}

export async function insertNotification({ userId, type, refId, message }) {
  await getDb()
    .run(
      'INSERT INTO notifications (user_id, type, ref_id, message, created_at) VALUES (?,?,?,?,?)',
      [userId, type, refId, message, nowIso()]
    );
}

export async function listNotifications(userId, limit = 50) {
  return getDb()
    .all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', [userId, limit]);
}

export async function countUnread(userId) {
  return (await getDb()
    .get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', [userId])).c;
}

export async function markRead(notificationId, userId) {
  const info = await getDb()
    .run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [notificationId, userId]);
  return info.changes === 1;
}

export default {
  insertAudit, insertNotification, listNotifications, countUnread, markRead,
};
