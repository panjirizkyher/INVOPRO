import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { getDb } from './config/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'wipms_dev_secret_change_me';
const TOKEN_EXPIRE = '12h';

export function signToken(user) {
  return jwt.sign({ uid: user.id, role: user.role_id, email: user.email }, JWT_SECRET, { expiresIn: TOKEN_EXPIRE });
}

export function hashPassword(p) { return bcrypt.hashSync(p, 10); }
export function verifyPassword(p, h) { return bcrypt.compareSync(p, h); }

// Permission cache
const permCache = new Map();
async function getPerms(roleId) {
  if (permCache.has(roleId)) return permCache.get(roleId);
  const rows = await getDb().all(`SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id=?`, [roleId]);
  const set = new Set(rows.map(r => r.code));
  permCache.set(roleId, set);
  return set;
}

export async function authMiddleware(req, res, next) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ ok: false, msg: 'No token' });
  try {
    const dec = jwt.verify(token, JWT_SECRET);
    const u = await getDb().get('SELECT id,email,full_name,role_id FROM users WHERE id=?', [dec.uid]);
    if (!u) return res.status(401).json({ ok: false, msg: 'User not found' });
    req.user = u;
    req.perms = await getPerms(u.role_id);
    next();
  } catch (e) {
    return res.status(401).json({ ok: false, msg: 'Invalid token' });
  }
}

export function requirePerm(...codes) {
  return (req, res, next) => {
    if (!req.perms) return res.status(401).json({ ok: false, msg: 'Unauth' });
    for (const c of codes) {
      if (!req.perms.has(c)) return res.status(403).json({ ok: false, msg: 'Forbidden: need ' + c });
    }
    next();
  };
}

export async function getPermsForRole(roleId) { return Array.from(await getPerms(roleId)); }
