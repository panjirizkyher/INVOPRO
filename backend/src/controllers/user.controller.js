import { ok, created, asyncHandler } from '../utils/response.js';
import { ValidationError, NotFoundError } from '../utils/errors.js';
import { getDb } from '../db/adapter.js';
import userRepo from '../repositories/user.repository.js';
import { invalidatePermissionCache } from '../middleware/rbac.middleware.js';
import bcrypt from 'bcryptjs';
import auditRepo from '../repositories/audit.repository.js';

const db = getDb();

export const listRoles = asyncHandler(async (req, res) => {
  const rows = await db.all('SELECT id, name, label FROM roles ORDER BY id');
  ok(res, rows);
});

export const listOptions = asyncHandler(async (req, res) => {
  const rows = await userRepo.listUserOptions();
  ok(res, rows);
});

export const list = asyncHandler(async (req, res) => {
  const rows = await db.all(
    `SELECT u.id, u.email, u.username, u.full_name, u.employee_id, u.role_id, r.name AS role_name,
            u.warehouse_id, u.department_id, u.is_active
     FROM users u LEFT JOIN roles r ON r.id = u.role_id ORDER BY u.id`,
  );
  ok(res, rows);
});

export const getOne = asyncHandler(async (req, res) => {
  const u = await db.get('SELECT id, email, username, full_name, employee_id, role_id, is_active FROM users WHERE id=?', [req.params.id]);
  if (!u) throw new ValidationError('User tidak ditemukan');
  ok(res, u);
});

export const create = asyncHandler(async (req, res) => {
  const { email, username, full_name, password, role_id, employee_id, warehouse_id, department_id } = req.body;
  if (!email || !password || !full_name || !role_id) throw new ValidationError('email, password, full_name, role_id wajib');
  const exists = await db.get('SELECT id FROM users WHERE email=? OR username=?', [email, username || null]);
  if (exists) throw new ValidationError('Email/username sudah ada');
  const hash = await bcrypt.hash(password, 10);
  const id = await db.insert(
    `INSERT INTO users (email, username, password_hash, full_name, role_id, employee_id, warehouse_id, department_id, is_active)
     VALUES (?,?,?,?,?,?,?,?,1)`,
    [email, username || null, hash, full_name, role_id, employee_id || null, warehouse_id || null, department_id || null],
  );
  ok(res, await db.get('SELECT id, email, full_name, role_id FROM users WHERE id=?', [id]));
});

export const update = asyncHandler(async (req, res) => {
  const { full_name, employee_id, warehouse_id, department_id, is_active } = req.body;
  const cur = await db.get('SELECT id FROM users WHERE id=?', [req.params.id]);
  if (!cur) throw new ValidationError('User tidak ditemukan');
  await db.run(
    `UPDATE users SET full_name=COALESCE(?,full_name), employee_id=COALESCE(?,employee_id),
       warehouse_id=COALESCE(?,warehouse_id), department_id=COALESCE(?,department_id),
       is_active=COALESCE(?,is_active) WHERE id=?`,
    [full_name || null, employee_id || null, warehouse_id || null, department_id || null, is_active, req.params.id],
  );
  ok(res, await db.get('SELECT id, email, full_name, role_id, is_active FROM users WHERE id=?', [req.params.id]));
});

export const setRole = asyncHandler(async (req, res) => {
  const { role_id } = req.body;
  if (!role_id) throw new ValidationError('role_id wajib');
  await db.run('UPDATE users SET role_id=? WHERE id=?', [role_id, req.params.id]);
  invalidatePermissionCache();
  ok(res, await db.get('SELECT id, role_id FROM users WHERE id=?', [req.params.id]));
});

// GET /users/:id/permissions — full catalog + role base + user overrides + merged set
export const getPermissions = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  const u = await db.get('SELECT id, full_name, email, employee_id, role_id FROM users WHERE id=?', [userId]);
  if (!u) throw new ValidationError('User tidak ditemukan');
  const { all, overrides } = await userRepo.listPermissionsWithOverrides(userId);
  const rolePerms = await userRepo.listPermissionCodes(u.role_id);
  const merged = await userRepo.listPermissionCodes(u.role_id, userId);
  const role = await db.get('SELECT name FROM roles WHERE id=?', [u.role_id]);
  return ok(res, {
    user: { ...u, role_name: role?.name },
    all: all.map((p) => ({ id: p.id, code: p.code })),
    role_permissions: rolePerms,
    overrides: Object.fromEntries(overrides),
    permissions: merged,
  });
});

// PUT /users/:id/permissions — body { overrides: { [permissionId]: boolean } }
export const setPermissions = asyncHandler(async (req, res) => {
  const userId = Number(req.params.id);
  const u = await db.get('SELECT id FROM users WHERE id=?', [userId]);
  if (!u) throw new ValidationError('User tidak ditemukan');
  const overrides = req.body?.overrides;
  if (!overrides || typeof overrides !== 'object') throw new ValidationError('body.overrides wajib (map permissionId -> boolean)');
  const grants = Object.entries(overrides).map(([pid, granted]) => [Number(pid), Boolean(granted)]);
  await userRepo.replaceUserPermissions(userId, grants, req.user.id);
  invalidatePermissionCache();
  const merged = await userRepo.listPermissionCodes(
    (await db.get('SELECT role_id FROM users WHERE id=?', [userId])).role_id,
    userId,
  );
  return ok(res, { permissions: merged, count: merged.length });
});

export const remove = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    throw new ValidationError('Tidak dapat menghapus akun sendiri.');
  }
  const target = await userRepo.findById(id);
  if (!target) throw new NotFoundError('User tidak ditemukan.');
  const r = await userRepo.deleteUser(id);
  if (!r.ok) {
    // user punya riwayat — sarankan nonaktifkan (Panji: data historis aman)
    throw new ValidationError(
      `User memiliki riwayat data (${r.refs.join(', ')}). Tidak dapat dihapus — gunakan Nonaktifkan.`,
    );
  }
  await auditRepo.insertAudit({
    userId: req.user.id,
    action: 'DELETE_USER',
    entity: 'users',
    entityId: id,
    changes: { email: target.email },
    ip: req.ip,
  });
  invalidatePermissionCache();
  return ok(res, { ok: true });
});

export default { list, getOne, create, update, setRole, getPermissions, setPermissions, remove, listRoles, listOptions };
