/**
 * Waktu display helper — INVOPRO selalu menyimpan timestamp dalam UTC
 * (nowIso() = toISOString), sedangkan pengguna di Indonesia (WIB, UTC+7).
 * String DB: "YYYY-MM-DD HH:mm:ss" (tanpa Z). Parse eksplisit sebagai UTC,
 * tambah 7 jam, format ulang — tidak bergantung timezone browser.
 */

/** "2026-08-14 18:50:24" (UTC) -> "2026-08-15 01:50:24" (WIB) */
export function formatWIB(utcStr?: string | null): string {
  if (!utcStr) return '—';
  const s = String(utcStr).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return s; // bukan format UTC yang dikenal — tampilkan apa adanya
  const [, y, mo, d, h, mi, sec] = m;
  // konstruksi Date UTC eksplisit
  const dt = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec));
  if (Number.isNaN(dt.getTime())) return s;
  dt.setUTCHours(dt.getUTCHours() + 7); // WIB = UTC+7
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())} ${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())}:${p(dt.getUTCSeconds())}`;
}

/** Versi pendek "2026-08-15" (WIB date key) */
export function formatWIBDate(utcStr?: string | null): string {
  return formatWIB(utcStr).slice(0, 10);
}
