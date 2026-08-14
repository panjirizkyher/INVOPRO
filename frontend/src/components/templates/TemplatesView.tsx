import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';

type Template = {
  id: number; code: string; name: string; description?: string;
  source_shape: string; source_type: string; is_active?: number;
};

// Gate H: Templates are dynamic. The UI is DATA-DRIVEN — no per-template page,
// no hardcoded 'PICKBIN'/'CYCLE_COUNT' branching in the frontend. New templates
// are created purely via config (mapping / validation / rule) through the API.
export default function TemplatesView() {
  const { hasPerm } = useAuth();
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
      const t = await api.createTemplate({
        code: form.code, name: form.name,
        source_shape: form.source_shape, source_type: form.source_type,
        sheet_name: form.sheet_name,
        config_json: { ticket_description: `Task dari template ${form.code}`, priority_id: 2 },
      });
      await api.setTemplateMappings(t.id, JSON.parse(form.mappings));
      await api.setTemplateValidations(t.id, JSON.parse(form.validations));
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
    <section className="templates">
      <div className="toolbar">
        <h2>Templates</h2>
        {hasPerm('template:create') && <button onClick={() => setShowCreate(true)}>New Template</button>}
      </div>
      <table>
        <thead><tr><th>Code</th><th>Name</th><th>Shape</th><th>Source</th><th>Active</th><th></th></tr></thead>
        <tbody>
          {templates.map((t) => (
            <tr key={t.id}><td>{t.code}</td><td>{t.name}</td><td>{t.source_shape}</td><td>{t.source_type}</td>
              <td>{t.is_active ? 'yes' : 'no'}</td>
              <td><button onClick={() => setSel(t)}>Select</button></td></tr>
          ))}
        </tbody>
      </table>

      {showCreate && (
        <div className="modal">
          <h3>New Template (config only)</h3>
          <input placeholder="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <input placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select value={form.source_shape} onChange={(e) => setForm({ ...form, source_shape: e.target.value })}>
            <option>TRANSACTIONAL</option><option>TASK_GENERATION</option><option>AGGREGATED</option>
          </select>
          <textarea placeholder="mappings (JSON)" value={form.mappings} onChange={(e) => setForm({ ...form, mappings: e.target.value })} />
          <textarea placeholder="validations (JSON)" value={form.validations} onChange={(e) => setForm({ ...form, validations: e.target.value })} />
          <button onClick={create}>Create</button>
          <button onClick={() => setShowCreate(false)}>Cancel</button>
        </div>
      )}

      {sel && (
        <div className="process">
          <h3>Process: {sel.code}</h3>
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <button onClick={process} disabled={!file}>Upload & Process</button>
          {processResult && <pre>{JSON.stringify(processResult, null, 2).slice(0, 500)}</pre>}
        </div>
      )}
    </section>
  );
}
