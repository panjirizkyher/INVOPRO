/**
 * Ticket data access. All ticket SQL lives here.
 *
 * Two correctness fixes vs the previous inline SQL:
 *  - claim() is a single guarded UPDATE (no check-then-act race)
 *  - duration is written as a literal computed in the service layer,
 *    never inside the same UPDATE that sets finish_time
 *
 * 005G part 2: ported from sync db.prepare() to async DB adapter.
 */
import { getDb, nowIso } from '../config/database.js';

const BASE_SELECT = `
  SELECT t.*,
         mt.name  AS task_type_name,
         mp.name  AS priority_name,
         s.name   AS status_name,
         u.full_name AS pic_name,
         rep.full_name AS reporter_user_name,
         w.name   AS warehouse_name
    FROM tickets t
    LEFT JOIN master_task_types mt ON mt.id = t.task_type_id
    LEFT JOIN master_priorities mp ON mp.id = t.priority_id
    LEFT JOIN master_status     s  ON s.id  = t.status_id
    LEFT JOIN users u   ON u.id   = t.pic_id
    LEFT JOIN users rep ON rep.id = t.reporter_id
    LEFT JOIN warehouses w ON w.id = t.warehouse_id
`;

export async function findById(id) {
  return getDb().get(`${BASE_SELECT} WHERE t.id = ?`, [id]);
}

/** Raw row without joins — for state checks. */
export async function findRawById(id) {
  return getDb().get('SELECT * FROM tickets WHERE id = ?', [id]);
}

export async function list({ scopeUserId = null, statusId = null, limit = 50, offset = 0, includeDone = false } = {}) {
  const where = [];
  const params = [];
  if (scopeUserId !== null) {
    // warehouse_user (view_own saja): lihat tiket miliknya + semua yang SELESAI
    // (Panji) — status DONE = 4
    where.push(includeDone
      ? '(t.reporter_id = ? OR t.pic_id = ? OR t.status_id = 4)'
      : '(t.reporter_id = ? OR t.pic_id = ?)');
    params.push(scopeUserId, scopeUserId);
  }
  if (statusId !== null) {
    where.push('t.status_id = ?');
    params.push(statusId);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await getDb()
    .all(`${BASE_SELECT} ${clause} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]);
  const total = (await getDb()
    .get(`SELECT COUNT(*) AS c FROM tickets t ${clause}`, params)).c;
  return { rows, total };
}

export async function countToday(datePrefix) {
  return (await getDb()
    .get("SELECT COUNT(*) AS c FROM tickets WHERE substr(created_at,1,10) = ?", [datePrefix])).c;
}

export async function insert(data) {
  const db = getDb();
  const ts = nowIso();
  const id = await db.insert(
    `INSERT INTO tickets
      (ticket_no, description, reporter_id, reporter_name, warehouse_id, area_id,
       task_type_id, priority_id, status_id, sla_minutes, quantity, unit,
       source_template_id, source_row,
       created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      data.ticket_no,
      data.description,
      data.reporter_id,
      data.reporter_name ?? null,
      data.warehouse_id,
      data.area_id ?? null,
      data.task_type_id,
      data.priority_id,
      data.status_id,
      data.sla_minutes ?? null,
      data.quantity ?? null,
      data.unit ?? null,
      data.source_template_id ?? null,
      data.source_row ?? null,
      ts,
      ts,
    ]
  );
  return findById(Number(id));
}

/**
 * Atomic claim (PRD §21).
 * Guard lives in the WHERE clause; returns true only if this call won the race.
 */
export async function claimAtomic(ticketId, userId, processStatusId) {
  const ts = nowIso();
  const info = await getDb()
    .run(
      `UPDATE tickets
          SET pic_id = ?, status_id = ?, start_time = ?, updated_at = ?
        WHERE id = ? AND pic_id IS NULL`,
      [userId, processStatusId, ts, ts, ticketId]
    );
  return info.changes === 1;
}

/** Assign by a leader — same guard, different actor. */
export async function assignAtomic(ticketId, assigneeId, processStatusId) {
  const ts = nowIso();
  const info = await getDb()
    .run(
      `UPDATE tickets
          SET pic_id = ?, status_id = ?, start_time = ?, updated_at = ?
        WHERE id = ? AND pic_id IS NULL`,
      [assigneeId, processStatusId, ts, ts, ticketId]
    );
  return info.changes === 1;
}

/**
 * Complete. Duration is passed in already computed — never derived
 * inside this statement (reading finish_time here yields the OLD value).
 * isOverdue: null jika tidak ada SLA limit, true/false jika ada.
 */
export async function complete(ticketId, doneStatusId, finishTime, durationSeconds, isOverdue = null) {
  const info = await getDb()
    .run(
      `UPDATE tickets
          SET status_id = ?, finish_time = ?, processing_seconds = ?, is_overdue = ?, updated_at = ?
        WHERE id = ? AND status_id != ?`,
      [doneStatusId, finishTime, durationSeconds, isOverdue, nowIso(), ticketId, doneStatusId]
    );
  return info.changes === 1;
}

export async function updateFields(ticketId, fields) {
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
  const info = await getDb()
    .run(`UPDATE tickets SET ${sets.join(', ')} WHERE id = ?`, params);
  return info.changes === 1;
}

// ---------- status lookup ----------

export async function findStatusByName(name) {
  return getDb().get('SELECT * FROM master_status WHERE name = ?', [name]);
}

export async function findStatusById(id) {
  return getDb().get('SELECT * FROM master_status WHERE id = ?', [id]);
}

export async function listStatuses() {
  return getDb().all('SELECT * FROM master_status ORDER BY id');
}

// ---------- history / comments ----------

export async function insertHistory({ ticketId, userId, action, fromVal = null, toVal = null }) {
  await getDb()
    .run(
      `INSERT INTO ticket_history (ticket_id, user_id, action, from_val, to_val, created_at)
       VALUES (?,?,?,?,?,?)`,
      [ticketId, userId, action, fromVal, toVal, nowIso()]
    );
}

export async function listHistory(ticketId) {
  return getDb()
    .all(
      `SELECT h.*, u.full_name AS user_name
         FROM ticket_history h
         LEFT JOIN users u ON u.id = h.user_id
        WHERE h.ticket_id = ?
        ORDER BY h.created_at ASC, h.id ASC`,
      [ticketId]
    );
}

export async function insertComment(ticketId, userId, message) {
  const id = await getDb()
    .insert(
      'INSERT INTO ticket_comments (ticket_id, user_id, text, created_at) VALUES (?,?,?,?)',
      [ticketId, userId, message, nowIso()]
    );
  return Number(id);
}

export async function listComments(ticketId) {
  return getDb()
    .all(
      `SELECT c.*, c.text AS message, u.full_name AS user_name
         FROM ticket_comments c
         LEFT JOIN users u ON u.id = c.user_id
        WHERE c.ticket_id = ?
        ORDER BY c.created_at ASC`,
      [ticketId]
    );
}

export async function listImages(ticketId) {
  return getDb()
    .all('SELECT * FROM ticket_images WHERE ticket_id = ? ORDER BY id', [ticketId]);
}

export default {
  findById, findRawById, list, countToday, insert,
  claimAtomic, assignAtomic, complete, updateFields,
  findStatusByName, findStatusById, listStatuses,
  insertHistory, listHistory, insertComment, listComments, listImages,
};
