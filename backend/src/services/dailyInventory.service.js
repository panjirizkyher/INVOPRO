/**
 * Daily Report Inventory (Panji) — dashboard rangkuman report bulanan.
 * File matrix: baris = metrik (description), kolom = tanggal harian,
 * kolom paling kanan = MTD (summary bulan). Upload -> semua nilai per
 * (metrik x tanggal) + MTD tersimpan -> dashboard terupdate otomatis.
 */
import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import { getDb } from '../db/adapter.js';
import { ValidationError } from '../utils/errors.js';
import { nowIso } from '../config/database.js';

/** Normalize cell to number (handle formula result / string). */
function toNumber(v) {
  if (v === null || v === undefined) return null;
  let val = v;
  if (typeof v === 'object') val = v.result ?? v.text ?? v.value ?? null;
  if (typeof val === 'string') {
    val = val.replace(/[^\d.-]/g, '');
    if (val === '' || val === '-' || val === '.') return null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/** Normalize a date cell to YYYY-MM-DD (Date object / formula / string). */
function toDateString(v) {
  if (v === null || v === undefined) return null;
  let d = v;
  if (typeof v === 'object') d = v.result ?? v.text ?? null;
  if (d instanceof Date && !Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  if (typeof d === 'string') {
    const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    const parsed = new Date(d);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Upload & parse file daily report inventory.
 * Struktur: sheet pertama, header tanggal di baris 3-4 (kolom 2..N-1),
 * kolom terakhir = MTD. Baris data mulai baris 5-6 (C1 = description).
 */
export async function uploadDailyInventory(file, user) {
  if (!file) throw new ValidationError('File wajib diupload.');
  const db = getDb();
  const buffer = Buffer.isBuffer(file.buffer) ? file.buffer : null;
  const fileHash = crypto.createHash('sha256').update(buffer || String(file.path || '')).digest('hex');

  // idempotent: file yang sama (hash) tidak di-proses ulang — update upload terbaru
  const existing = await db.get('SELECT id FROM report_daily_inventory_uploads WHERE file_hash = ?', [fileHash]).catch(() => null);
  if (existing) {
    return { ok: true, skipped: true, upload_id: existing.id, message: 'File sudah pernah diupload (duplikat di-skip).' };
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new ValidationError('File tidak memiliki sheet.');

  // ---- baca header tanggal (baris 3 & 4) + MTD ----
  const dateCols = [];   // { col, date }
  const mtdCol = null;
  const hdr3 = ws.getRow(3);
  const hdr4 = ws.getRow(4);
  for (let c = 2; c <= ws.columnCount; c++) {
    const d3 = toDateString(hdr3.getCell(c).value);
    const d4 = toDateString(hdr4.getCell(c).value);
    const date = d4 || d3;
    if (date) dateCols.push({ col: c, date });
    else {
      // kemungkinan kolom MTD (label bukan tanggal)
      const label = String(hdr3.getCell(c).value?.result ?? hdr3.getCell(c).value?.text ?? hdr3.getCell(c).value ?? '').trim();
      if (/mtd|total|summary|agustus|august/i.test(label)) dateCols.push({ col: c, date: 'MTD' });
    }
  }
  if (!dateCols.length) throw new ValidationError('Header tanggal tidak ditemukan di baris 3-4.');

  // ---- baca metrik ----
  const metrics = [];
  for (let r = 5; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const desc = row.getCell(1).value;
    const descStr = desc && typeof desc === 'object' ? String(desc.text ?? desc.result ?? '').trim() : String(desc ?? '').trim();
    if (!descStr) continue;
    // section header tanpa nilai numerik -> skip
    const dayVals = [];
    for (const { col, date } of dateCols) {
      if (date === 'MTD') continue;
      const n = toNumber(row.getCell(col).value);
      if (n !== null) dayVals.push(n);
    }
    if (dayVals.length === 0) continue; // baris kosong / section header

    const metric = { name: descStr.slice(0, 120), days: [] };
    for (const { col, date } of dateCols) {
      const n = toNumber(row.getCell(col).value);
      if (n !== null && n !== undefined) {
        metric.days.push({ date, value: n });
      }
    }
    metrics.push(metric);
  }
  if (!metrics.length) throw new ValidationError('Tidak ada metrik yang bisa dibaca dari file.');

  // ---- simpan ----
  const period = dateCols.find((d) => d.date !== 'MTD')?.date?.slice(0, 7) || null;
  const uploadId = await db.insert(
    `INSERT INTO report_daily_inventory_uploads (file_name, file_path, file_hash, period, metric_count, uploaded_by, created_at)
     VALUES (?,?,?,?,?,?,?)`,
    [file.originalname || 'report.xlsx', file.path || null, fileHash, period, metrics.length, user?.id ?? null, nowIso()],
  );

  for (const m of metrics) {
    for (const { date, value } of m.days) {
      const isMtd = date === 'MTD' ? 1 : 0;
      const d = isMtd ? null : date;
      await db.insert(
        `INSERT INTO report_daily_inventory (upload_id, metric, metric_date, is_mtd, value) VALUES (?,?,?,?,?)`,
        [uploadId, m.name, d, isMtd, value],
      );
    }
  }

  return { ok: true, upload_id: uploadId, period, metric_count: metrics.length, values: metrics.reduce((s, m) => s + m.days.length, 0) };
}

/** Dashboard: data dari upload TERBARU (metrik + nilai harian + MTD). */
export async function getDashboard() {
  const db = getDb();
  const latest = await db.get('SELECT * FROM report_daily_inventory_uploads ORDER BY id DESC LIMIT 1');
  if (!latest) return { upload: null, metrics: [] };

  const rows = await db.all(
    'SELECT metric, metric_date, is_mtd, value FROM report_daily_inventory WHERE upload_id = ? ORDER BY metric, metric_date',
    [latest.id],
  );
  const map = new Map(); // metric -> { mtd, values: {date: value} }
  for (const r of rows) {
    if (!map.has(r.metric)) map.set(r.metric, { mtd: null, values: {} });
    if (Number(r.is_mtd) === 1) map.get(r.metric).mtd = r.value;
    else if (r.metric_date) map.get(r.metric).values[r.metric_date] = r.value;
  }
  const metrics = [...map.entries()].map(([name, d]) => {
    const dates = Object.keys(d.values).sort();
    const latestDate = dates.length ? dates[dates.length - 1] : null;
    return { metric: name, mtd: d.mtd, latest_date: latestDate, latest_value: latestDate ? d.values[latestDate] : null, values: d.values };
  });
  return { upload: latest, metrics };
}

/** Riwayat upload. */
export async function listUploads() {
  const db = getDb();
  return db.all('SELECT id, file_name, period, metric_count, uploaded_by, created_at FROM report_daily_inventory_uploads ORDER BY id DESC LIMIT 50');
}

export default { uploadDailyInventory, getDashboard, listUploads };
