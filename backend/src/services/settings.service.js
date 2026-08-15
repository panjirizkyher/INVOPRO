/**
 * Settings service — typed get/set with audit logging.
 */
import settingsRepo from '../repositories/settings.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import { ValidationError } from '../utils/errors.js';

export async function getAllSettings() {
  return settingsRepo.getAll();
}

export async function updateSettings(payload, user) {
  if (!payload || typeof payload !== 'object') throw new ValidationError('Body harus berupa object settings.');
  const entries = [];
  for (const [key, value] of Object.entries(payload)) {
    if (!settingsRepo.isKnownKey(key)) continue; // fail-closed
    if (value === undefined || value === null || value === '') continue;
    const def = settingsRepo.getDef(key);
    if (def?.enum) {
      // string enum (mis. sla.start_mode: created | claimed)
      if (!def.enum.includes(String(value))) {
        throw new ValidationError(`Nilai ${key} harus salah satu dari: ${def.enum.join(', ')}.`);
      }
      entries.push([key, String(value)]);
    } else {
      const num = Number(value);
      if (Number.isNaN(num)) throw new ValidationError(`Nilai ${key} harus angka.`);
      entries.push([key, num]);
    }
  }
  if (!entries.length) return settingsRepo.getAll();
  const result = await settingsRepo.setMany(entries, user?.id ?? null);
  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'SETTINGS_UPDATED',
    entity: 'settings',
    entityId: null,
    changes: Object.fromEntries(entries),
    ip: user?.ip,
  });
  return result;
}

export default { getAllSettings, updateSettings };
