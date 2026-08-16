import authService from '../services/auth.service.js';
import { ok, asyncHandler } from '../utils/response.js';
import { ValidationError, AuthorizationError } from '../utils/errors.js';
import { getDb } from '../db/adapter.js';
import bcrypt from 'bcryptjs';
import { insertAudit } from '../repositories/audit.repository.js';

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
  });
  return ok(res, result);
});

export const logout = asyncHandler(async (req, res) =>
  ok(res, await authService.logout(req.user, req.ip))
);

export const me = asyncHandler(async (req, res) => ok(res, await authService.me(req.user)));

/**
 * Ganti password sendiri (Panji): user dibuat dgn password default, lalu
 * bisa mengganti sendiri — wajib verifikasi password lama.
 */
export const changePassword = asyncHandler(async (req, res) => {
  const { old_password, new_password } = req.body;
  if (!old_password || !new_password) {
    throw new ValidationError('Password lama dan baru wajib diisi.');
  }
  if (String(new_password).length < 6) {
    throw new ValidationError('Password baru minimal 6 karakter.');
  }
  const db = getDb();
  const row = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!row) throw new AuthorizationError('User tidak ditemukan.');
  if (!bcrypt.compareSync(String(old_password), row.password_hash || '')) {
    throw new ValidationError('Password lama salah.');
  }
  const hash = bcrypt.hashSync(String(new_password), 10);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
    hash,
    req.user.id,
  ]);
  await insertAudit({
    userId: req.user.id,
    action: 'CHANGE_PASSWORD',
    entity: 'users',
    entityId: req.user.id,
    changes: { changed: true },
    ip: req.ip,
  });
  return ok(res, { success: true });
});

export default { login, logout, me, changePassword };
