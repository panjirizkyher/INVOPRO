/**
 * RBAC enforcement — permission based, never role-name based.
 * Permissions come from the database (role_permissions).
 *
 * Fixes the previous permanent in-memory cache: entries expire, and the
 * cache can be invalidated explicitly when a role's permissions change.
 */
import userRepo from '../repositories/user.repository.js';
import { AuthorizationError, AuthenticationError } from '../utils/errors.js';

const TTL_MS = 60_000;
const cache = new Map(); // `roleId:userId` -> { codes: Set, expires: number }

export async function getPermissions(roleId, userId = null) {
  const key = `${roleId}:${userId ?? ''}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.codes;
  const codes = new Set(await userRepo.listPermissionCodes(roleId, userId));
  cache.set(key, { codes, expires: Date.now() + TTL_MS });
  return codes;
}
/** Call after changing role_permissions so revocation takes effect immediately. */
export function invalidatePermissionCache(roleId = null) {
  if (roleId === null) cache.clear();
  else cache.delete(roleId);
}

export async function hasPermission(user, code) {
  if (!user) return false;
  return (await getPermissions(user.role_id, user.id)).has(code);
}

/**
 * Require ANY of the given permission codes.
 * Fail-closed: unknown or missing permission means denial.
 */
export function requirePerm(...codes) {
  return async (req, _res, next) => {
    if (!req.user) {
      return next(new AuthenticationError('Belum terautentikasi.', 'UNAUTHENTICATED'));
    }
    try {
      const granted = await getPermissions(req.user.role_id, req.user.id);
      const allowed = codes.some((c) => granted.has(c));
      if (!allowed) {
        return next(
          new AuthorizationError('Anda tidak memiliki akses untuk tindakan ini.', {
            required: codes,
          })
        );
      }
      return next();
    } catch (e) {
      return next(e);
    }
  };
}

export default { requirePerm, hasPermission, getPermissions, invalidatePermissionCache };
