/**
 * Authentication business logic.
 * No SQL here — all data access goes through repositories.
 */
import bcrypt from 'bcryptjs';
import userRepo from '../repositories/user.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import { signToken } from '../middleware/auth.middleware.js';
import { getPermissions } from '../middleware/rbac.middleware.js';
import { AuthenticationError } from '../utils/errors.js';

/**
 * Login. The same generic message is returned for unknown email and wrong
 * password so the endpoint cannot be used to enumerate accounts.
 */
export async function login({ email, password, ip = null }) {
  const GENERIC = 'Email atau password salah.';

  const user = await userRepo.findByEmail(String(email).trim().toLowerCase());
  if (!user) throw new AuthenticationError(GENERIC, 'INVALID_CREDENTIALS');
  if (user.is_active === 0) {
    throw new AuthenticationError('Akun Anda tidak aktif.', 'USER_INACTIVE');
  }

  const valid = bcrypt.compareSync(String(password), user.password_hash || '');
  if (!valid) throw new AuthenticationError(GENERIC, 'INVALID_CREDENTIALS');

  const token = signToken(user);
  const permissions = [...(await getPermissions(user.role_id, user.id))];

  await auditRepo.insertAudit({
    userId: user.id,
    action: 'LOGIN',
    entity: 'users',
    entityId: user.id,
    ip,
  });

  return {
    token,
    user: publicUser(user),
    permissions,
  };
}

export async function logout(user, ip = null) {
  await auditRepo.insertAudit({
    userId: user.id,
    action: 'LOGOUT',
    entity: 'users',
    entityId: user.id,
    ip,
  });
  return { message: 'Berhasil logout.' };
}

export async function me(user) {
  return {
    user: publicUser(user),
    permissions: [...(await getPermissions(user.role_id, user.id))],
  };
}

/** Strips password_hash and any other secret column. */
function publicUser(u) {
  return {
    id: u.id,
    email: u.email,
    username: u.username ?? null,
    full_name: u.full_name,
    role_id: u.role_id,
    role_name: u.role_name ?? null,
    role_label: u.role_label ?? null,
    department_id: u.department_id ?? null,
    warehouse_id: u.warehouse_id ?? null,
    is_active: u.is_active,
  };
}

export default { login, logout, me };
