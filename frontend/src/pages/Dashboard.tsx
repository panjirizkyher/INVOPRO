import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3, TrendingUp, Trophy, Clock as ClockIcon, Users, Activity,
  RefreshCw, AlertTriangle, Inbox, CheckCircle2, Target, Award,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  getDashboardSummary, getKpiMe, getKpiTeam, getKpiLeaderboard,
  getProductivityByTaskType, getRecentTickets, type Period,
} from '../services/dashboard';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { COLORS } from '../constants/theme';

type LoadState = 'idle' | 'loading' | 'ok' | 'error' | 'empty' | 'forbidden';

interface Section<T> { state: LoadState; data?: T; error?: string; }

export default function Dashboard() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('today');
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const canViewOwn = can('kpi:view_own');
  const canViewAll = can('kpi:view_all');
  const canProdView = can('productivity:view');

  const [summary, setSummary] = useState<Section<any>>({ state: 'idle' });
  const [kpiMe, setKpiMe] = useState<Section<any>>({ state: 'idle' });
  const [team, setTeam] = useState<Section<any>>({ state: 'idle' });
  const [leaderboard, setLeaderboard] = useState<Section<any>>({ state: 'idle' });
  const [byTask, setByTask] = useState<Section<any[]>>({ state: 'idle' });
  const [tickets, setTickets] = useState<Section<any[]>>({ state: 'idle' });

  const inFlight = useRef(false);

  const loadAll = useCallback(async () => {
    if (inFlight.current) return; // never duplicate in-flight requests
    inFlight.current = true;
    setLastUpdated('');
    try {
      // 1) Legacy dashboard summary (ticket counts + trend) — everyone authed
      getDashboardSummary()
        .then((d) => {
          const stats = d.stats || {};
          setSummary({ state: 'ok', data: d });
          void stats;
        })
        .catch((e) => setSummary({ state: 'error', error: msg(e) }));

      // 2) Personal KPI (kpi:view_own)
      if (canViewOwn) {
        getKpiMe(period)
          .then((d) => setKpiMe({ state: 'ok', data: d }))
          .catch((e) => setKpiMe(errState(e)));
      } else {
        setKpiMe({ state: 'idle' });
      }

      // 3) Team KPI + leaderboard (kpi:view_all)
      if (canViewAll) {
        getKpiTeam('month')
          .then((d) => setTeam({ state: 'ok', data: d }))
          .catch((e) => setTeam(errState(e)));
        getKpiLeaderboard(period)
          .then((d) => setLeaderboard({ state: 'ok', data: d }))
          .catch((e) => setLeaderboard(errState(e)));
      } else {
        setTeam({ state: 'idle' });
        setLeaderboard({ state: 'idle' });
      }

      // 4) Productivity by task type (productivity:view)
      if (canProdView) {
        getProductivityByTaskType(period === 'today' ? 'today' : 'month')
          .then((d) => setByTask({ state: (d && d.length) ? 'ok' : 'empty', data: d }))
          .catch((e) => setByTask(errState(e)));
      } else {
        setByTask({ state: 'idle' });
      }

      // 5) Recent tickets
      getRecentTickets(10)
        .then((d) => setTickets({ state: (d && d.length) ? 'ok' : 'empty', data: d }))
        .catch((e) => setTickets(errState(e)));

      setLastUpdated(new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }));
    } finally {
      inFlight.current = false;
    }
  }, [period, canViewOwn, canViewAll, canProdView]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => {
    const t = setInterval(() => loadAll(), 60000); // auto-refresh 60s
    return () => clearInterval(t);
  }, [loadAll]);

  const perm = (p: string) => can(p);

  return (
    <div className='page-panel'>
      {/* Header */}
      <div className='page-title-group'>
        <div>
          <div className='eyebrow'>Warehouse Operations</div>
          <h1>Dashboard Operational</h1>
          <p className='page-subtitle'>Monitoring tiket, produktivitas, dan KPI tim secara real-time.</p>
        </div>
        <div className='dash-controls'>
          <div className='period-switch'>
            {(['today', 'week', 'month'] as Period[]).map((p) => (
              <button key={p} className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>
                {p === 'today' ? 'Hari Ini' : p === 'week' ? 'Minggu' : 'Bulan'}
              </button>
            ))}
          </div>
          <button className='refresh-btn' onClick={() => loadAll()} aria-label='Refresh'>
            <RefreshCw size={16} /> Refresh
          </button>
          {lastUpdated && <span className='last-updated'>Update: {lastUpdated} WIB</span>}
        </div>
      </div>

      {/* TOP SUMMARY CARDS */}
      {summary.state === 'ok' && summary.data ? (
        <SummaryCards data={summary.data} />
      ) : (
        <SectionState section={summary} label='Ringkasan' />
      )}

      {/* KPI PERSONAL (kpi:view_own) */}
      {canViewOwn && (
        <Section title='KPI Saya' icon={<Target size={18} />}>
          {kpiMe.state === 'ok' && kpiMe.data ? (
            <KpiCards metrics={kpiMe.data.metrics} />
          ) : (
            <SectionState section={kpiMe} label='KPI' />
          )}
        </Section>
      )}

      {/* TEAM KPI + LEADERBOARD (kpi:view_all) */}
      {canViewAll && (
        <>
          <Section title='KPI Tim' icon={<Users size={18} />}>
            {team.state === 'ok' && team.data ? (
              <TeamKpiCards data={team.data} />
            ) : (
              <SectionState section={team} label='KPI Tim' />
            )}
          </Section>

          <div className='content-grid'>
            <Section title='Leaderboard' icon={<Trophy size={18} />}>
              {leaderboard.state === 'ok' && leaderboard.data ? (
                <Leaderboard board={leaderboard.data.board || []} />
              ) : (
                <SectionState section={leaderboard} label='Leaderboard' />
              )}
            </Section>

            {summary.state === 'ok' && (
              <Section title='Top / Bottom Performer' icon={<Award size={18} />}>
                <Performers data={summary.data} />
              </Section>
            )}
          </div>
        </>
      )}

      {/* CHARTS */}
      <div className='content-grid'>
        <Section title='Status Tiket' icon={<BarChart3 size={18} />}>
          {summary.state === 'ok' && summary.data?.stats ? (
            <TicketStatusChart stats={summary.data.stats} />
          ) : (
            <SectionState section={summary} label='Status Tiket' />
          )}
        </Section>

        <Section title='Trend Produktivitas (7 Hari)' icon={<TrendingUp size={18} />}>
          {summary.state === 'ok' ? (
            <ProductivityTrendChart trend={summary.data?.productivityTrend || []} />
          ) : (
            <SectionState section={summary} label='Trend' />
          )}
        </Section>
      </div>

      {/* PRODUCTIVITY BY TASK TYPE */}
      {canProdView && (
        <Section title='Produktivitas per Task Type' icon={<Activity size={18} />}>
          {byTask.state === 'ok' && byTask.data ? (
            <TaskTypeChart data={byTask.data} />
          ) : (
            <SectionState section={byTask} label='Task Type' />
          )}
        </Section>
      )}

      {/* RECENT TICKETS */}
      <Section title='Tiket Terbaru' icon={<ClockIcon size={18} />}>
        {tickets.state === 'ok' && tickets.data ? (
          <RecentTickets rows={tickets.data} onOpen={(id) => navigate(`/tickets/${id}`)} />
        ) : (
          <SectionState section={tickets} label='Tiket' />
        )}
      </Section>

      {/* Hidden permission note for no-KPI users */}
      {!canViewOwn && !canViewAll && (
        <p className='perm-note'>Anda tidak memiliki akses KPI. Menampilkan data tiket operasional saja.</p>
      )}
      {void perm}
    </div>
  );
}

