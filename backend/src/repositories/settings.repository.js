/**
 * Settings repository — key/value store backed by the `settings` table.
 * Whitelisted keys only (never raw user input as key). Values stored as TEXT;
 * typed accessors parse on read. Audit via service layer.
 */
import { getDb } from '../config/database.js';

/** Whitelisted settings keys (kebab-case) with their JS type + default. */
export const SETTING_DEFS = {
  'kpi.daily_target': { type: 'number', default: 10 },
  'kpi.on_time_bonus': { type: 'number', default: 0.2 },
  'kpi.late_penalty': { type: 'number', default: 0.2 },
  'kpi.working_hours': { type: 'number', default: 8 },
  'sla.priority.low': { type: 'number', default: 240 },
  'sla.priority.medium': { type: 'number', default: 120 },
  'sla.priority.high': { type: 'number', default: 60 },
  'sla.priority.critical': { type: 'number', default: 30 },
  // SLA mulai dihitung: 'created' (saat ticket dibuat) | 'claimed' (saat di-claim)
  'sla.start_mode': { type: 'string', default: 'created', enum: ['created', 'claimed'] },
  'chat.retention_months': { type: 'number', default: 6 },
};

export function isKnownKey(key) {
  return Object.hasOwn(SETTING_DEFS, key);
}

export function getDef(key) {
  return SETTING_DEFS[key] || null;
}

export async function getAll() {
  const db = getDb();
  const rows = await db.all('SELECT key, value FROM settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  const out = {};
  for (const [key, def] of Object.entries(SETTING_DEFS)) {
    const raw = map[key];
    if (raw === undefined || raw === null || raw === '') {
      out[key] = def.default;
    } else if (def.type === 'number') {
      out[key] = Number(raw);
    } else {
      out[key] = raw;
    }
  }
  return out;
}

export async function getTyped(key) {
  const def = SETTING_DEFS[key];
  if (!def) return null;
  const db = getDb();
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  const raw = row?.value;
  if (raw === undefined || raw === null || raw === '') return def.default;
  return def.type === 'number' ? Number(raw) : raw;
}

export async function setMany(entries, userId = null) {
  const db = getDb();
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const [key, value] of entries) {
    if (!isKnownKey(key)) continue; // fail-closed: skip unknown keys
    const existing = await db.get('SELECT id FROM settings WHERE key = ?', [key]);
    if (existing) {
      await db.run('UPDATE settings SET value=?, updated_by=?, updated_at=? WHERE key=?', [String(value), userId, ts, key]);
    } else {
      await db.run('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?,?,?,?)', [key, String(value), userId, ts]);
    }
  }
  return getAll();
}

export default { SETTING_DEFS, isKnownKey, getDef, getAll, getTyped, setMany };
