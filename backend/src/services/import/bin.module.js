/**
 * TASK 005C — BIN import module.
 * Columns: rack_code, bin_code, description
 *
 * 005G part 2: ported to async DB adapter.
 */
import { ConflictError, ValidationError } from '../../utils/errors.js';

export async function validateBinRow(data, { rowNumber, getDb }) {
  const errors = [];
  const rackCode = (data.rack_code || '').trim();
  const binCode = (data.bin_code || '').trim();
  const desc = (data.description || '').trim();

  if (!rackCode) errors.push({ field: 'rack_code', code: 'REQUIRED', message: 'rack_code wajib diisi', value: rackCode });
  if (!binCode) errors.push({ field: 'bin_code', code: 'REQUIRED', message: 'bin_code wajib diisi', value: binCode });

  if (rackCode) {
    const rack = await getDb().get('SELECT id FROM racks WHERE code = ?', [rackCode]);
    if (!rack) errors.push({ field: 'rack_code', code: 'FK_INVALID', message: `Rack tidak ditemukan: ${rackCode}`, value: rackCode });
  }
  if (binCode) {
    const dup = await getDb().get('SELECT id FROM bins WHERE bin_code = ? AND deleted_at IS NULL', [binCode]);
    if (dup) errors.push({ field: 'bin_code', code: 'DUPLICATE', message: `BIN sudah ada: ${binCode}`, value: binCode });
  }
  return { ok: errors.length === 0, errors };
}

export async function applyBinRow(data, { getDb, nowIso }) {
  const rackCode = (data.rack_code || '').trim();
  const rack = await getDb().get('SELECT id FROM racks WHERE code = ?', [rackCode]);
  if (!rack) throw new ValidationError(`Rack tidak ditemukan: ${rackCode}`, { code: 'FK_INVALID' });
  return getDb()
    .insert('INSERT INTO bins (rack_id, bin_code, description) VALUES (?,?,?)',
      [rack.id, (data.bin_code || '').trim(), (data.description || '').trim()]);
}