// ---------- helpers ----------
function msg(e: any): string {
  if (e?.response?.status === 403) return 'Anda tidak memiliki akses ke data ini.';
  return 'Gagal memuat data dashboard.';
}
function errState(e: any): { state: LoadState; error: string } {
  return { state: e?.response?.status === 403 ? 'forbidden' : 'error', error: msg(e) };
}

// ---------- widgets ----------
function SummaryCards({ data }: { data: any }) {
  const s = data.stats || {};
  const cards = [
    { label: 'Tiket Hari Ini', value: data.total ?? s.total ?? 0, Icon: BarChart3 },
    { label: 'Open', value: s.open ?? 0, Icon: Inbox },
    { label: 'Process', value: s.process ?? 0, Icon: Activity },
    { label: 'Done', value: s.done ?? 0, Icon: CheckCircle2 },
    { label: 'Avg Completion (s)', value: Math.round(data.avgCompletionTime ?? 0), Icon: ClockIcon },
    { label: 'Produktivitas Hari Ini', value: data.productivityToday ?? 0, Icon: TrendingUp },
    { label: 'Produktivitas Bulan Ini', value: data.productivityMonth ?? 0, Icon: BarChart3 },
    { label: 'Overdue SLA', value: s.overdue ?? 0, Icon: AlertTriangle, danger: true },
  ];
  return (
    <div className='stats-grid'>
      {cards.map(({ label, value, Icon, danger }, i) => (
        <div className={`stat-card ${danger ? 'danger' : i === 5 || i === 6 ? 'accent' : ''}`} key={label}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon size={18} /> <span>{label}</span>
          </div>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function KpiCards({ metrics }: { metrics: Record<string, any> }) {
  const order = ['PRODUCTIVITY_POINTS', 'COMPLETION_RATE', 'SLA_ACHIEVEMENT', 'AVERAGE_COMPLETION_TIME', 'COMPLETED_TASKS', 'QUANTITY_COMPLETED'];
  return (
    <div className='stats-grid'>
      {order.map((k) => {
        const m = metrics[k];
        if (!m) return null;
        // achievement is server-computed; frontend only displays it (never calculates)
        const ach = m.achievement != null ? Math.round(m.achievement) : null;
        return (
          <div className='stat-card' key={k}>
            <div className='kpi-name'>{labelOf(k)}</div>
            <strong>{m.actual}{m.unit === 'PERCENT' ? '%' : ''}</strong>
            {m.target != null && <div className='kpi-target'>Target: {m.target}{ach != null ? ` · ${ach}%` : ''}</div>}
          </div>
        );
      })}
    </div>
  );
}

function TeamKpiCards({ data }: { data: any }) {
  const fields = [
    { k: 'totalProductivity', label: 'Total Produktivitas' },
    { k: 'totalCompleted', label: 'Total Completed' },
    { k: 'totalQuantity', label: 'Total Quantity' },
    { k: 'completionRate', label: 'Completion Rate %' },
    { k: 'slaAchievement', label: 'SLA Achievement %' },
    { k: 'avgCompletionSeconds', label: 'Avg Completion (s)' },
    { k: 'targetAchievement', label: 'Target Achievement %' },
  ];
  return (
    <div className='stats-grid'>
      {fields.map((f) => (
        <div className='stat-card accent' key={f.k}>
          <div className='kpi-name'>{f.label}</div>
          <strong>{data[f.k] ?? 0}</strong>
        </div>
      ))}
    </div>
  );
}

function Leaderboard({ board }: { board: any[] }) {
  if (!board.length) return <div className='empty-state'>Belum ada data pada periode ini.</div>;
  return (
    <div className='leaderboard-list'>
      {board.map((u, i) => (
        <div className='leaderboard-item' key={u.user_id ?? i}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className='rank'>#{i + 1}</span>
            <div>
              <strong>{u.full_name}</strong>
              <div className='sub'>{u.completed_tasks ?? 0} task · {u.quantity ?? 0} qty</div>
            </div>
          </div>
          <span>{u.productivity_points ?? 0} pts{u.achievement_value != null ? ` · ${Math.round(u.achievement_value)}%` : ''}</span>
        </div>
      ))}
    </div>
  );
}

function Performers({ data }: { data: any }) {
  const top = data.topPerformer || { full_name: '-', pts: 0 };
  const bottom = data.bottomPerformer || { full_name: '-', pts: 0 };
  return (
    <div className='performers'>
      <div className='performer top'><Trophy size={16} /> <strong>{top.full_name}</strong><span>{top.pts} pts</span></div>
      <div className='performer bottom'><Activity size={16} /> <strong>{bottom.full_name}</strong><span>{bottom.pts} pts</span></div>
    </div>
  );
}

function TicketStatusChart({ stats }: { stats: any }) {
  const data = [
    { name: 'Open', value: stats.open ?? 0 },
    { name: 'Process', value: stats.process ?? 0 },
    { name: 'Done', value: stats.done ?? 0 },
  ];
  return (
    <ResponsiveContainer width='100%' height={240}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray='3 3' stroke='#243b55' />
        <XAxis dataKey='name' stroke='#94a3b8' />
        <YAxis stroke='#94a3b8' allowDecimals={false} />
        <Tooltip contentStyle={{ background: '#0f2741', border: '1px solid #243b55', color: '#fff' }} />
        <Bar dataKey='value' fill={COLORS.orange} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function ProductivityTrendChart({ trend }: { trend: any[] }) {
  const data = (trend || []).map((t) => ({ date: (t.date || '').slice(5), points: t.count ?? t.points ?? 0 }));
  if (!data.length) return <div className='empty-state'>Belum ada data pada periode ini.</div>;
  return (
    <ResponsiveContainer width='100%' height={240}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray='3 3' stroke='#243b55' />
        <XAxis dataKey='date' stroke='#94a3b8' />
        <YAxis stroke='#94a3b8' allowDecimals={false} />
        <Tooltip contentStyle={{ background: '#0f2741', border: '1px solid #243b55', color: '#fff' }} />
        <Line type='monotone' dataKey='points' stroke={COLORS.orange} strokeWidth={2} dot={{ fill: COLORS.orange }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function TaskTypeChart({ data }: { data: any[] }) {
  const chart = data.map((d) => ({ name: d.task_type, points: d.points }));
  return (
    <ResponsiveContainer width='100%' height={260}>
      <BarChart data={chart} layout='vertical' margin={{ left: 20, right: 20 }}>
        <CartesianGrid strokeDasharray='3 3' stroke='#243b55' />
        <XAxis type='number' stroke='#94a3b8' />
        <YAxis type='category' dataKey='name' stroke='#94a3b8' width={120} />
        <Tooltip contentStyle={{ background: '#0f2741', border: '1px solid #243b55', color: '#fff' }} />
        <Bar dataKey='points' fill={COLORS.navyLight} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function RecentTickets({ rows, onOpen }: { rows: any[]; onOpen: (id: number) => void }) {
  if (!rows.length) return <div className='empty-state'>Belum ada tiket pada periode ini.</div>;
  return (
    <div className='table-wrap'>
      <table className='data-table'>
        <thead>
          <tr>
            <th>ID</th><th>Task</th><th>Priority</th><th>Status</th><th>Reporter</th><th>PIC</th><th>Created</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} onClick={() => onOpen(t.id)} className='clickable'>
              <td>{t.ticket_no}</td>
              <td>{t.task_name}</td>
              <td>{t.priority_name}</td>
              <td><span className={`status-pill ${statusClass(t.status_name)}`}>{t.status_name}</span></td>
              <td>{t.reporter_name || '-'}</td>
              <td>{t.pic_name || '-'}</td>
              <td>{fmtDate(t.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon?: any; children: React.ReactNode }) {
  return (
    <div className='panel-card'>
      <div className='panel-header'>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {icon}<h2>{title}</h2>
        </div>
      </div>
      <div className='panel-body'>{children}</div>
    </div>
  );
}

function SectionState({ section, label }: { section: { state: LoadState; error?: string }; label: string }) {
  if (section.state === 'loading' || section.state === 'idle') return <Skeleton />;
  if (section.state === 'forbidden') return <div className='error-state'>Anda tidak memiliki akses ke {label}.</div>;
  if (section.state === 'error') return <div className='error-state'>{section.error || 'Gagal memuat data.'}</div>;
  if (section.state === 'empty') return <div className='empty-state'>Belum ada data pada periode ini.</div>;
  return null;
}

function Skeleton() {
  return <div className='skeleton'>Memuat…</div>;
}

function statusClass(s: string) {
  if (s === 'Done' || s === 'Open') return s.toLowerCase();
  return 'process';
}
function fmtDate(iso: string) {
  if (!iso) return '-';
  return iso.slice(0, 16).replace('T', ' ');
}
function labelOf(k: string) {
  const map: Record<string, string> = {
    PRODUCTIVITY_POINTS: 'Produktivitas',
    COMPLETION_RATE: 'Completion Rate',
    SLA_ACHIEVEMENT: 'SLA Achievement',
    AVERAGE_COMPLETION_TIME: 'Avg Completion Time',
    COMPLETED_TASKS: 'Completed Tasks',
    QUANTITY_COMPLETED: 'Quantity',
  };
  return map[k] || k;
}
