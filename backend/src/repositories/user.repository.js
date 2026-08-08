/**
 * User + RBAC data access.
 * The only place user/role/permission SQL exists.
 */
import { getDb } from '../config/database.js';

export function findByEmail(email) {
  return getDb()
    .prepare(
      `SELECT u.*, r.name AS role_name, r.label AS role_label
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.email = ?`
    )
    .get(email);
}

export function findById(id) {
  return getDb()
    .prepare(
      `SELECT u.id, u.email, u.username, u.full_name, u.role_id, u.department_id,
              u.warehouse_id, u.is_active, u.created_at,
              r.name AS role_name, r.label AS role_label
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        WHERE u.id = ?`
    )
    .get(id);
}

/** Includes password_hash — for auth flows only. */
export function findByIdWithSecret(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function listPermissionCodes(roleId) {
  return getDb()
    .prepare(
      `SELECT p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?`
    )
    .all(roleId)
    .map((r) => r.code);
}

export function listUsers({ limit = 50, offset = 0 } = {}) {
  return getDb()
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.is_active, r.name AS role_name
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
        ORDER BY u.id
        LIMIT ? OFFSET ?`
    )
    .all(limit, offset);
}

export function countUsers() {
  return getDb().prepare('SELECT COUNT(*) AS c FROM users').get().c;
}

export default {
  findByEmail,
  findById,
  findByIdWithSecret,
  listPermissionCodes,
  listUsers,
  countUsers,
};
