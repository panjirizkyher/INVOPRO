import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Loader2, X, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import { formatWIB } from '../../lib/format';
import api from '../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { StatusBadge, PriorityBadge, SlaBadge } from '../Badges';
import { cn } from '@/lib/utils';

type Tab = 'all' | 'available' | 'mine' | 'done';
// warehouse_user (tanpa ticket:claim) tidak melihat Tugas Tersedia/Saya —
// hanya Semua + Selesai (Pantau status & hasil kerja staff — Panji)
const FULL_TABS: Tab[] = ['all', 'available', 'mine', 'done'];
const STATUSES = ['open', 'claimed', 'process', 'done'] as const;
const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
const selectClass =
  'h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-accent';

function CreateTicket({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [areas, setAreas] = useState<any[]>([]);
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);
  const [form, setForm] = useState({
    reporter_name: '',
    warehouse_id: '',
    area_id: '',
    task_type_id: '',
    priority_id: '',
    description: '',
    quantity: '',
    unit: '',
  });
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.listWarehouses().catch(() => []),
      api.listTaskTypes().catch(() => []),
      api.listPriorities().catch(() => []),
    ]).then(([w, tt, p]) => {
      setWarehouses(Array.isArray(w) ? w : []);
      setTaskTypes(Array.isArray(tt) ? tt : []);
      setPriorities(Array.isArray(p) ? p : []);
    });
  }, []);

  useEffect(() => {
    if (form.warehouse_id) {
      api.listAreas(form.warehouse_id).then((a) => setAreas(Array.isArray(a) ? a : [])).catch(() => setAreas([]));
    } else setAreas([]);
  }, [form.warehouse_id]);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setErr(null);
    if (!form.task_type_id || !form.priority_id || !form.warehouse_id || !form.description.trim()) {
      setErr('Jenis task, prioritas, warehouse, dan deskripsi wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const body: any = {
        task_type_id: Number(form.task_type_id),
        priority_id: Number(form.priority_id),
        warehouse_id: Number(form.warehouse_id),
        area_id: form.area_id ? Number(form.area_id) : undefined,
        description: form.description.trim(),
        quantity: form.quantity ? Number(form.quantity) : undefined,
        unit: form.unit || undefined,
      };
      // free-text reporter (optional — pelapor diisi manual)
      if (form.reporter_name.trim()) body.reporter_name = form.reporter_name.trim();
      const res = await api.createTicket(body);
      const id = res?.data?.id ?? res?.id;
      if (id && files.length) {
        await Promise.all(files.map((f) => api.uploadTicketImage(id, f).catch(() => null)));
      }
      onDone();
    } catch (e: any) {
      setErr(e?.message || 'Gagal membuat ticket');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{t('ticket.create')}</h1>
          <p className="mt-1 truncate text-sm text-muted-foreground">{t('ticket.createSub')}</p>
        </div>
        <Button variant="ghost" onClick={onDone}><X className="size-4" /> {t('common.back')}</Button>
      </div>

      <div className="panel space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ct-reporter" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.reporter')}</label>
            <Input
              id="ct-reporter"
              value={form.reporter_name}
              onChange={(e) => set('reporter_name', e.target.value)}
              placeholder="Nama pelapor"
              maxLength={120}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Diisi oleh pelapor (opsional)</p>
          </div>
          <div>
            <label htmlFor="ct-warehouse" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.warehouse')}</label>
            <select id="ct-warehouse" className={selectClass + ' w-full'} value={form.warehouse_id} onChange={(e) => set('warehouse_id', e.target.value)}>
              <option value="">—</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ct-area" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.area')}</label>
            <select id="ct-area" className={selectClass + ' w-full'} value={form.area_id} onChange={(e) => set('area_id', e.target.value)}>
              <option value="">{form.warehouse_id ? '—' : 'Pilih warehouse terlebih dahulu'}</option>
              {(areas || []).map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ct-tasktype" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.taskType')}</label>
            <select id="ct-tasktype" className={selectClass + ' w-full'} value={form.task_type_id} onChange={(e) => set('task_type_id', e.target.value)}>
              <option value="">—</option>
              {(taskTypes || []).map((tt) => <option key={tt.id} value={tt.id}>{tt.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ct-priority" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.priority')}</label>
            <select id="ct-priority" className={selectClass + ' w-full'} value={form.priority_id} onChange={(e) => set('priority_id', e.target.value)}>
              <option value="">—</option>
              {(priorities || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Qty / Unit</label>
            <div className="flex gap-2">
              <Input className="w-24" placeholder="0" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} inputMode="numeric" />
              <Input className="w-24" placeholder="Pcs" value={form.unit} onChange={(e) => set('unit', e.target.value)} />
            </div>
          </div>
        </div>
        <div>
          <label htmlFor="ct-description" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.description')}</label>
          <Textarea id="ct-description" rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('ticket.upload')}</label>
          <input
            type="file"
            accept="image/*,.pdf"
            multiple
            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-primary-foreground"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))}
          />
          {files.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {files.map((f, i) => <span key={i} className="rounded-md bg-muted px-2 py-1 text-xs">{f.name}</span>)}
            </div>
          )}
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onDone}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {t('ticket.create')}</Button>
        </div>
      </div>
    </div>
  );
}

export default function TicketsView({ create = false }: { create?: boolean }) {
  const { t } = useI18n();
  const { hasPerm, user } = useAuth();
  const navigate = (to: string) => { window.location.hash = `#/${to}`; };

  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('wipms.ticketTab') as Tab) || 'all');
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [taskType, setTaskType] = useState('all');
  const [warehouse, setWarehouse] = useState('all');
  const [area, setArea] = useState('all');
  const [pic, setPic] = useState('all');
  const [sla, setSla] = useState('all');
  const [refWarehouses, setRefWarehouses] = useState<any[]>([]);
  const [refAreas, setRefAreas] = useState<any[]>([]);
  const [refTaskTypes, setRefTaskTypes] = useState<any[]>([]);
  const [refUsers, setRefUsers] = useState<any[]>([]);
  const [refPriorities, setRefPriorities] = useState<any[]>([]);

  useEffect(() => { localStorage.removeItem('wipms.ticketTab'); }, []);

  useEffect(() => {
    setLoading(true);
    api.listTickets({ perPage: 200 })
      .then((res) => setTickets(Array.isArray(res) ? res : (res as any).data || []))
      .catch(() => setTickets([]))
      .finally(() => setLoading(false));
    Promise.all([
      api.listWarehouses().catch(() => []),
      api.listAreas().catch(() => []),
      api.listTaskTypes().catch(() => []),
      api.listPriorities().catch(() => []),
      api.listUsers({ perPage: 200 }).catch(() => []),
    ]).then(([w, a, tt, p, u]) => {
      setRefWarehouses(w); setRefAreas(a); setRefTaskTypes(tt); setRefPriorities(p); setRefUsers(u);
    });
  }, []);

  // Auto-refresh periodik — ticket baru langsung muncul tanpa refresh manual (Panji)
  useEffect(() => {
    const iv = setInterval(() => {
      api.listTickets({ perPage: 200 })
        .then((res) => setTickets(Array.isArray(res) ? res : (res as any).data || []))
        .catch(() => { /* jaringan terputus — biarkan data lama */ });
    }, 10_000);
    // refresh instan saat SSE event ticket baru tiba
    const onNew = () => {
      api.listTickets({ perPage: 200 })
        .then((res) => setTickets(Array.isArray(res) ? res : (res as any).data || []))
        .catch(() => {});
    };
    window.addEventListener('invopro:ticket-new', onNew);
    return () => { clearInterval(iv); window.removeEventListener('invopro:ticket-new', onNew); };
  }, []);

  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return tickets.filter((x: any) => {
      if (tab === 'available' && !(x.status_id === 1 && x.pic_id === null)) return false;
      if (tab === 'mine' && x.pic_id !== user?.id) return false;
      if (tab === 'done' && x.status_id !== 4) return false;
      if (status !== 'all' && (x.status_name || '').toLowerCase() !== status) return false;
      if (priority !== 'all' && (x.priority_name || '').toLowerCase() !== priority) return false;
      if (taskType !== 'all' && x.task_type_id !== Number(taskType)) return false;
      if (warehouse !== 'all' && x.warehouse_id !== Number(warehouse)) return false;
      if (area !== 'all' && x.area_id !== Number(area)) return false;
      if (pic !== 'all' && (pic === 'none' ? x.pic_id !== null : x.pic_id !== Number(pic))) return false;
      if (sla === 'overdue' && !x.is_overdue) return false;
      if (sla === 'ontime' && x.is_overdue) return false;
      if (!q) return true;
      return [x.ticket_no, x.description, x.reporter_name, x.custom_task ?? ''].join(' ').toLowerCase().includes(q);
    });
  }, [tickets, text, tab, status, priority, taskType, warehouse, area, pic, sla, user?.id]);

  const claim = async (id: number) => {
    await api.claimTicket(id).catch(() => null);
    const res = await api.listTickets({ perPage: 200 }).catch(() => null);
    if (res) setTickets(Array.isArray(res) ? res : (res as any).data || []);
  };

  // ===== BULK COMPLETE (Panji): centang banyak DIAMBIL -> 1 klik selesaikan =====
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulking, setBulking] = useState(false);
  const [bulkMsg, setBulkMsg] = useState('');
  const canComplete = hasPerm('ticket:complete');
  // tiket yang BISA dipilih utk bulk: status Claimed(2)/Process(3) (bukan Done)
  const bulkEligible = rows.filter((x: any) => [2, 3].includes(Number(x.status_id)));
  const selCount = selected.size;

  const toggleSel = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      const allChecked = bulkEligible.length > 0 && bulkEligible.every((x: any) => next.has(x.id));
      if (allChecked) bulkEligible.forEach((x: any) => next.delete(x.id));
      else bulkEligible.forEach((x: any) => next.add(x.id));
      return next;
    });
  };

  const bulkComplete = async () => {
    if (selected.size === 0) return;
    setBulkMsg('');
    if (!window.confirm(`Selesaikan ${selected.size} tiket terpilih sekaligus?`)) return;
    setBulking(true);
    try {
      const res = await api.bulkCompleteTickets([...selected]);
      const d = res as any;
      const okCount = d?.ok ?? d?.data?.ok ?? 0;
      const failed = d?.failed ?? d?.data?.failed ?? 0;
      // Panji: notif sukses "selesai" tidak perlu ditampilkan — hanya error
      if (failed > 0) {
        setBulkMsg(`${okCount} selesai · ${failed} gagal (bukan milik Anda / bukan DIAMBIL)`);
      } else {
        setBulkMsg('');
      }
      setSelected(new Set());
      const fresh = await api.listTickets({ perPage: 200 }).catch(() => null);
      if (fresh) setTickets(Array.isArray(fresh) ? fresh : (fresh as any).data || []);
    } catch (e: any) {
      setBulkMsg(e?.message || 'Gagal proses bulk');
    } finally {
      setBulking(false);
    }
  };

  if (create) return <CreateTicket onDone={() => navigate('tickets')} />;

  return (
    <div className="space-y-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{t('ticket.list')}</h1>
          <p className="mt-1 truncate text-sm text-muted-foreground">{t('ticket.listSub')}</p>
        </div>
        {hasPerm('ticket:create') && (
          <Button className="shrink-0" onClick={() => navigate('tickets/new')}>
            <Plus className="size-4" /> <span className="hidden sm:inline">{t('nav.newTicket')}</span>
          </Button>
        )}
      </header>

      <div className="flex flex-wrap gap-2">
        {(hasPerm('ticket:claim') ? FULL_TABS : (['all', 'done'] as Tab[])).map((x) => (
          <button
            key={x}
            onClick={() => setTab(x)}
            className={cn(
              'rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors',
              tab === x ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary/40',
            )}
          >
            {t(`tab.${x}`)}
          </button>
        ))}
      </div>

      <div className="panel space-y-3 p-4">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('common.search')} className="pl-9" maxLength={80} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <select className={selectClass + ' w-full'} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">{t('ticket.status')}: {t('common.all')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
          <select className={selectClass + ' w-full'} value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="all">{t('ticket.priority')}: {t('common.all')}</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
          </select>
          <select className={selectClass + ' w-full'} value={taskType} onChange={(e) => setTaskType(e.target.value)}>
            <option value="all">{t('ticket.taskType')}: {t('common.all')}</option>
            {Array.isArray(refTaskTypes) ? refTaskTypes.map((tt: any) => <option key={tt.id} value={tt.id}>{tt.name}</option>) : null}
          </select>
          <select className={selectClass + ' w-full'} value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
            <option value="all">{t('ticket.warehouse')}: {t('common.all')}</option>
            {Array.isArray(refWarehouses) ? refWarehouses.map((w: any) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>) : null}
          </select>
          <select className={selectClass + ' w-full'} value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="all">{t('ticket.area')}: {t('common.all')}</option>
            {Array.isArray(refAreas) ? refAreas.filter((a: any) => warehouse === 'all' || a.warehouse_id === Number(warehouse)).map((a: any) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>) : null}
          </select>
          <select className={selectClass + ' w-full'} value={pic} onChange={(e) => setPic(e.target.value)}>
            <option value="all">{t('ticket.pic')}: {t('common.all')}</option>
            <option value="none">{t('ticket.unassigned')}</option>
            {Array.isArray(refUsers) ? refUsers.map((u: any) => <option key={u.id} value={u.id}>{u.full_name}</option>) : null}
          </select>
          <select className={selectClass + ' w-full'} value={sla} onChange={(e) => setSla(e.target.value)}>
            <option value="all">SLA: {t('common.all')}</option>
            <option value="overdue">{t('ticket.overdue')}</option>
            <option value="ontime">{t('ticket.onTime')}</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" /> {t('common.loading')}</div>
      ) : rows.length === 0 ? (
        <div className="panel p-12 text-center text-sm text-muted-foreground">{t('ticket.empty')}</div>
      ) : (
        <>
          {/* Toolbar bulk complete (Panji): centang -> 1 klik selesaikan */}
          {canComplete && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={bulkEligible.length > 0 && bulkEligible.every((x: any) => selected.has(x.id))} onChange={toggleAllVisible} className="size-4 accent-accent" />
                Pilih semua ({bulkEligible.length} DIAMBIL/Proses)
              </label>
              <Button
                size="sm"
                disabled={selCount === 0 || bulking}
                onClick={bulkComplete}
                className="shrink-0"
              >
                {bulking ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 size-4" />}
                Selesaikan Terpilih ({selCount})
              </Button>
              {bulkMsg && <span className="text-xs font-semibold text-accent">{bulkMsg}</span>}
            </div>
          )}

          <div className="panel hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  {canComplete ? <th className="w-10 px-4 py-3" /> : null}
                  <th className="px-4 py-3 font-semibold">{t('ticket.no')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.taskType')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.area')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.priority')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.status')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.pic')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.sla')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.duration')}</th>
                  <th className="px-4 py-3 font-semibold">{t('ticket.date')}</th>
                  {hasPerm('ticket:claim') ? <th className="px-4 py-3 font-semibold" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((x: any) => (
                  <tr
                    key={x.id}
                    onClick={() => navigate(`tickets/${x.id}`)}
                    className="cursor-pointer transition-colors hover:bg-muted/40"
                  >
                    {canComplete ? (
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected.has(x.id)}
                          onChange={() => toggleSel(x.id)}
                          disabled={![2, 3].includes(Number(x.status_id))}
                          className="size-4 accent-accent disabled:opacity-30"
                          title={[2, 3].includes(Number(x.status_id)) ? 'Centang utk bulk selesaikan' : 'Hanya DIAMBIL/Proses yg bisa dipilih'}
                        />
                      </td>
                    ) : null}
                    <td className="px-4 py-3"><span className="font-mono text-xs font-semibold text-accent">{x.ticket_no}</span></td>
                    <td className="max-w-[220px] px-4 py-3">
                      <p className="truncate font-medium">{x.task_type_name}</p>
                      <p className="truncate text-xs text-muted-foreground">{x.description}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{x.warehouse_name ?? '—'}</td>
                    <td className="px-4 py-3"><PriorityBadge priority={x.priority_name?.toLowerCase()} /></td>
                    <td className="px-4 py-3"><StatusBadge status={x.status_name?.toLowerCase()} /></td>
                    <td className="px-4 py-3 text-xs">{x.pic_name ?? t('ticket.unassigned')}</td>
                    <td className="px-4 py-3"><SlaBadge overdue={!!x.is_overdue} /></td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">{x.processing_seconds ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatWIB(x.created_at)}</td>
                    {hasPerm('ticket:claim') ? (
                      <td className="px-4 py-3">
                        {x.status_id === 1 && x.pic_id === null ? (
                          <Button size="sm" onClick={(e) => { e.stopPropagation(); claim(x.id); }}>{t('ticket.claimAction')}</Button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {rows.map((x: any) => (
              <div
                key={x.id}
                onClick={() => navigate(`tickets/${x.id}`)}
                className="panel cursor-pointer p-4"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-accent">{x.ticket_no}</p>
                    <p className="mt-1 truncate font-semibold">{x.task_type_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{x.warehouse_name ?? '—'} · {x.pic_name ?? t('ticket.unassigned')}</p>
                  </div>
                  <StatusBadge status={x.status_name?.toLowerCase()} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <PriorityBadge priority={x.priority_name?.toLowerCase()} />
                  <SlaBadge overdue={!!x.is_overdue} />
                  <span className="font-mono text-xs text-muted-foreground">{x.processing_seconds ?? '—'}</span>
                </div>
                {hasPerm('ticket:claim') && x.status_id === 1 && x.pic_id === null ? (
                  <Button size="sm" className="mt-3 w-full" onClick={(e) => { e.stopPropagation(); claim(x.id); }}>{t('ticket.claimAction')}</Button>
                ) : null}
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground">{rows.length} {t('common.of')} {tickets.length}</p>
        </>
      )}
    </div>
  );
}
