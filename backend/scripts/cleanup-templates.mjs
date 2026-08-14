/**
 * One-shot cleanup: remove dev/test template junk from the DB.
 * Official templates: PICKBIN, CYCLE_COUNT, MARKOUT, RECEIVING_TEST.
 * - Templates with import batches -> soft deactivate (is_active=0)
 * - Templates without references   -> delete
 * Driver-agnostic (works on sqlite + pg via DB_DRIVER).
 */
import { getDb } from '../src/db/adapter.js';
const db = getDb();

const OFFICIAL = ['PICKBIN', 'CYCLE_COUNT', 'MARKOUT', 'RECEIVING_TEST'];

const all = await db.all('SELECT id, code, name FROM productivity_templates ORDER BY id');
const junk = all.filter((t) => !OFFICIAL.includes(t.code));
console.log(`Templates total: ${all.length} | resmi: ${all.length - junk.length} | sampah: ${junk.length}`);

let deleted = 0, deactivated = 0;
for (const t of junk) {
  const refs = await db.get('SELECT COUNT(*) AS c FROM productivity_transactions WHERE template_id=?', [t.id]);
  if (Number(refs.c) > 0) {
    await db.run('UPDATE productivity_templates SET is_active=0 WHERE id=?', [t.id]);
    deactivated++;
    console.log(`  [deactivate] ${t.code} (${refs.c} transaction)`);
  } else {
    // remove dependent config rows first, then the template
    await db.run('DELETE FROM productivity_template_mappings WHERE template_id=?', [t.id]);
    await db.run('DELETE FROM productivity_template_validations WHERE template_id=?', [t.id]);
    await db.run('DELETE FROM productivity_templates WHERE id=?', [t.id]);
    deleted++;
    console.log(`  [delete] ${t.code}`);
  }
}
const remaining = await db.all('SELECT code FROM productivity_templates WHERE is_active=1 ORDER BY code');
console.log(`\nSelesai. Delete: ${deleted} | Deactivate: ${deactivated}`);
console.log('Template aktif:', remaining.map((r) => r.code).join(', '));
