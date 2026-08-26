import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { StatusBadge, PriorityBadge, SlaBadge } from '../Badges';
import { cn } from '../../lib/utils';
import DailyInventoryPanel from './DailyInventoryPanel';

// P-3 Report Center — filter + grouping + summary + detail, all server-side.
// Frontend renders only; aggregation happens in backend /reports/*.
const GROUPS = ['day', 'week', 'month', 'user', 'task', 'warehouse', 'area', 'priority', 'status'];
const GROUP_LABEL: Record<string, string> = {
  day: 'Per Hari', week: 'Per Minggu', month: 'Per Bulan',
  user: 'Per User', task: 'Per Task', warehouse: 'Per Warehouse',
  area: 'Per Area', priority: 'Per Prioritas', status: 'Per Status',
};

function fmtDur(sec: number | null | undefined): string {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function ReportsView() {
  const { hasPerm } = useAuth();
  const { t } = useI18n();
  const [filters, setFilters] = useState<Record<string, string>>({
    from: '', to: '', warehouse_id: '', area_id: '', task_type_id: '',
    status_id: '', priority_id: '', pic_id: '', search: '', group: 'day',
  });
  const [master, setMaster] = useState<any>({ warehouses: [], areas: [], tasks: [], statuses: [], priorities: [], users: [] });
  const [summary, setSummary] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [view, setView] = useState<'center' | 'daily'>('center');

  const loadMaster = useCallback(async () => {
    try {
      const [wh, ar, tt, st, pr, us] = await Promise.all([
        api.listMaster('warehouse', { active: 'all' }),
        api.listMaster('area', { active: 'all' }),
        api.listMaster('task_type', { active: 'all' }),
        api.listMaster('status', { active: 'all' }),
        api.listMaster('priority', { active: 'all' }),
        api.listUsers({ perPage: 100 }),
      ]);
      setMaster({
        warehouses: Array.isArray(wh) ? wh : [],
        areas: Array.isArray(ar) ? ar : [],
        tasks: Array.isArray(tt) ? tt : [],
        statuses: Array.isArray(st) ? st : [],
        priorities: Array.isArray(pr) ? pr : [],
        users: Array.isArray(us) ? us : [],
      });
    } catch (e: any) { setErr(e?.message || 'Gagal memuat master data'); }
  }, []);

  useEffect(() => { loadMaster(); }, [loadMaster]);

  const run = async (f: Record<string, string>) => {
    setErr(null); setBusy(true);
    try {
      const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v != null));
      const [s, d] = await Promise.all([api.reportSummary(params), api.reportDetail({ ...params, limit: 50, offset: 0 })]);
      setSummary(s);
      setDetail(d);
    } catch (e: any) {
      setErr(e?.message || 'Gagal memuat laporan');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { run(filters); /* eslint-disable-next-line */ }, []);

  if (!hasPerm('report:view')) return <p className="err">Tidak ada akses laporan.</p>;

  const set = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const totals = summary?.totals;

  const doExport = async () => {
    setExporting(true);
    setErr(null);
    try {
      await api.exportReport(filters);
    } catch (e: any) {
      setErr(e?.message || 'Gagal mengekspor laporan');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Tab: Report Center | Daily Report Inventory (Panji) */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setView('center')}
          className={cn('rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors', view === 'center' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary/40')}
        >
          Report Center
        </button>
        <button
          type="button"
          onClick={() => setView('daily')}
          className={cn('rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors', view === 'daily' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary/40')}
        >
          📊 Daily Report Inventory
        </button>
      </div>

      {view === 'daily' ? (
        <DailyInventoryPanel />
      ) : (
        <>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">{t('report.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('report.sub')}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={doExport} disabled={busy || exporting}>
            {exporting ? '...' : 'Ekspor Ringkasan'}
          </Button>
          <Button onClick={doExport} disabled={busy || exporting}>
            <Download className="mr-1.5 h-4 w-4" /> Ekspor Detail Ticket
          </Button>
        </div>
      </header>

      {err && <p className="text-sm text-destructive">{err}</p>}

      {/* Filter panel */}
      <div className="panel space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="r-from">{t('report.from')}</Label>
            <Input id="r-from" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-to">{t('report.to')}</Label>
            <Input id="r-to" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-wh">{t('ticket.warehouse')}</Label>
            <select id="r-wh" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.warehouse_id} onChange={(e) => set('warehouse_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-area">{t('ticket.area')}</Label>
            <select id="r-area" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.area_id} onChange={(e) => set('area_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.areas.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-task">{t('ticket.taskType')}</Label>
            <select id="r-task" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.task_type_id} onChange={(e) => set('task_type_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.tasks.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-status">{t('ticket.status')}</Label>
            <select id="r-status" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.status_id} onChange={(e) => set('status_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.statuses.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-prio">{t('ticket.priority')}</Label>
            <select id="r-prio" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.priority_id} onChange={(e) => set('priority_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.priorities.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-pic">{t('ticket.pic')}</Label>
            <select id="r-pic" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.pic_id} onChange={(e) => set('pic_id', e.target.value)}>
              <option value="">{t('common.all')}</option>
              {master.users.map((u: any) => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-search">{t('common.search')}</Label>
            <Input id="r-search" value={filters.search} onChange={(e) => set('search', e.target.value)} placeholder="Ticket / deskripsi" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-group">{t('report.group')}</Label>
            <select id="r-group" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filters.group} onChange={(e) => set('group', e.target.value)}>
              {GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
            </select>
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => run(filters)} disabled={busy}>{busy ? '...' : t('common.filter')}</Button>
          <Button variant="outline" onClick={() => { const f = { ...filters, from: '', to: '', warehouse_id: '', area_id: '', task_type_id: '', status_id: '', priority_id: '', pic_id: '', search: '' }; setFilters(f); run(f); }}>
            {t('report.reset')}
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      {totals && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('dash.total')}</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.total_tickets}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('dash.done')}</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.done_tickets}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('dash.overdue')}</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.overdue_sla}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('dash.avgTime')}</p>
            <p className="num mt-1 text-2xl font-extrabold">{fmtDur(totals.avg_seconds)}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Productivity Point</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.total_points}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Kepatuhan SLA</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.sla_compliance == null ? '—' : `${totals.sla_compliance}%`}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total Kuantitas</p>
            <p className="num mt-1 text-2xl font-extrabold">{totals.total_quantity}</p>
          </div>
        </div>
      )}

      {/* Grouped summary table */}
      {summary?.rows?.length ? (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">{GROUP_LABEL[summary.group] || 'Grup'}</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Done</th>
                <th className="px-4 py-3 text-right">Overdue SLA</th>
                <th className="px-4 py-3 text-right">Point</th>
                <th className="px-4 py-3 text-right">Kuantitas</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((r: any, i: number) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="px-4 py-2.5 font-medium">{r.group_key}</td>
                  <td className="num px-4 py-2.5 text-right">{r.total_tickets}</td>
                  <td className="num px-4 py-2.5 text-right">{r.done_tickets}</td>
                  <td className="num px-4 py-2.5 text-right">{r.overdue_sla}</td>
                  <td className="num px-4 py-2.5 text-right">{r.total_points}</td>
                  <td className="num px-4 py-2.5 text-right">{r.total_quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Detail table */}
      {detail?.rows?.length ? (
        <div className="panel overflow-x-auto">
          <div className="border-b px-4 py-3 text-sm font-bold">Detail Ticket</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">No. Ticket</th>
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">PIC</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Prioritas</th>
                <th className="px-4 py-3">SLA</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Durasi</th>
                <th className="px-4 py-3 text-right">Point</th>
              </tr>
            </thead>
            <tbody>
              {detail.rows.map((r: any) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="num px-4 py-2.5">{r.ticket_no}</td>
                  <td className="px-4 py-2.5">{r.task_type_name || '—'}</td>
                  <td className="px-4 py-2.5">{r.pic_name || '—'}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={(r.status_name || '').toLowerCase()} /></td>
                  <td className="px-4 py-2.5"><PriorityBadge priority={(r.priority_name || '').toLowerCase()} /></td>
                  <td className="px-4 py-2.5"><SlaBadge overdue={r.sla_status === 'OVERDUE'} /></td>
                  <td className="num px-4 py-2.5 text-right">{r.quantity ?? '—'}</td>
                  <td className="num px-4 py-2.5 text-right">{fmtDur(r.processing_seconds)}</td>
                  <td className="num px-4 py-2.5 text-right">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!summary?.rows?.length && !busy && (
        <p className="text-center text-sm text-muted-foreground">Belum ada data</p>
      )}
      </>)}
    </div>
  );
}
