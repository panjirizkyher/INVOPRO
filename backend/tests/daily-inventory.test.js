import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import ExcelJS from 'exceljs';
import { getDb } from '../src/config/database.js';
import { seedTestData } from './fixtures.js';
import dailyInventoryService from '../src/services/dailyInventory.service.js';

const db = getDb();

/** Bangun file matrix test: 2 metrik x 3 hari + MTD (meniru file asli Panji). */
async function buildMatrixFile() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('August');
  // baris 3-4: header tanggal + MTD
  ws.getRow(3).getCell(2).value = new Date('2026-08-01T00:00:00Z');
  ws.getRow(3).getCell(3).value = new Date('2026-08-02T00:00:00Z');
  ws.getRow(3).getCell(4).value = 'MTD August';
  ws.getRow(4).getCell(2).value = '2026-08-01';
  ws.getRow(4).getCell(3).value = '2026-08-02';
  ws.getRow(4).getCell(4).value = 'MTD August';
  // data
  ws.getRow(6).getCell(1).value = 'SOH Value Test';
  ws.getRow(6).getCell(2).value = 100;
  ws.getRow(6).getCell(3).value = 150;
  ws.getRow(6).getCell(4).value = 150;
  ws.getRow(7).getCell(1).value = 'Accuracy Test';
  ws.getRow(7).getCell(2).value = 0.9;
  ws.getRow(7).getCell(3).value = 0.95;
  ws.getRow(7).getCell(4).value = 0.95;
  // section header tanpa nilai — harus di-skip
  ws.getRow(8).getCell(1).value = 'General Information';
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

describe('Daily Report Inventory (Panji)', () => {
  let su;
  let fileBuf;

  beforeAll(async () => {
    await seedTestData();
    su = await db.get("SELECT id, role_id FROM users WHERE email='super@wipms.test'");
    fileBuf = await buildMatrixFile();
  });

  afterAll(async () => {
    await db.run('DELETE FROM report_daily_inventory').catch(() => {});
    await db.run('DELETE FROM report_daily_inventory_uploads').catch(() => {});
  });

  const suUser = () => ({ id: su.id, role_id: su.role_id });

  it('upload matrix file: 2 metrik x 3 nilai (termasuk MTD), section header di-skip', async () => {
    const r = await dailyInventoryService.uploadDailyInventory(
      { buffer: fileBuf, originalname: 'daily-test.xlsx' },
      suUser(),
    );
    expect(r.ok).toBe(true);
    expect(r.metric_count).toBe(2);
    expect(r.values).toBe(6); // 2 metrik x (2 hari + 1 MTD)
    expect(r.period).toBe('2026-08');
  });

  it('duplikat file (hash sama) di-skip', async () => {
    const r = await dailyInventoryService.uploadDailyInventory(
      { buffer: fileBuf, originalname: 'daily-test-copy.xlsx' },
      suUser(),
    );
    expect(r.skipped).toBe(true);
  });

  it('dashboard: metrik + MTD + nilai harian terakhir', async () => {
    const d = await dailyInventoryService.getDashboard();
    expect(d.upload).toBeTruthy();
    expect(d.upload.period).toBe('2026-08');
    const soh = d.metrics.find((m) => m.metric === 'SOH Value Test');
    expect(soh).toBeTruthy();
    expect(soh.mtd).toBe(150);
    expect(soh.latest_value).toBe(150);
    expect(soh.values['2026-08-01']).toBe(100);
    const acc = d.metrics.find((m) => m.metric === 'Accuracy Test');
    expect(acc.mtd).toBe(0.95);
  });

  it('list uploads menampilkan riwayat', async () => {
    const ups = await dailyInventoryService.listUploads();
    expect(ups.length).toBeGreaterThanOrEqual(1);
    expect(ups[0].metric_count).toBe(2);
  });

  it('file tanpa header tanggal ditolak', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.getRow(1).getCell(1).value = 'x';
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    await expect(
      dailyInventoryService.uploadDailyInventory({ buffer: buf, originalname: 'no-header.xlsx' }, suUser()),
    ).rejects.toThrow();
  });
});
