import api, { getToken } from '../../lib/api';

const ENTITIES = [
  { key: 'bin', label: 'Bin' },
  { key: 'item', label: 'Item' },
  { key: 'daily-report', label: 'Daily Report' },
  { key: 'cycle-count', label: 'Cycle Count' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'productivity', label: 'Productivity' },
  { key: 'kpi', label: 'KPI' },
  { key: 'dashboard', label: 'Dashboard' },
];

export default function ExportButtons() {
  const download = (key: string) => {
    const url = api.exportUrl(key);
    const token = getToken();
    // open in new tab with auth header via fetch + blob (Authorization header can't be set on <a download>)
    fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => {
        if (!r.ok) throw new Error(`Export gagal: ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${key}.xlsx`;
        a.click();
        URL.revokeObjectURL(a.href);
      })
      .catch((e) => alert(e.message));
  };

  return (
    <section>
      <h2>Export Excel</h2>
      <div className="export-grid">
        {ENTITIES.map((e) => (
          <button key={e.key} onClick={() => download(e.key)}>{e.label}</button>
        ))}
      </div>
    </section>
  );
}
