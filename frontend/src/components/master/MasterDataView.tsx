import { useEffect, useState } from 'react';
import api from '../../lib/api';

const RESOURCES = [
  { key: 'bin', label: 'Bin', cols: ['bin_code', 'description', 'rack_id'] },
  { key: 'item', label: 'Item', cols: ['sku', 'name', 'uom', 'description'] },
];

export default function MasterDataView() {
  const [resource, setResource] = useState(RESOURCES[0].key);
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listMaster(resource, { perPage: 200 });
      // backend returns { data, total }; some endpoints return array directly
      setRows(Array.isArray(res) ? res : res.data ?? []);
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource]);

  const remove = async (id: number) => {
    if (!confirm('Hapus baris ini?')) return;
    try {
      await api.deleteMaster(resource, id);
      load();
    } catch (e: any) {
      setError(e?.message || 'Gagal hapus');
    }
  };

  const cols = RESOURCES.find((r) => r.key === resource)!.cols;

  return (
    <section>
      <h2>Master Data</h2>
      <div className="toolbar">
        <select value={resource} onChange={(e) => setResource(e.target.value)}>
          {RESOURCES.map((r) => (
            <option key={r.key} value={r.key}>{r.label}</option>
          ))}
        </select>
        <button onClick={load}>Refresh</button>
      </div>
      {error && <p className="err">{error}</p>}
      {loading ? <p>Memuat...</p> : (
        <table>
          <thead>
            <tr>
              {cols.map((c) => <th key={c}>{c}</th>)}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {cols.map((c) => <td key={c}>{String(row[c] ?? '')}</td>)}
                <td><button className="danger" onClick={() => remove(row.id)}>Hapus</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={cols.length + 1}>Kosong</td></tr>}
          </tbody>
        </table>
      )}
    </section>
  );
}
