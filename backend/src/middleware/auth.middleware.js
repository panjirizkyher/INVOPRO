/**
 * Centralized authentication.
 * Identity always comes from a verified JWT — never from the request body.
 */
import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import userRepo from '../repositories/user.repository.js';
import { AuthenticationError } from '../utils/errors.js';

export function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role_id: user.role_id },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export async function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    return next(new AuthenticationError('Token tidak ditemukan. Silakan login.', 'NO_TOKEN'));
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch (err) {
    const expired = err && err.name === 'TokenExpiredError';
    return next(
      new AuthenticationError(
        expired ? 'Sesi Anda telah berakhir. Silakan login kembali.' : 'Token tidak valid.',
        expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
      )
    );
  }

  const user = await userRepo.findById(payload.id);
  if (!user) {
    return next(new AuthenticationError('Akun tidak ditemukan.', 'USER_NOT_FOUND'));
  }
  if (user.is_active === 0) {
    return next(new AuthenticationError('Akun Anda tidak aktif.', 'USER_INACTIVE'));
  }

  req.user = user;
  return next();
}

export default { authenticate, signToken };
