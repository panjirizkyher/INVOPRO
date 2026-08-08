/**
 * Ticket data access. All ticket SQL lives here.
 *
 * Two correctness fixes vs the previous inline SQL:
 *  - claim() is a single guarded UPDATE (no check-then-act race)
 *  - duration is written as a literal computed in the service layer,
 *    never inside the same UPDATE that sets finish_time
 */
import { getDb, nowIso } from '../config/database.js';

const BASE_SELECT = `
  SELECT t.*,
         mt.name  AS task_type_name,
         mp.name  AS priority_name,
         s.name   AS status_name,
         u.full_name AS pic_name,
         rep.full_name AS reporter_name,
         w.name   AS warehouse_name
    FROM tickets t
    LEFT JOIN master_task_types mt ON mt.id = t.task_type_id
    LEFT JOIN master_priorities mp ON mp.id = t.priority_id
    LEFT JOIN master_status     s  ON s.id  = t.status_id
    LEFT JOIN users u   ON u.id   = t.pic_id
    LEFT JOIN users rep ON rep.id = t.reporter_id
    LEFT JOIN warehouses w ON w.id = t.warehouse_id
`;

export function findById(id) {
  return getDb().prepare(`${BASE_SELECT} WHERE t.id = ?`).get(id);
}

/** Raw row without joins — for state checks. */
export function findRawById(id) {
  return getDb().prepare('SELECT * FROM tickets WHERE id = ?').get(id);
}

export function list({ scopeUserId = null, statusId = null, limit = 50, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (scopeUserId !== null) {
    where.push('(t.reporter_id = ? OR t.pic_id = ?)');
    params.push(scopeUserId, scopeUserId);
  }
  if (statusId !== null) {
    where.push('t.status_id = ?');
    params.push(statusId);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = getDb()
    .prepare(`${BASE_SELECT} ${clause} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  const total = getDb()
    .prepare(`SELECT COUNT(*) AS c FROM tickets t ${clause}`)
    .get(...params).c;
  return { rows, total };
}

export function countToday(datePrefix) {
  return getDb()
    .prepare("SELECT COUNT(*) AS c FROM tickets WHERE substr(created_at,1,10) = ?")
    .get(datePrefix).c;
}

export function insert(data) {
  const db = getDb();
  const ts = nowIso();
  const info = db
    .prepare(
      `INSERT INTO tickets
         (ticket_no, description, reporter_id, warehouse_id, area_id,
          task_type_id, priority_id, status_id, sla_minutes, quantity, unit,
          created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      data.ticket_no,
      data.description,
      data.reporter_id,
      data.warehouse_id,
      data.area_id ?? null,
      data.task_type_id,
      data.priority_id,
      data.status_id,
      data.sla_minutes ?? null,
      data.quantity ?? null,
      data.unit ?? null,
      ts,
      ts
    );
  return findById(Number(info.lastInsertRowid));
}

/**
 * Atomic claim (PRD §21).
 * Guard lives in the WHERE clause; returns true only if this call won the race.
 */
export function claimAtomic(ticketId, userId, processStatusId) {
  const ts = nowIso();
  const info = getDb()
    .prepare(
      `UPDATE tickets
          SET pic_id = ?, status_id = ?, start_time = ?, updated_at = ?
        WHERE id = ? AND pic_id IS NULL`
    )
    .run(userId, processStatusId, ts, ts, ticketId);
  return info.changes === 1;
}

/** Assign by a leader — same guard, different actor. */
export function assignAtomic(ticketId, assigneeId, processStatusId) {
  const ts = nowIso();
  const info = getDb()
    .prepare(
      `UPDATE tickets
          SET pic_id = ?, status_id = ?, start_time = ?, updated_at = ?
        WHERE id = ? AND pic_id IS NULL`
    )
    .run(assigneeId, processStatusId, ts, ts, ticketId);
  return info.changes === 1;
}

/**
 * Complete. Duration is passed in already computed — never derived
 * inside this statement (reading finish_time here yields the OLD value).
 */
export function complete(ticketId, doneStatusId, finishTime, durationSeconds) {
  const info = getDb()
    .prepare(
      `UPDATE tickets
          SET status_id = ?, finish_time = ?, processing_seconds = ?, updated_at = ?
        WHERE id = ? AND status_id != ?`
    )
    .run(doneStatusId, finishTime, durationSeconds, nowIso(), ticketId, doneStatusId);
  return info.changes === 1;
}

export function updateFields(ticketId, fields) {
  const allowed = ['description', 'priority_id', 'area_id', 'task_type_id'];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(fields[key]);
    }
  }
  if (!sets.length) return false;
  sets.push('updated_at = ?');
  params.push(nowIso(), ticketId);
  const info = getDb()
    .prepare(`UPDATE tickets SET ${sets.join(', ')} WHERE id = ?`)
    .run(...params);
  return info.changes === 1;
}

// ---------- status lookup ----------

export function findStatusByName(name) {
  return getDb().prepare('SELECT * FROM master_status WHERE name = ?').get(name);
}

export function findStatusById(id) {
  return getDb().prepare('SELECT * FROM master_status WHERE id = ?').get(id);
}

export function listStatuses() {
  return getDb().prepare('SELECT * FROM master_status ORDER BY id').all();
}

// ---------- history / comments ----------

export function insertHistory({ ticketId, userId, action, fromVal = null, toVal = null }) {
  getDb()
    .prepare(
      `INSERT INTO ticket_history (ticket_id, user_id, action, from_val, to_val, created_at)
       VALUES (?,?,?,?,?,?)`
    )
    .run(ticketId, userId, action, fromVal, toVal, nowIso());
}

export function listHistory(ticketId) {
  return getDb()
    .prepare(
      `SELECT h.*, u.full_name AS user_name
         FROM ticket_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.ticket_id = ?
        ORDER BY h.created_at ASC, h.id ASC`
    )
    .all(ticketId);
}

export function insertComment(ticketId, userId, message) {
  const info = getDb()
    .prepare(
      'INSERT INTO ticket_comments (ticket_id, user_id, text, created_at) VALUES (?,?,?,?)'
    )
    .run(ticketId, userId, message, nowIso());
  return Number(info.lastInsertRowid);
}

export function listComments(ticketId) {
  return getDb()
    .prepare(
      `SELECT c.*, c.text AS message, u.full_name AS user_name
         FROM ticket_comments c
         LEFT JOIN users u ON u.id = c.user_id
        WHERE c.ticket_id = ?
        ORDER BY c.created_at ASC`
    )
    .all(ticketId);
}

export function listImages(ticketId) {
  return getDb()
    .prepare('SELECT * FROM ticket_images WHERE ticket_id = ? ORDER BY id')
    .all(ticketId);
}

export default {
  findById, findRawById, list, countToday, insert,
  claimAtomic, assignAtomic, complete, updateFields,
  findStatusByName, findStatusById, listStatuses,
  insertHistory, listHistory, insertComment, listComments, listImages,
};
