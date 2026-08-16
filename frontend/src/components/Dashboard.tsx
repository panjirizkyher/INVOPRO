import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import { useI18n } from '../lib/i18n';
import { StatCard } from './ui/stat-card';
import { BarSeries, LineSeries } from './ui/charts';
import {
  Award,
  CheckCircle2,
  Clock,
  FileText,
  Gauge,
  Inbox,
  Layers,
  TrendingDown,
  TrendingUp,
  Target,
  Ticket,
  Trophy,
  AlertTriangle,
  Activity,
} from 'lucide-react';

const PERIOD = { period_type: 'MONTHLY' } as Record<string, string>;

function fmtDur(secs: number | null) {
  if (secs == null) return '—';
  const s = Math.round(secs);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}j ${m}m`;
  return `${m}m ${s % 60}s`;
}

function fmtLate(secs: number | null) {
  if (secs == null) return '';
  const s = Math.round(secs);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${d > 0 ? d + 'h ' : ''}${h}j ${m}m ${sec}s`;
}

export default function Dashboard() {
  const { hasPerm, user } = useAuth();
  const { t } = useI18n();
  const [summary, setSummary] = useState<any>(null);
  const [board, setBoard] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [ops, setOps] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all<any>([
      api.kpiSummary(PERIOD).catch(() => null),
      hasPerm('kpi:view_all') ? api.kpiLeaderboard(PERIOD).catch(() => ({ data: { board: [] } })) : Promise.resolve({ data: { board: [] } }),
      api.kpiHistory(PERIOD).catch(() => []),
      api.operationalDashboard().catch(() => null),
    ])
      .then(([s, b, h, o]) => {
        if (!alive) return;
        setSummary(s ?? null);
        setBoard(b?.board ?? []);
        setHistory(Array.isArray(h) ? h : []);
        setOps(o ?? null);
      })
      .catch((e) => alive && setErr(e?.message || 'Gagal memuat dashboard'))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [hasPerm]);

  const team = summary?.team ?? {};
  const top = summary?.top ?? [];
  const byTask = (history || [])
    .filter((r: any) => r.metric && r.points != null)
    .reduce((acc: Record<string, number>, r: any) => {
      acc[r.metric] = (acc[r.metric] ?? 0) + Number(r.points);
      return acc;
    }, {});
  const byTaskData = Object.entries(byTask).map(([name, value]) => ({ name, value: value as number }));

  const ts = ops?.ticketStats ?? {};
  const today = ops?.todayProductivity ?? {};
  const month = ops?.monthProductivity ?? {};
  const kpi = ops?.kpiScore ?? {};
  const trends = ops?.ticketTrend ?? [];
  const prodTrend = ops?.productivityTrend ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('dash.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {user?.full_name || user?.email} · {summary ? `${summary.period_type} / ${summary.period_key}` : t('dash.subtitle')}
        </p>
      </div>

      {err ? <div className="panel p-4 text-sm text-destructive">{err}</div> : null}
      {loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">Memuat…</div>
      ) : (
        <>
          {/* ===== OPERASIONAL (Lovable-style, Panji) ===== */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Ticket} label="Total Ticket" value={ts.total ?? 0} hint={ts.subTotal ?? '0 ticket hari ini'} tone="primary" />
            <StatCard icon={FileText} label="Open" value={ts.open ?? 0} tone="accent" />
            <StatCard icon={Clock} label="Process" value={ts.process ?? 0} tone="primary" />
            <StatCard icon={CheckCircle2} label="Done" value={ts.done ?? 0} tone="success" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Clock}
              label="Rata-Rata Waktu"
              value={fmtDur(ops?.avgTimeSeconds ?? null)}
              hint={`${ops?.overdueCount ?? 0} overdue sla`}
              tone="accent"
            />
            <StatCard
              icon={TrendingUp}
              label="Top Performer"
              value={ops?.topPerformer?.user_name ? String(ops.topPerformer.user_name).split(' ')[0] : '—'}
              hint={ops?.topPerformer ? `${Number(ops.topPerformer.pts).toLocaleString('id-ID')} poin` : 'Belum ada data'}
              tone="success"
            />
            <StatCard
              icon={TrendingDown}
              label="Bottom Performer"
              value={ops?.bottomPerformer?.user_name ? String(ops.bottomPerformer.user_name).split(' ')[0] : '—'}
              hint={ops?.bottomPerformer ? `${Number(ops.bottomPerformer.pts).toLocaleString('id-ID')} poin` : 'Belum ada data'}
              tone="accent"
            />
            <StatCard
              icon={Target}
              label="Produktivitas Hari Ini"
              value={`${today.percent ?? 0}%`}
              hint={`${today.points ?? 0} / ${today.target ?? 10} Poin`}
              tone="primary"
              progress={today.percent ?? 0}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              icon={Gauge}
              label="Produktivitas Bulan Ini"
              value={`${month.percent ?? 0}%`}
              hint={`${month.done ?? 0} done · ${month.points ?? 0} poin`}
              tone="primary"
              progress={month.percent ?? 0}
            />
            <StatCard
              icon={Trophy}
              label="Skor KPI"
              value={(kpi.score ?? 0).toLocaleString('id-ID')}
              hint={`Pencapaian Target ${kpi.targetAchievement ?? 0}% · Ketepatan SLA ${kpi.slaAchievement ?? 0}%`}
              tone="accent"
              progress={kpi.score ?? 0}
            />
            <StatCard
              icon={Layers}
              label="Pekerjaan Saya"
              value={ops?.myWorkCount ?? 0}
              hint="ticket aktif milik Anda"
              tone="success"
            />
          </div>

          {/* Charts: Tren Ticket + Tren Produktivitas */}
          <div className="grid gap-4 lg:grid-cols-2">
            <LineSeries
              title="Tren Ticket"
              data={trends}
              xKey="date"
              lines={[
                { key: 'dibuat', color: '#2563eb', name: 'Dibuat' },
                { key: 'selesai', color: '#16a34a', name: 'Selesai' },
              ]}
            />
            <LineSeries
              title="Tren Produktivitas"
              data={prodTrend}
              xKey="date"
              lines={[
                { key: 'poin', color: '#f59e0b', name: 'Poin' },
              ]}
            />
          </div>

          {/* Poin per jenis task + Kepatuhan SLA */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-5">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Poin KPI per Jenis Task</h3>
              {ops?.byTask?.length ? (
                <BarSeries title="" data={ops.byTask} xKey="name" dataKey="value" color="#f59e0b" />
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">Belum ada data.</p>
              )}
            </div>
            <div className="panel p-5">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">Kepatuhan SLA</h3>
              {ops?.slaByPriority?.length ? (
                <BarSeries
                  title=""
                  data={ops.slaByPriority.map((r: any) => ({ name: r.name, 'Dalam SLA': r.dalam, 'Melewati SLA': r.lewat }))}
                  xKey="name"
                  dataKey="Dalam SLA"
                  color="#16a34a"
                />
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">Belum ada data.</p>
              )}
            </div>
          </div>

          {/* Aktivitas Terbaru + Ticket Overdue SLA */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-5">
              <div className="mb-3 flex items-center gap-2">
                <Activity className="size-4 text-primary" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Aktivitas Terbaru</h3>
              </div>
              {ops?.recent?.length ? (
                <ul className="space-y-2.5">
                  {ops.recent.slice(0, 4).map((r: any) => (
                    <li key={r.ticket_no} className="flex items-start justify-between gap-2 border-b pb-2 last:border-0">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-bold">{r.ticket_no} · {r.task_type_name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{r.warehouse_name} / {r.area_name} · {r.pic_name !== '-' ? r.pic_name : 'Belum ada PIC'}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase">{r.priority_name}</span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">{r.status_name}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">Belum ada aktivitas.</p>
              )}
            </div>
            <div className="panel p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-destructive" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Ticket Overdue SLA</h3>
                </div>
                {(ops?.overdueCount ?? 0) > 0 && (
                  <span className="grid size-6 place-items-center rounded-full bg-destructive text-xs font-bold text-white">{ops.overdueCount}</span>
                )}
              </div>
              {ops?.overdueTickets?.length ? (
                <ul className="space-y-2.5">
                  {ops.overdueTickets.map((r: any) => (
                    <li key={r.ticket_no} className="flex items-start justify-between gap-2 border-b pb-2 last:border-0">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-bold text-destructive">{r.ticket_no} · {r.task_type_name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{r.warehouse_name} / {r.area_name}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase">{r.priority_name}</span>
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold uppercase text-destructive">{r.status_name}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">Tidak ada ticket overdue 🎉</p>
              )}
            </div>
          </div>

          {/* ===== KPI (tetap, tidak diubah — Panji) ===== */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Layers} label="Total Poin" value={team.totalProductivity ?? 0} tone="primary" />
            <StatCard icon={Inbox} label="Total Kuantitas" value={team.totalQuantity ?? 0} tone="accent" />
            <StatCard icon={CheckCircle2} label="Tiket Selesai" value={team.totalCompleted ?? 0} tone="success" />
            <StatCard icon={Clock} label="Completion Rate" value={`${team.completionRate ?? 0}%`} tone="primary" />
            <StatCard
              icon={Target}
              label="SLA Achievement"
              value={`${team.slaAchievement ?? 0}%`}
              tone="success"
            />
            <StatCard
              icon={Gauge}
              label="Target Achievement"
              value={typeof team.targetAchievement === 'number' ? `${team.targetAchievement}%` : '—'}
              tone="accent"
              progress={typeof team.targetAchievement === 'number' ? Number(team.targetAchievement) : undefined}
            />
          </div>

          {hasPerm('kpi:view_all') && (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                {top.length > 0 ? (
                  <div className="panel p-5">
                    <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      {t('prod.topPerformer')}
                    </h3>
                    <BarSeries
                      title=""
                      data={top.map((tt: any) => ({
                        name: tt.user_name || tt.user_email || `U${tt.user_id}`,
                        points: tt.productivityPoints ?? 0,
                      }))}
                      xKey="name"
                      dataKey="points"
                    />
                  </div>
                ) : (
                  <div className="panel flex items-center justify-center p-5 text-sm text-muted-foreground">
                    Belum ada data performer.
                  </div>
                )}
                {byTaskData.length > 0 ? (
                  <div className="panel p-5">
                    <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      Distribusi Poin per Metric
                    </h3>
                    <BarSeries
                      title=""
                      data={byTaskData}
                      xKey="name"
                      dataKey="value"
                      color="#f59e0b"
                    />
                  </div>
                ) : (
                  <div className="panel flex items-center justify-center p-5 text-sm text-muted-foreground">
                    Belum ada history KPI untuk periode ini.
                  </div>
                )}
              </div>

              <div className="panel p-5">
                <div className="flex items-center gap-2">
                  <Trophy className="size-4 text-accent" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    {t('prod.leaderboard')}
                  </h3>
                </div>
                <table className="mt-3 w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="py-1.5">#</th>
                      <th>Nama</th>
                      <th className="text-right">Poin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.slice(0, 10).map((tt: any, i: number) => (
                      <tr key={tt.user_id} className="border-t">
                        <td className="py-2">{i + 1}</td>
                        <td>{tt.user_name || tt.user_email || `User ${tt.user_id}`}</td>
                        <td className="text-right font-mono tabular-nums">{tt.productivityPoints ?? 0}</td>
                      </tr>
                    ))}
                    {board.length === 0 && (
                      <tr><td colSpan={3} className="py-3 text-center text-muted-foreground">Belum ada data.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
