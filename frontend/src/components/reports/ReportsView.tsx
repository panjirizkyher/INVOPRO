import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';

// Gate E: export produces a REAL file from PostgreSQL via the backend.
// Frontend never builds the file — it downloads the backend's response (blob).
const EXPORTS = ['bin', 'item', 'ticket', 'productivity-transaction', 'kpi-dashboard', 'cycle-count', 'daily-report', 'adjustment'];

export default function ReportsView() {
  const { hasPerm } = useAuth();
  const download = async (mod: string) => {
    const url = api.exportUrl(mod);
    const token = (window as any).__tok || localStorage.getItem('wipms_token');
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error(`Export gagal: ${res.status}`);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${mod}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  if (!hasPerm('report:view')) return <p className="err">Tidak ada akses laporan.</p>;
  return (
    <section className="reports">
      <h2>Reports</h2>
      <p className="meta">Export di-generate backend dari PostgreSQL.</p>
      <div className="export-list">
        {EXPORTS.map((m) => (
          <button key={m} onClick={() => download(m)}>Export {m}</button>
        ))}
      </div>
    </section>
  );
}
