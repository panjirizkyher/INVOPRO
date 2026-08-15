import { useEffect, useState, useCallback } from 'react';
import { Trophy, User as UserIcon, BarChart3, Clock, Target } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import api from '../../lib/api';

type Period = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export default function ProductivityView() {
  const { t } = useI18n();
  const { hasPerm } = useAuth();
  const [period, setPeriod] = useState<Period>('MONTHLY');
  const [me, setMe] = useState<any>(null);
  const [board, setBoard] = useState<any[]>([]);
  const [byType, setByType] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setErr(null);
    const canViewAll = hasPerm('kpi:view_all');
    Promise.all([
      api.kpiMe({ period_type: period }),
      canViewAll ? api.kpiLeaderboard({ period_type: period }) : Promise.resolve([]),
      api.productivityByTaskType(),
    ])
      .then(([m, b, bt]) => {
        // request() unwraps to { period_type, period_key, board } for leaderboard
        const boardData = (b && b.board) ? b.board : Array.isArray(b) ? b : [];
        const meData = (m && m.metrics) ? m : (m && m.data && m.data.metrics) ? m.data : m;
        setMe(meData);
        setBoard(boardData);
        setByType(Array.isArray(bt) ? bt : []);
      })
      .catch((e: any) => setErr(e?.message || 'Gagal memuat produktivitas'))
      .finally(() => setLoading(false));
  }, [period, hasPerm]);

  useEffect(() => { load(); }, [load]);

  if (!hasPerm('kpi:view_own', 'kpi:view_team', 'kpi:view_all', 'productivity:view')) return <p className="panel p-4 text-sm text-destructive">Tidak ada akses produktivitas.</p>;
  if (loading) return <div className="flex h-40 items-center justify-center text-muted-foreground">Memuat…</div>;
  if (err) return <div className="panel p-4 text-sm text-destructive">{err}</div>;

  const metrics = me?.metrics || {};
  const pts = metrics.PRODUCTIVITY_POINTS;
  const completion = metrics.COMPLETION_RATE;
  const sla = metrics.SLA_ACHIEVEMENT;
  const avgTime = metrics.AVERAGE_COMPLETION_TIME;

  const maxByType = byType.reduce((m: number, r: any) => Math.max(m, Number(r.points) || 0), 0) || 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <h1 className="font-mono text-xl font-extrabold tracking-tight">{t('nav.productivity')}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Data dihitung server-side dari operasional ticket (Template Engine).</p>
        </div>
        <div className="flex shrink-0 gap-1 rounded-lg border bg-card p-1 text-xs">
          {(['DAILY', 'WEEKLY', 'MONTHLY'] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`rounded-md px-3 py-1.5 font-semibold ${period === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {p === 'DAILY' ? 'Hari' : p === 'WEEKLY' ? 'Minggu' : 'Bulan'}
            </button>
          ))}
        </div>
      </div>

      {/* Personal KPI metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={<Trophy className="size-5" />} label="Poin Produktivitas" value={pts ? Math.round(pts.actual) : 0} sub={pts ? `Target ${pts.target}` : ''} tone="accent" />
        <MetricCard icon={<Target className="size-5" />} label="Completion Rate" value={completion ? `${Math.round(completion.actual)}%` : '—'} sub={completion ? `Target ${completion.target}%` : ''} tone="success" />
        <MetricCard icon={<BarChart3 className="size-5" />} label="SLA Achievement" value={sla ? `${Math.round(sla.actual)}%` : '—'} sub={sla ? `Target ${sla.target}%` : ''} tone="primary" />
        <MetricCard icon={<Clock className="size-5" />} label="Rata-rata Waktu" value={avgTime && avgTime.actual ? `${Math.round(avgTime.actual)}s` : '—'} sub={avgTime ? `Target ${avgTime.target}s` : ''} tone="default" />
      </div>

      {/* Leaderboard — hanya utk yg punya kpi:view_all (staff lihat diri sendiri saja) */}
      {hasPerm('kpi:view_all') && (
      <div className="panel p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
          <Trophy className="size-4" /> {t('prod.leaderboard')}
        </h3>
        {board.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada data produktivitas periode ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2">{t('prod.rank')}</th>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2 text-right">{t('prod.points')}</th>
                  <th className="px-3 py-2 text-right">Tasks</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {board.map((r: any) => (
                  <tr key={r.user_id} className="hover:bg-muted/40">
                    <td className="px-3 py-2 font-mono font-semibold text-accent">#{r.rank}</td>
                    <td className="px-3 py-2 font-medium">{r.user_name}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{r.productivityPoints}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.completedTasks}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.quantity}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.slaAchievement != null ? `${Math.round(r.slaAchievement)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Breakdown by task type */}
      <div className="panel p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
          <UserIcon className="size-4" /> Produktivitas per Jenis Pekerjaan
        </h3>
        {byType.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada transaksi produktivitas.</p>
        ) : (
          <div className="space-y-3">
            {byType.map((r: any) => {
              const pct = Math.max(2, Math.round((Number(r.points) / maxByType) * 100));
              return (
                <div key={r.task_type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium">{r.task_type}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">{r.points} pt · {r.quantity} unit</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function MetricCard({ icon, label, value, sub, tone }: { icon: any; label: string; value: any; sub?: string; tone: string }) {
  const tones: Record<string, string> = {
    accent: 'bg-accent-soft text-accent',
    success: 'bg-success/12 text-success',
    primary: 'bg-primary-soft text-primary',
    default: 'bg-muted/40 text-foreground',
  };
  return (
    <div className="panel flex items-center gap-3 p-5">
      <div className={`flex size-10 items-center justify-center rounded-lg ${tones[tone] || tones.default}`}>{icon}</div>
      <div className="min-w-0">
        <p className="truncate text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="num text-2xl font-extrabold leading-tight">{value}</p>
        {sub && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}
