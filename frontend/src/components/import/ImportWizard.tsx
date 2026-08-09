import { useState } from 'react';
import api from '../../lib/api';

const MODULES = [
  { key: 'bin', label: 'Bin' },
  { key: 'item', label: 'Item' },
  { key: 'daily-report', label: 'Daily Report' },
  { key: 'cycle-count', label: 'Cycle Count' },
];

interface Preview {
  jobId: number;
  total: number;
  valid: number;
  invalid: number;
  errors: { row: number; field: string; message: string }[];
}

export default function ImportWizard() {
  const [module, setModule] = useState(MODULES[0].key);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async () => {
    if (!file) return setError('Pilih file .xlsx dulu');
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const p = await api.importPreview(module, file);
      setPreview(p);
    } catch (e: any) {
      setError(e?.message || 'Preview gagal');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.importConfirm(module, preview.jobId);
      setMsg(`Berhasil import ${r.imported} baris.`);
      setPreview(null);
      setFile(null);
    } catch (e: any) {
      setError(e?.message || 'Confirm gagal');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Import Excel</h2>
      <div className="toolbar">
        <select value={module} onChange={(e) => setModule(e.target.value)}>
          {MODULES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button onClick={upload} disabled={busy}>Preview</button>
      </div>
      {error && <p className="err">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      {preview && (
        <div className="preview">
          <p>Total: {preview.total} | Valid: {preview.valid} | Invalid: {preview.invalid}</p>
          {preview.errors.length > 0 && (
            <ul>
              {preview.errors.map((e, i) => (
                <li key={i}>Baris {e.row} [{e.field}]: {e.message}</li>
              ))}
            </ul>
          )}
          <button className="primary" onClick={confirm} disabled={busy || preview.invalid > 0}>
            Confirm Import
          </button>
          {preview.invalid > 0 && <p className="err">Perbaiki baris invalid dulu sebelum confirm.</p>}
        </div>
      )}
    </section>
  );
}
