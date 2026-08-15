import { useState } from 'react';
import { Database, Trash2, FolderOpen } from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/**
 * Database Management (Panji) — export KPI bulanan lalu hapus data lama dari
 * sistem supaya storage & beban tetap bersih:
 *  1. Hapus Transaksi KPI per periode (period_date from..to). Tickets tetap
 *     (riwayat operasional) — hanya ledger KPI yang dihapus.
 *  2. Hapus File Upload lama (> N hari) — file Excel yang sudah diproses.
 * Semua aksi wajib preview dulu + konfirmasi ketik "HAPUS".
 */
export default function DbManagementPanel() {
  // --- transaksi KPI per periode ---
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [txPreview, setTxPreview] = useState<any>(null);
  const [txConfirm, setTxConfirm] = useState('');
  const [txBusy, setTxBusy] = useState(false);
  const [txMsg, setTxMsg] = useState<string | null>(null);
  const [txErr, setTxErr] = useState<string | null>(null);

  // --- file upload lama ---
  const [days, setDays] = useState('30');
  const [upPreview, setUpPreview] = useState<any>(null);
  const [upConfirm, setUpConfirm] = useState('');
  const [upBusy, setUpBusy] = useState(false);
  const [upMsg, setUpMsg] = useState<string | null>(null);
  const [upErr, setUpErr] = useState<string | null>(null);

  const fmtBytes = (b: number) => (b / 1048576).toFixed(1) + ' MB';

  async function previewTx() {
    setTxErr(null); setTxMsg(null); setTxPreview(null);
    try {
      const r = await api.dbPreview({ scope: 'transactions', from, to });
      setTxPreview(r);
    } catch (e: any) {
      setTxErr(e?.message || 'Gagal preview.');
    }
  }

  async function purgeTx() {
    setTxErr(null); setTxMsg(null); setTxBusy(true);
    try {
      const r = await api.dbPurge({ scope: 'transactions', from, to }, txConfirm.trim());
      setTxMsg(r?.message || 'Selesai.');
      setTxPreview(null); setTxConfirm('');
    } catch (e: any) {
      setTxErr(e?.message || 'Gagal menghapus.');
    } finally {
      setTxBusy(false);
    }
  }

  async function previewUp() {
    setUpErr(null); setUpMsg(null); setUpPreview(null);
    try {
      const r = await api.dbPreview({ scope: 'uploads', olderThanDays: Number(days) });
      setUpPreview(r);
    } catch (e: any) {
      setUpErr(e?.message || 'Gagal preview.');
    }
  }

  async function purgeUp() {
    setUpErr(null); setUpMsg(null); setUpBusy(true);
    try {
      const r = await api.dbPurge({ scope: 'uploads', olderThanDays: Number(days) }, upConfirm.trim());
      setUpMsg(r?.message || 'Selesai.');
      setUpPreview(null); setUpConfirm('');
    } catch (e: any) {
      setUpErr(e?.message || 'Gagal menghapus.');
    } finally {
      setUpBusy(false);
    }
  }

  return (
    <div className="panel space-y-4 border-amber-200 p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-amber-600">
        <Database className="size-4" /> Database Management
      </h3>
      <p className="text-xs text-muted-foreground">
        Setelah laporan KPI bulanan di-<b>export</b> dan disimpan, data lama bisa dihapus dari sistem
        agar storage &amp; beban tetap bersih. Semua aksi butuh <b>preview</b> lalu konfirmasi ketik{' '}
        <b className="font-mono">HAPUS</b>.
      </p>

      {/* 1. Hapus transaksi KPI per periode */}
      <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Trash2 className="size-4 text-amber-500" /> Hapus Transaksi KPI per Periode
        </p>
        <p className="text-[11px] text-muted-foreground">
          Menghapus ledger produktivitas (poin KPI) pada rentang tanggal. Ticket operasional tetap tersimpan sebagai riwayat.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="dm-from">Dari</Label>
            <Input id="dm-from" type="date" className="h-9 w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dm-to">Sampai</Label>
            <Input id="dm-to" type="date" className="h-9 w-40" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button variant="outline" size="sm" onClick={previewTx} disabled={!from || !to}>Preview</Button>
        </div>

        {txPreview && (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50/50 p-3">
            <p className="text-xs font-semibold text-amber-700">
              Akan dihapus: <b>{txPreview.transactions}</b> transaksi · {txPreview.total_points.toLocaleString('id-ID')} poin
              {' '}· {txPreview.import_jobs_in_range} batch import (periode {txPreview.from} s/d {txPreview.to})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-8 w-32 font-mono"
                value={txConfirm}
                onChange={(e) => setTxConfirm(e.target.value)}
                placeholder="HAPUS"
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={txBusy || txConfirm.trim() !== 'HAPUS'}
                onClick={purgeTx}
              >
                {txBusy ? 'Menghapus…' : 'Ya, Hapus Transaksi'}
              </Button>
            </div>
            {txMsg && <p className="text-xs font-medium text-emerald-600">{txMsg}</p>}
            {txErr && <p className="text-xs text-destructive">{txErr}</p>}
          </div>
        )}
      </div>

      {/* 2. Hapus file upload lama */}
      <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <FolderOpen className="size-4 text-amber-500" /> Hapus File Upload Lama
        </p>
        <p className="text-[11px] text-muted-foreground">
          File Excel yang sudah diproses &amp; lebih tua dari jumlah hari yang dipilih akan dihapus dari storage.
          Metadata batch import (riwayat) tetap tersimpan.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="dm-days">Lebih tua dari (hari)</Label>
            <Input id="dm-days" type="number" min={1} className="h-9 w-28" value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
          <Button variant="outline" size="sm" onClick={previewUp}>Preview</Button>
        </div>

        {upPreview && (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50/50 p-3">
            <p className="text-xs font-semibold text-amber-700">
              Akan dihapus: <b>{upPreview.files}</b> file · {fmtBytes(upPreview.total_bytes)} (lebih tua dari {upPreview.olderThanDays} hari)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-8 w-32 font-mono"
                value={upConfirm}
                onChange={(e) => setUpConfirm(e.target.value)}
                placeholder="HAPUS"
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={upBusy || upConfirm.trim() !== 'HAPUS'}
                onClick={purgeUp}
              >
                {upBusy ? 'Menghapus…' : 'Ya, Hapus File'}
              </Button>
            </div>
            {upMsg && <p className="text-xs font-medium text-emerald-600">{upMsg}</p>}
            {upErr && <p className="text-xs text-destructive">{upErr}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
