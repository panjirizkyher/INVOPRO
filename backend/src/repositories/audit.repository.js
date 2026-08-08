/**
 * Audit log + notification data access (PRD §28, §31).
 */
import { getDb, nowIso } from '../config/database.js';

export function insertAudit({ userId, action, entity, entityId, changes = null, ip = null }) {
  getDb()
    .prepare(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, changes, ip_address, created_at)
       VALUES (?,?,?,?,?,?,?)`
    )
    .run(
      userId,
      action,
      entity,
      entityId,
      changes ? JSON.stringify(changes) : null,
      ip,
      nowIso()
    );
}

export function insertNotification({ userId, type, refId, message }) {
  getDb()
    .prepare(
      'INSERT INTO notifications (user_id, type, ref_id, message, created_at) VALUES (?,?,?,?,?)'
    )
    .run(userId, type, refId, message, nowIso());
}

export function listNotifications(userId, limit = 50) {
  return getDb()
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit);
}

export function countUnread(userId) {
  return getDb()
    .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(userId).c;
}

export function markRead(notificationId, userId) {
  const info = getDb()
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(notificationId, userId);
  return info.changes === 1;
}

export default {
  insertAudit, insertNotification, listNotifications, countUnread, markRead,
};
