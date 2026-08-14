import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import { useI18n } from '../lib/i18n';
import { StatCard } from './ui/stat-card';
import { BarSeries, PieShare } from './ui/charts';
import {
  Award,
  CheckCircle2,
  Clock,
  Gauge,
  Inbox,
  Layers,
  Target,
  Trophy,
} from 'lucide-react';

const PERIOD = { period_type: 'MONTHLY' } as Record<string, string>;

export default function Dashboard() {
  const { hasPerm } = useAuth();
  const { t } = useI18n();
  const [summary, setSummary] = useState<any>(null);
  const [board, setBoard] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all<any[]>([
      api.kpiSummary(PERIOD).catch(() => null),
      hasPerm('kpi:view_all') ? api.kpiLeaderboard(PERIOD).catch(() => ({ data: { board: [] } })) : Promise.resolve({ data: { board: [] } }),
      api.kpiHistory(PERIOD).catch(() => []),
    ])
      .then(([s, b, h]) => {
        if (!alive) return;
        setSummary(s ?? null);
        setBoard(b?.board ?? []);
        setHistory(Array.isArray(h) ? h : []);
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('dash.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {summary ? `${summary.period_type} / ${summary.period_key}` : t('dash.subtitle')}
        </p>
      </div>

      {err ? <div className="panel p-4 text-sm text-destructive">{err}</div> : null}
      {loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">Memuat…</div>
      ) : (
        <>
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
                    <PieShare title="" data={byTaskData} nameKey="name" valueKey="value" />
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
