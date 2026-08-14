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

export async function listPermissionCodes(roleId) {
  const rows = await getDb()
    .all(
      `SELECT p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?`,
      [roleId]
    );
  return rows.map((r) => r.code);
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
  listUsers,
  countUsers,
  listUserOptions,
};
