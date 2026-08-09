/**
 * TASK 005C — ITEM import module.
 * Columns: sku, name, uom, description
 */
export function validateItemRow(data, { rowNumber, getDb }) {
  const errors = [];
  const sku = (data.sku || '').trim();
  const name = (data.name || '').trim();
  const uom = (data.uom || '').trim();

  if (!sku) errors.push({ field: 'sku', code: 'REQUIRED', message: 'sku wajib diisi', value: sku });
  if (!name) errors.push({ field: 'name', code: 'REQUIRED', message: 'name wajib diisi', value: name });

  if (sku) {
    const dup = getDb().prepare('SELECT id FROM items WHERE sku = ?').get(sku);
    if (dup) errors.push({ field: 'sku', code: 'DUPLICATE', message: `SKU sudah ada: ${sku}`, value: sku });
  }
  return { ok: errors.length === 0, errors };
}

export function applyItemRow(data, { getDb, nowIso }) {
  return getDb()
    .prepare('INSERT INTO items (sku, name, uom, description) VALUES (?,?,?,?)')
    .run(
      (data.sku || '').trim(),
      (data.name || '').trim(),
      (data.uom || '').trim(),
      (data.description || '').trim(),
    );
}
