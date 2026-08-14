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
// no hardcoded 'PICKBIN'/'CYCLE_COUNT' branching in the frontend. New templates
// are created purely via config (mapping / validation / rule) through the API.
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
  const [processResult, setProcessResult] = useState<any>(null);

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
  async function process() {
    if (!sel || !file) return;
    try {
      const r = await api.processTemplate(sel.id, file);
      setProcessResult(r);
    } catch (e: any) { setErr(e?.message); }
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
                  <Button size="sm" variant="outline" onClick={() => setSel(tp)}>Select</Button>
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
        <div className="panel space-y-3 p-5">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Process: {sel.code}</h3>
          <Input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <Button onClick={process} disabled={!file}>Upload &amp; Process</Button>
          {processResult && <pre className="max-h-60 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">{JSON.stringify(processResult, null, 2).slice(0, 500)}</pre>}
        </div>
      )}
    </div>
  );
}
