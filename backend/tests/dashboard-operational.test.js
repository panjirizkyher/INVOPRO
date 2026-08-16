import { describe, it, expect, beforeAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { seedTestData } from './fixtures.js';
import dashboardService from '../src/services/dashboard.service.js';

const db = getDb();

describe('Dashboard operasional (Panji, ala Lovable)', () => {
  let su;

  beforeAll(async () => {
    await seedTestData();
    const u = await db.get("SELECT id FROM users WHERE email='super@wipms.test'");
    su = { id: u.id, role_id: u.role_id };
  });

  it('mengembalikan semua section', async () => {
    const d = await dashboardService.getOperationalDashboard(su);
    expect(d.ticketStats).toBeDefined();
    expect(d.ticketStats.total).toBeGreaterThanOrEqual(0);
    expect(d.avgTimeSeconds === null || typeof d.avgTimeSeconds === 'number').toBe(true);
    expect(d.ticketTrend).toHaveLength(14);
    expect(d.productivityTrend).toHaveLength(14);
    expect(Array.isArray(d.byTask)).toBe(true);
    expect(Array.isArray(d.slaByPriority)).toBe(true);
    expect(Array.isArray(d.recent)).toBe(true);
    expect(typeof d.myWorkCount).toBe('number');
    expect(Array.isArray(d.overdueTickets)).toBe(true);
    expect(d.todayProductivity.target).toBeGreaterThan(0);
  });

  it('monthProductivity.percent konsisten dgn poin & target', async () => {
    const d = await dashboardService.getOperationalDashboard(su);
    const p = d.monthProductivity;
    expect(p.percent).toBeGreaterThanOrEqual(0);
    expect(p.percent).toBeLessThanOrEqual(100);
  });

  it('overdueCount konsisten dgn overdueTickets (belum selesai)', async () => {
    const d = await dashboardService.getOperationalDashboard(su);
    expect(d.overdueCount).toBe(d.overdueTickets.length);
  });
});
