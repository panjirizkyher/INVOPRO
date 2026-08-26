import { useEffect, useMemo, useState } from 'react';
import { Upload, RefreshCw, LineChart as LineChartIcon } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import api from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/button';

/** Daily Report Inventory (Panji): upload file matrix -> dashboard rangkuman. */
const fmt = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return '—';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n);
};
const fmtPct = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return '—';
  if (n >= 0 && n <= 1.5) return (n * 100).toFixed(2) + '%';
  return fmt(n);
};

const KEY_METRICS = ['SOH Value DC 320', 'Qty By qty', 'Throughput By Value', 'Cycle Count', 'Total Putaway', 'Accuracy Putaway', 'Accuracy Letdown', 'Accuracy PickBin (Phisically vs System)'];

export default function DailyInventoryPanel() {
  const { user } = useAuth();
  const [data, setData] = useState<any>({ upload: null, metrics: [] });
  const [uploads, setUploads] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [selMetric, setSelMetric] = useState<string>('');

  const load = async () => {
    const [d, u] = await Promise.all([
      api.dailyInventoryDashboard().catch(() => ({ upload: null, metrics: [] })),
      api.dailyInventoryUploads().catch(() => []),
    ]);
    setData(d);
    setUploads(Array.isArray(u) ? u : []);
    setSelMetric((prev) => prev || (d.metrics && d.metrics[0]?.metric) || '');
  };

  useEffect(() => { load(); }, []);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = (e.target as HTMLFormElement).querySelector('input[type="file"]') as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) { setErr('Pilih file Excel dulu.'); return; }
    setBusy(true); setErr(null); setMsg(null);
    try {
      const res: any = await api.dailyInventoryUpload(file);
      setMsg(res?.data?.skipped
        ? 'File sudah pernah diupload (duplikat di-skip).'
        : `✅ ${res?.data?.metric_count ?? 0} metrik · ${res?.data?.values ?? 0} nilai tersimpan!`);
      await load();
      input.value = '';
    } catch (e2: any) {
      setErr(e2?.message || 'Gagal upload');
    } finally {
      setBusy(false);
    }
  };

  const metrics = data.metrics || [];
  const chartData = useMemo(() => {
    const m = metrics.find((x: any) => x.metric === selMetric);
    if (!m) return [];
    return Object.entries(m.values as Record<string, number>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date: date.slice(5), value }));
  }, [metrics, selMetric]);

  return (
    <div className="space-y-5">
      {/* Upload */}
      <form onSubmit={upload} className="panel space-y-3 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">📤 Upload Daily Report Inventory</h3>
        <p className="text-xs text-muted-foreground">
          Upload file Excel (format matrix: baris = jenis report, kolom = tanggal harian, kolom paling kanan = MTD). Dashboard & KPI otomatis terupdate.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept=".xlsx,.xls" className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-primary-foreground" />
          <Button type="submit" disabled={busy}>
            {busy ? <RefreshCw className="mr-1.5 size-4 animate-spin" /> : <Upload className="mr-1.5 size-4" />}
            Upload & Proses
          </Button>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        {msg && <p className="text-sm font-semibold text-accent">{msg}</p>}
      </form>

      {/* Info upload terakhir */}
      {data.upload && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          <span>File: <b className="text-foreground">{data.upload.file_name}</b></span>
          <span>Periode: <b className="text-foreground">{data.upload.period}</b></span>
          <span>Metrik: <b className="text-foreground">{data.metrics?.length ?? 0}</b></span>
          <span>Uploader: <b className="text-foreground">{data.upload.uploaded_by === user?.id ? 'Anda' : `#${data.upload.uploaded_by}`}</b></span>
          <button type="button" onClick={load} className="ml-auto inline-flex items-center gap-1 font-semibold text-accent hover:underline">
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
      )}

      {!data.upload ? (
        <div className="panel p-12 text-center text-sm text-muted-foreground">Belum ada data — upload file Daily Report Inventory di atas.</div>
      ) : (
        <>
          {/* KPI cards utama */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {KEY_METRICS.map((k) => {
              const m = metrics.find((x: any) => x.metric === k);
              if (!m) return null;
              const isPct = /accuracy|%|accuracy/i.test(k);
              return (
                <div key={k} className="panel p-4">
                  <p className="truncate text-[11px] font-bold uppercase tracking-wide text-muted-foreground" title={k}>{k}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums text-foreground">{isPct ? fmtPct(m.mtd) : fmt(m.mtd)}</p>
                  <p className="text-[10px] text-muted-foreground">MTD · terakhir {m.latest_date ? m.latest_date.slice(5) : '—'} = {fmt(m.latest_value)}</p>
                </div>
              );
            })}
          </div>

          {/* Grafik tren */}
          <div className="panel space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">
                <LineChartIcon className="size-4" /> Tren Harian
              </h3>
              <select
                className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-accent sm:max-w-sm"
                value={selMetric}
                onChange={(e) => setSelMetric(e.target.value)}
              >
                {metrics.map((m: any) => <option key={m.metric} value={m.metric}>{m.metric}</option>)}
              </select>
            </div>
            {chartData.length > 1 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#8884" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={60} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="value" name={selMetric} stroke="#FC5D00" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Data harian belum cukup untuk grafik.</p>
            )}
          </div>

          {/* Tabel semua metrik */}
          <div className="panel overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">#</th>
                  <th className="px-4 py-3 font-semibold">Jenis Report (Description)</th>
                  <th className="px-4 py-3 font-semibold text-right">MTD {data.upload.period}</th>
                  <th className="px-4 py-3 font-semibold text-right">Terakhir</th>
                  <th className="px-4 py-3 font-semibold text-right">Tanggal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {metrics.map((m: any, i: number) => (
                  <tr key={m.metric} className="hover:bg-muted/40">
                    <td className="px-4 py-2 text-muted-foreground">{i + 1}</td>
                    <td className="px-4 py-2 font-medium">{m.metric}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">{fmt(m.mtd)}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">{fmt(m.latest_value)}</td>
                    <td className="px-4 py-2 text-right text-xs text-muted-foreground">{m.latest_date ? m.latest_date.slice(5) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Riwayat upload */}
          {uploads.length > 1 && (
            <div className="panel p-4">
              <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">Riwayat Upload</h3>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {uploads.map((u: any) => (
                  <li key={u.id} className="flex justify-between gap-4">
                    <span>{u.file_name} <span className="text-muted-foreground/60">({u.period})</span></span>
                    <span>{u.metric_count} metrik · {u.created_at}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
