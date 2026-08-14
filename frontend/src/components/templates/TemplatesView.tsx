import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

type Template = {
  id: number; code: string; name: string; description?: string;
  source_shape: string; source_type: string; is_active?: number;
};

// Gate H: Templates are dynamic. The UI is DATA-DRIVEN — no per-template page,
// no hardcoded 'PICKBIN'/'CYCLE_COUNT' branching in the frontend.
// Import flow (PRD §K): pilih template → upload Excel → preview (normalized +
// errors) → confirm process → result summary (rows/valid/invalid/processed/
// skipped/tickets/transactions/points).
export default function TemplatesView() {
  const { hasPerm } = useAuth();
  const { t } = useI18n();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    code: '', name: '', source_shape: 'TRANSACTIONAL', source_type: 'EXCEL_IMPORT',
    sheet_name: 'Sheet1', mappings: '[{"from":"NIK","to":"employee_identifier","transform":"employee"},{"from":"Qty","to":"quantity","transform":"number"}]',
    validations: '[{"type":"REQUIRED","target":"employee_identifier"},{"type":"EMPLOYEE_EXISTS","target":"employee_identifier"}]',
  });
  const [sel, setSel] = useState<Template | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [processResult, setProcessResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try { setTemplates(await api.listTemplates()); } catch (e: any) { setErr(e?.message); }
  }
  useEffect(() => { load(); }, []);

  async function create() {
    try {
      const tp = await api.createTemplate({
        code: form.code, name: form.name,
        source_shape: form.source_shape, source_type: form.source_type,
        sheet_name: form.sheet_name,
        config_json: { ticket_description: `Task dari template ${form.code}`, priority_id: 2 },
      });
      await api.setTemplateMappings(tp.id, JSON.parse(form.mappings));
      await api.setTemplateValidations(tp.id, JSON.parse(form.validations));
      setShowCreate(false); await load();
    } catch (e: any) { setErr(e?.message); }
  }

  async function doPreview() {
    if (!sel || !file) return;
    setErr(null); setPreview(null); setProcessResult(null); setBusy(true);
    try {
      setPreview(await api.previewTemplate(sel.id, file));
    } catch (e: any) { setErr(e?.message); } finally { setBusy(false); }
  }

  async function doProcess() {
    if (!sel || !file) return;
    setErr(null); setBusy(true);
    try {
      setProcessResult(await api.processTemplate(sel.id, file));
      setPreview(null);
    } catch (e: any) { setErr(e?.message); } finally { setBusy(false); }
  }

  if (!hasPerm('template:view')) return <p className="err">Tidak ada akses template.</p>;
  if (err) return <p className="err">{err}</p>;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">Templates</h2>
          <p className="text-sm text-muted-foreground">Konfigurasi template laporan operasional (data-driven)</p>
        </div>
        {hasPerm('template:create') && <Button onClick={() => setShowCreate(true)}>New Template</Button>}
      </header>

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3 font-semibold">Code</th>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Shape</th>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Active</th>
              <th className="px-4 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {templates.map((tp) => (
              <tr key={tp.id} className="border-b last:border-0">
                <td className="px-4 py-2.5 font-mono text-xs font-semibold text-accent">{tp.code}</td>
                <td className="px-4 py-2.5">{tp.name}</td>
                <td className="px-4 py-2.5"><span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tp.source_shape}</span></td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{tp.source_type}</td>
                <td className="px-4 py-2.5">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tp.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                    {tp.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="sm" variant="outline" onClick={() => { setSel(tp); setPreview(null); setProcessResult(null); setFile(null); }}>Select</Button>
                </td>
              </tr>
            ))}
            {templates.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">{t('dash.noData')}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="panel space-y-4 p-5">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">New Template (config only)</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="t-code">Code</Label>
              <Input id="t-code" placeholder="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="t-name">Name</Label>
              <Input id="t-name" placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="t-shape">Shape</Label>
              <select id="t-shape" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.source_shape} onChange={(e) => setForm({ ...form, source_shape: e.target.value })}>
                <option>TRANSACTIONAL</option><option>TASK_GENERATION</option><option>AGGREGATED</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="t-source">Source</Label>
              <select id="t-source" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.source_type} onChange={(e) => setForm({ ...form, source_type: e.target.value })}>
                <option>EXCEL_IMPORT</option><option>DAILY_REPORT</option><option>TICKET</option>
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="t-map">Mappings (JSON)</Label>
              <textarea id="t-map" rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs" value={form.mappings} onChange={(e) => setForm({ ...form, mappings: e.target.value })} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="t-val">Validations (JSON)</Label>
              <textarea id="t-val" rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs" value={form.validations} onChange={(e) => setForm({ ...form, validations: e.target.value })} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={create}>Create</Button>
            <Button variant="outline" onClick={() => setShowCreate(false)}>{t('common.cancel')}</Button>
          </div>
        </div>
      )}

      {sel && (
        <div className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Import: {sel.code}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{sel.name} · {sel.source_shape}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => { setSel(null); setPreview(null); setProcessResult(null); setFile(null); }}>Tutup</Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input type="file" className="max-w-md" onChange={(e) => { setFile(e.target.files?.[0] || null); setPreview(null); setProcessResult(null); }} />
            <Button variant="outline" onClick={doPreview} disabled={!file || busy}>{busy ? '...' : 'Preview'}</Button>
            <Button onClick={doProcess} disabled={!file || busy || !preview}>{busy ? '...' : 'Confirm & Process'}</Button>
          </div>

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Stat label="Total rows" value={preview.totalRows} />
                <Stat label="Valid" value={preview.valid} tone="emerald" />
                <Stat label="Invalid" value={preview.invalid} tone={preview.invalid > 0 ? 'rose' : undefined} />
              </div>
              {preview.rows?.length > 0 && (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/50 text-left uppercase tracking-wider text-muted-foreground">
                        {Object.keys(preview.rows[0]).filter((k) => k !== 'metrics').slice(0, 8).map((k) => <th key={k} className="px-3 py-2 font-semibold">{k}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.slice(0, 8).map((r: any, i: number) => (
                        <tr key={i} className="border-b last:border-0">
                          {Object.keys(preview.rows[0]).filter((k) => k !== 'metrics').slice(0, 8).map((k) => (
                            <td key={k} className="max-w-[160px] truncate px-3 py-1.5">{String(r[k] ?? '—')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {preview.rows.length > 8 && <p className="px-3 py-2 text-[11px] text-muted-foreground">+ {preview.rows.length - 8} baris lainnya…</p>}
                </div>
              )}
              {preview.errors?.length > 0 && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-rose-600">Errors</p>
                  {preview.errors.slice(0, 5).map((e: any, i: number) => (
                    <p key={i} className="text-[11px] text-rose-700">row {e.row}: {Array.isArray(e.errors) ? e.errors.join('; ') : e.errors}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {processResult && (
            <ResultSummary r={processResult} />
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  const c = tone === 'emerald' ? 'text-emerald-600' : tone === 'rose' ? 'text-rose-600' : 'text-foreground';
  return (
    <div className="rounded-md border bg-muted/40 px-3 py-1.5">
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}: </span>
      <span className={`font-bold ${c}`}>{value}</span>
    </div>
  );
}

function ResultSummary({ r }: { r: any }) {
  const points = (r.produced || []).filter((p: any) => p.points != null).reduce((s: number, p: any) => s + Number(p.points), 0);
  const tickets = (r.produced || []).filter((p: any) => p.ticketId).length;
  const errCount = Array.isArray(r.errors) ? r.errors.length : 0;
  const skipCount = Array.isArray(r.skipped) ? r.skipped.length : 0;
  // breakdown per skip reason (filtered vs duplicate vs ticket_exists)
  const reasons: Record<string, number> = {};
  for (const s of r.skipped || []) reasons[s.reason || 'other'] = (reasons[s.reason || 'other'] || 0) + 1;
  const existingTickets = reasons.ticket_exists || 0;
  return (
    <div className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50/60 p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Hasil Proses</p>
      <div className="flex flex-wrap gap-2 text-xs">
        <Stat label="Processed" value={r.processed ?? 0} tone="emerald" />
        <Stat label="Tickets dibuat" value={tickets} />
        <Stat label="Tiket sudah ada" value={existingTickets} />
        <Stat label="Skipped" value={skipCount} />
        <Stat label="Errors" value={errCount} tone={errCount > 0 ? 'rose' : undefined} />
        <Stat label="Poin" value={points} tone="emerald" />
      </div>
      {existingTickets > 0 && (
        <p className="text-[11px] font-medium text-emerald-700">
          ✅ {existingTickets} ticket sudah dibuat dari import sebelumnya (dedup SOURCE_KEY) — tidak dibuat duplikat. Lihat menu Ticket → Tugas Tersedia.
        </p>
      )}
      {reasons.filtered > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {reasons.filtered} baris difilter (tidak memenuhi kondisi template, mis. Pick bin sudah terisi).
        </p>
      )}
      {r.import_batch_id != null && (
        <p className="text-[11px] text-muted-foreground">Import batch #{r.import_batch_id} — traceable dari KPI → transaction → batch → file</p>
      )}
      {r.errors?.length > 0 && (
        <div className="max-h-40 overflow-auto rounded-md bg-rose-50 p-2 text-[11px] text-rose-700">
          {r.errors.slice(0, 5).map((e: any, i: number) => <p key={i}>row {e.row}: {Array.isArray(e.errors) ? e.errors.join('; ') : e.errors}</p>)}
        </div>
      )}
    </div>
  );
}
