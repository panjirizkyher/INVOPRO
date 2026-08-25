/**
 * Dashboard operasional — ringkasan lengkap ala Lovable (Panji):
 * ticket stats, rata-rata waktu, top/bottom performer, produktivitas
 * hari ini & bulan ini, skor KPI, tren 14 hari, poin per jenis task,
 * kepatuhan SLA per prioritas, aktivitas terbaru, pekerjaan saya,
 * ticket overdue SLA.
 * Semua query driver-agnostic (nowIso string UTC, substr untuk tanggal).
 */
import { getDb } from '../config/database.js';

const DAY_MS = 86400000;
/** WIB date (YYYY-MM-DD) dari UTC nowIso — dipakai untuk filter periode WIB. */
function wibDateStr(d = new Date()) {
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
/** UTC string "YYYY-MM-DD HH:MM:SS" untuk perbandingan timestamp (kolom UTC). */
function utcStr(d = new Date()) {
  return d.toISOString().replace('T', ' ').slice(0, 19);
}
function daysAgoUtc(n) {
  return utcStr(new Date(Date.now() - n * DAY_MS));
}

export async function getOperationalDashboard(user) {
  const db = getDb();
  const today = wibDateStr();

  // ---------- 1. Ticket stats (hari ini, WIB) ----------
  const ticketStats = await db.get(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN s.name IN ('Open','OPEN') THEN 1 ELSE 0 END) AS open,
       SUM(CASE WHEN s.name IN ('Proses','Process','DIAMBIL','CLAIMED') THEN 1 ELSE 0 END) AS process,
       SUM(CASE WHEN s.name IN ('Selesai','Done','DONE') THEN 1 ELSE 0 END) AS done
     FROM tickets t JOIN master_status s ON s.id = t.status_id
     WHERE substr(t.created_at,1,10) = ?`,
    [today],
  );
  const totalToday = Number(ticketStats?.total ?? 0);

  // ---------- 2. Rata-rata waktu (30 hari) + overdue count ----------
  const avgRow = await db.get(
    `SELECT AVG(processing_seconds) AS avg_secs FROM tickets
      WHERE processing_seconds IS NOT NULL AND created_at >= ?`,
    [daysAgoUtc(30)],
  );
  const avgSeconds = avgRow?.avg_secs ? Math.round(Number(avgRow.avg_secs)) : null;
  const overdueCount = await db.get(
    `SELECT COUNT(*) AS c FROM tickets WHERE is_overdue = 1 AND status_id != 4`,
  );

  // ---------- 3. Top / Bottom performer (bulan ini, WIB) ----------
  const monthKey = today.slice(0, 7);
  const performers = await db.all(
    `SELECT pt.user_id, u.full_name AS user_name, u.email AS user_email,
            SUM(pt.points_earned) AS pts
       FROM productivity_transactions pt
       LEFT JOIN users u ON u.id = pt.user_id
      WHERE pt.is_void = 0 AND u.is_active = 1 AND substr(pt.period_date,1,7) = ?
      GROUP BY pt.user_id, u.full_name, u.email
      ORDER BY pts DESC`,
    [monthKey],
  );
  const topPerformer = performers[0] ? { ...performers[0], pts: Number(performers[0].pts) } : null;
  const bottomPerformer = performers.length > 1
    ? { ...performers[performers.length - 1], pts: Number(performers[performers.length - 1].pts) }
    : null;

  // ---------- 4. Produktivitas hari ini (poin vs daily target) ----------
  const todayPts = await db.get(
    `SELECT COALESCE(SUM(pt.points_earned),0) AS pts, COUNT(*) AS cnt
       FROM productivity_transactions pt
      WHERE pt.is_void = 0 AND substr(pt.period_date,1,10) = ?`,
    [today],
  );
  // daily target dari settings (kpi.daily_target default 10)
  const settings = await db.all('SELECT key, value FROM settings');
  const sMap = Object.fromEntries(settings.map((r) => [r.key, r.value]));
  const dailyTarget = Number(sMap['kpi.daily_target'] || 10);

  // ---------- 5. Produktivitas bulan ini (done + poin + %) ----------
  const monthPts = await db.get(
    `SELECT COALESCE(SUM(pt.points_earned),0) AS pts,
            SUM(CASE WHEN pt.source_type = 'ticket' AND pt.ticket_id IS NOT NULL THEN 1 ELSE 0 END) AS done
       FROM productivity_transactions pt
      WHERE pt.is_void = 0 AND substr(pt.period_date,1,7) = ?`,
    [monthKey],
  );

  // ---------- 6. Skor KPI: pencapaian target + ketepatan SLA (bulan ini) ----------
  const kpiScore = await db.get(
    `SELECT
       COALESCE(SUM(CASE WHEN pt.is_within_sla = 1 THEN 1 ELSE 0 END),0) AS sla_ok,
       COALESCE(SUM(CASE WHEN pt.is_within_sla = 0 THEN 1 ELSE 0 END),0) AS sla_miss
       FROM productivity_transactions pt
      WHERE pt.is_void = 0 AND substr(pt.period_date,1,7) = ?`,
    [monthKey],
  );
  const slaTotal = Number(kpiScore?.sla_ok ?? 0) + Number(kpiScore?.sla_miss ?? 0);
  const slaAcc = slaTotal > 0 ? Math.round((Number(kpiScore.sla_ok) / slaTotal) * 100) : 0;
  // target achievement: poin bulan ini vs target bulanan (default 1000 — konsisten kpi target)
  const targetAchievement = Number(monthPts?.pts ?? 0) > 0
    ? Math.round((Number(monthPts.pts) / Math.max(Number(sMap['kpi.monthly_target'] || 1000), 1)) * 100)
    : 0;

  // ---------- 7. Tren 14 hari: dibuat & selesai ----------
  const since = daysAgoUtc(13);
  const trendTickets = await db.all(
    `SELECT substr(t.created_at,1,10) AS d,
            COUNT(*) AS dibuat
       FROM tickets t
      WHERE t.created_at >= ?
      GROUP BY substr(t.created_at,1,10)`,
    [since],
  );
  const doneTickets = await db.all(
    `SELECT substr(t.finish_time,1,10) AS d, COUNT(*) AS selesai
       FROM tickets t
      WHERE t.finish_time IS NOT NULL AND t.finish_time >= ?
      GROUP BY substr(t.finish_time,1,10)`,
    [since],
  );
  const trendMap = {};
  for (let i = 13; i >= 0; i--) {
    const d = wibDateStr(new Date(Date.now() - i * DAY_MS));
    trendMap[d] = { date: d, dibuat: 0, selesai: 0 };
  }
  for (const r of trendTickets) if (trendMap[r.d]) trendMap[r.d].dibuat = Number(r.dibuat);
  for (const r of doneTickets) if (trendMap[r.d]) trendMap[r.d].selesai = Number(r.selesai);
  const ticketTrend = Object.values(trendMap);

  // ---------- 8. Tren produktivitas 14 hari (poin) ----------
  const trendPts = await db.all(
    `SELECT substr(pt.period_date,1,10) AS d, COALESCE(SUM(pt.points_earned),0) AS poin
       FROM productivity_transactions pt
      WHERE pt.is_void = 0 AND pt.period_date >= ?
      GROUP BY substr(pt.period_date,1,10)`,
    [wibDateStr(new Date(Date.now() - 13 * DAY_MS))],
  );
  const prodTrendMap = {};
  for (let i = 13; i >= 0; i--) {
    const d = wibDateStr(new Date(Date.now() - i * DAY_MS));
    prodTrendMap[d] = { date: d, poin: 0 };
  }
  for (const r of trendPts) if (prodTrendMap[r.d]) prodTrendMap[r.d].poin = Number(r.poin);
  const productivityTrend = Object.values(prodTrendMap);

  // ---------- 9. Poin KPI per jenis task (bulan ini) ----------
  const byTask = await db.all(
    `SELECT COALESCE(mt.name, 'Lainnya') AS name, COALESCE(SUM(pt.points_earned),0) AS value
       FROM productivity_transactions pt
       LEFT JOIN master_task_types mt ON mt.id = pt.task_type_id
      WHERE pt.is_void = 0 AND substr(pt.period_date,1,7) = ?
      GROUP BY mt.name ORDER BY value DESC`,
    [monthKey],
  );

  // ---------- 10. Kepatuhan SLA per prioritas (bulan ini) ----------
  const slaByPrio = await db.all(
    `SELECT COALESCE(mp.name,'-') AS priority_name,
            COALESCE(SUM(CASE WHEN pt.is_within_sla = 1 THEN 1 ELSE 0 END),0) AS dalam,
            COALESCE(SUM(CASE WHEN pt.is_within_sla = 0 THEN 1 ELSE 0 END),0) AS lewat
       FROM productivity_transactions pt
       LEFT JOIN master_priorities mp ON mp.id = pt.priority_id
      WHERE pt.is_void = 0 AND substr(pt.period_date,1,7) = ?
      GROUP BY mp.name`,
    [monthKey],
  );

  // ---------- 11. Aktivitas terbaru (6 ticket) ----------
  const recent = await db.all(
    `SELECT t.ticket_no, t.description, t.created_at,
            COALESCE(mt.name,'-') AS task_type_name,
            COALESCE(mp.name,'-') AS priority_name,
            COALESCE(s.name,'-') AS status_name,
            COALESCE(w.name,'-') AS warehouse_name,
            COALESCE(a.name,'-') AS area_name,
            COALESCE(u.full_name, t.reporter_name, '-') AS pic_name
       FROM tickets t
       LEFT JOIN master_task_types mt ON mt.id = t.task_type_id
       LEFT JOIN master_priorities mp ON mp.id = t.priority_id
       LEFT JOIN master_status s ON s.id = t.status_id
       LEFT JOIN warehouses w ON w.id = t.warehouse_id
       LEFT JOIN areas a ON a.id = t.area_id
       LEFT JOIN users u ON u.id = t.pic_id
      ORDER BY t.created_at DESC LIMIT 6`,
  );

  // ---------- 12. Pekerjaan saya (ticket aktif milik user) ----------
  const myWork = await db.get(
    `SELECT COUNT(*) AS cnt FROM tickets WHERE pic_id = ? AND status_id != 4`,
    [user.id],
  );

  // ---------- 13. Ticket overdue SLA (belum selesai, is_overdue=1) ----------
  const overdueTickets = await db.all(
    `SELECT t.ticket_no, t.description, t.created_at, t.sla_minutes,
            COALESCE(mt.name,'-') AS task_type_name,
            COALESCE(mp.name,'-') AS priority_name,
            COALESCE(s.name,'-') AS status_name,
            COALESCE(w.name,'-') AS warehouse_name,
            COALESCE(a.name,'-') AS area_name
       FROM tickets t
       LEFT JOIN master_task_types mt ON mt.id = t.task_type_id
       LEFT JOIN master_priorities mp ON mp.id = t.priority_id
       LEFT JOIN master_status s ON s.id = t.status_id
       LEFT JOIN warehouses w ON w.id = t.warehouse_id
       LEFT JOIN areas a ON a.id = t.area_id
      WHERE t.is_overdue = 1 AND t.status_id != 4
      ORDER BY t.created_at DESC LIMIT 5`,
  );

  return {
    ticketStats: {
      total: Number(totalToday),
      open: Number(ticketStats?.open ?? 0),
      process: Number(ticketStats?.process ?? 0),
      done: Number(ticketStats?.done ?? 0),
      subTotal: `${Number(totalToday)} ticket hari ini`,
    },
    avgTimeSeconds: avgSeconds,
    overdueCount: Number(overdueCount?.c ?? 0),
    topPerformer,
    bottomPerformer,
    todayProductivity: {
      points: Number(todayPts?.pts ?? 0),
      count: Number(todayPts?.cnt ?? 0),
      target: dailyTarget,
      percent: dailyTarget > 0 ? Math.round((Number(todayPts?.pts ?? 0) / dailyTarget) * 100) : 0,
    },
    monthProductivity: {
      points: Number(monthPts?.pts ?? 0),
      done: Number(monthPts?.done ?? 0),
      percent: Number(sMap['kpi.monthly_target'] || 1000) > 0
        ? Math.min(100, Math.round((Number(monthPts?.pts ?? 0) / Number(sMap['kpi.monthly_target'] || 1000)) * 100))
        : 0,
    },
    kpiScore: {
      targetAchievement,
      slaAchievement: slaAcc,
      score: slaAcc > 0 ? Math.round((Number(monthPts?.pts ?? 0) > 0 ? slaAcc * 0.5 + targetAchievement * 0.5 : 0) * 10) / 10 : 0,
    },
    ticketTrend,
    productivityTrend,
    byTask: byTask.map((r) => ({ name: r.name, value: Number(r.value) })),
    slaByPriority: slaByPrio.map((r) => ({ name: r.priority_name, dalam: Number(r.dalam), lewat: Number(r.lewat) })),
    recent,
    myWorkCount: Number(myWork?.cnt ?? 0),
    overdueTickets,
  };
}

export default { getOperationalDashboard };
