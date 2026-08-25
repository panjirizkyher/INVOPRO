import { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import ConfigPanel from './ConfigPanel';
import SlaRulesPanel from './SlaRulesPanel';

// P-6/P-2: Master Data — all PRD §44 resources, dynamic columns from data.
// Read-only browsing + create (admin). Deletion is soft (backend).
const RESOURCES = [
  { key: 'warehouse', label: 'Warehouse' },
  { key: 'area', label: 'Area' },
  { key: 'zone', label: 'Zone' },
  { key: 'rack', label: 'Rack' },
  { key: 'bin', label: 'Bin' },
  { key: 'item', label: 'Item' },
  { key: 'task_type', label: 'Jenis Task' },
  { key: 'priority', label: 'Prioritas' },
  { key: 'status', label: 'Status' },
  { key: 'report_type', label: 'Tipe Report' },
  { key: 'department', label: 'Departemen' },
  { key: 'sla', label: 'SLA' },
];

const HIDDEN = ['id', 'deleted_at', 'is_active', 'created_at', 'updated_at'];
const LABEL: Record<string, string> = {
  name: 'Nama', code: 'Kode', description: 'Deskripsi', sku: 'SKU', uom: 'UOM',
  bin_code: 'Kode BIN', warehouse_id: 'Warehouse', area_id: 'Area', zone_id: 'Zone',
  rack_id: 'Rack', task_type_id: 'Jenis Task', minutes: 'Menit', level: 'Level',
  color: 'Warna', category: 'Kategori', default_unit: 'Unit Default', display_order: 'Urutan',
  location: 'Lokasi', requires_quantity: 'Butuh Qty', allows_custom_name: 'Custom Nama',
  order_seq: 'Urutan', department_id: 'Departemen',
};

export default function MasterDataView() {
  const { t } = useI18n();
  const [resource, setResource] = useState('warehouse');
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // inline rename (Panji): edit nama task type / master per baris
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  const load = async () => {
    if (resource === '__config') { setRows([]); setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await api.listMaster(resource, { perPage: 200, active: 'all' });
      setRows(Array.isArray(res) ? res : (res as any)?.data ?? []);
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setRows([]); setShowCreate(false); setForm({});
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource]);

  const cols = useCols(rows);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(form)) {
        if (v === '') continue;
        body[k] = /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
      }
      // task_type (Panji): code otomatis dari nama bila tidak diisi
      if (resource === 'task_type' && !body.code && body.name) {
        body.code = String(body.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      }
      await api.createMaster(resource, body);
      setShowCreate(false); setForm({});
      await load();
    } catch (e2: any) {
      setError(e2?.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  // inline rename (Panji)
  const startEdit = (row: any) => { setEditId(row.id); setEditName(String(row.name ?? '')); };
  const saveEdit = async () => {
    if (editId === null) return;
    const name = editName.trim();
    if (!name) { setEditId(null); return; }
    setSaving(true); setError(null);
    try {
      await api.updateMaster(resource, editId, { name });
      setEditId(null);
      await load();
    } catch (e2: any) {
      setError(e2?.message || 'Gagal rename');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">{t('master.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('master.sub')}</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="h-9 w-48 rounded-md border border-input bg-background px-3 text-sm"
            value={resource}
            onChange={(e) => setResource(e.target.value)}
          >
            <option value="__config">⚙️ Konfigurasi</option>
            {RESOURCES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          <Button variant="outline" onClick={load} disabled={loading}>{loading ? '...' : 'Refresh'}</Button>
          {resource !== '__config' && <Button onClick={() => setShowCreate((v) => !v)}>+ Tambah</Button>}
        </div>
      </header>

      {resource === '__config' ? (
        <ConfigPanel />
      ) : resource === 'sla' ? (
        <SlaRulesPanel />
      ) : (
        <>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {showCreate && (
        <div className="panel space-y-4 p-5">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Tambah {RESOURCES.find((r) => r.key === resource)?.label}</h3>
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cols.map((c) => (
              <div key={c} className="space-y-1">
                <Label htmlFor={`m-${c}`}>{LABEL[c] || c}</Label>
                <Input id={`m-${c}`} value={form[c] || ''} onChange={(e) => setForm((f) => ({ ...f, [c]: e.target.value }))} placeholder={LABEL[c] || c} />
              </div>
            ))}
            {cols.length === 0 && <p className="text-sm text-muted-foreground">Belum ada data untuk menentukan kolom.</p>}
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={saving}>{saving ? '...' : 'Simpan'}</Button>
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>{t('common.cancel')}</Button>
            </div>
          </form>
        </div>
      )}

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3 font-semibold">ID</th>
              {cols.map((c) => <th key={c} className="px-4 py-3 font-semibold">{LABEL[c] || c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="num px-4 py-2.5 text-muted-foreground">{row.id}</td>
                {cols.map((c) => (
                  <td key={c} className="px-4 py-2.5">
                    {c === 'name' && editId === row.id ? (
                      <span className="flex items-center gap-1.5">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditId(null); }}
                          className="h-8 w-48"
                          autoFocus
                        />
                        <Button size="sm" onClick={saveEdit} disabled={saving}>Simpan</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditId(null)}>Batal</Button>
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        {String(row[c] ?? '—')}
                        {c === 'name' && (
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            className="text-xs font-semibold text-accent hover:underline"
                            title="Rename"
                          >
                            ✏️ Rename
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={cols.length + 1} className="px-4 py-10 text-center text-muted-foreground">{t('dash.noData')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
  );
}

/** Derive visible columns from the first row (skip id/audit columns). */
function useCols(rows: any[]): string[] {
  if (!rows.length) return ['name'];
  const first = rows[0];
  return Object.keys(first).filter((k) => !HIDDEN.includes(k));
}
