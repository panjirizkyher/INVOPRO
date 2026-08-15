import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import DbManagementPanel from './DbManagementPanel';
// P-2/P-6: Settings — profile, language, appearance + Reset Data (go-live).
export default function SettingsView() {
  const { user, hasPerm } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetScope, setResetScope] = useState<'transactions' | 'full'>('transactions');
  const [confirmText, setConfirmText] = useState('');
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [resetErr, setResetErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canReset = hasPerm('config:system');

  async function doReset() {
    setResetErr(null); setResetMsg(null); setBusy(true);
    try {
      const r = await api.resetData(resetScope, confirmText.trim());
      setResetMsg(r?.message || 'Reset selesai.');
      setResetOpen(false); setConfirmText('');
      // reset in-memory user session state is kept; data tables are wiped
    } catch (e: any) {
      setResetErr(e?.message || 'Gagal reset data.');
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h2 className="text-xl font-extrabold tracking-tight">{t('settings.title')}</h2>
        <p className="text-sm text-muted-foreground">Profil, bahasa, tampilan, dan administrasi sistem</p>
      </header>

      {/* Profile */}
      <div className="panel space-y-4 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('common.profile')}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">{t('auth.fullName')}</Label>
            <Input id="s-name" value={user?.full_name || ''} disabled />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-email">{t('auth.email')}</Label>
            <Input id="s-email" value={user?.email || ''} disabled />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-role">{t('common.role')}</Label>
            <Input id="s-role" value={user?.role || ''} disabled />
          </div>
        </div>
      </div>

      {/* Language */}
      <div className="panel space-y-3 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('common.language')}</h3>
        <div className="flex items-center gap-2">
          <Button variant={lang === 'id' ? 'default' : 'outline'} size="sm" onClick={() => setLang('id')}>Indonesia</Button>
          <Button variant={lang === 'en' ? 'default' : 'outline'} size="sm" onClick={() => setLang('en')}>English</Button>
        </div>
      </div>

      {/* Appearance */}
      <div className="panel space-y-3 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('settings.appearance')}</h3>
        <div className="flex items-center gap-2">
          <Button variant={theme === 'light' ? 'default' : 'outline'} size="sm" onClick={() => theme === 'dark' && toggle()}>{t('settings.light')}</Button>
          <Button variant={theme === 'dark' ? 'default' : 'outline'} size="sm" onClick={() => theme === 'dark' && toggle()}>{t('settings.dark')}</Button>
        </div>
      </div>

      {/* Database Management — hapus data lama yang sudah di-export (Panji) */}
      {canReset && (
        <DbManagementPanel />
      )}

      {/* Danger zone — Reset Data (go-live) */}
      {canReset && (
        <div className="panel space-y-3 border-rose-200 p-5">
          <h3 className="text-sm font-bold uppercase tracking-wide text-rose-600">Zona Berbahaya — Reset Data</h3>
          <p className="text-xs text-muted-foreground">
            Untuk persiapan <b>Go Live</b>: bersihkan seluruh data uji dan mulai dari nol.
            Konfigurasi (warehouse, area, jenis task, SLA, bobot, template, user, aturan KPI) tetap dipertahankan.
          </p>
          {resetMsg && <p className="text-sm font-medium text-emerald-600">{resetMsg}</p>}
          {resetErr && <p className="text-sm text-destructive">{resetErr}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="destructive" onClick={() => { setResetOpen(true); setResetErr(null); setResetMsg(null); }}>Reset Data…</Button>
          </div>

          {resetOpen && (
            <div className="space-y-3 rounded-md border border-rose-200 bg-rose-50/50 p-4">
              <p className="text-xs font-semibold text-rose-700">Konfirmasi reset data</p>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" checked={resetScope === 'transactions'} onChange={() => setResetScope('transactions')} />
                  <span><b>Transactions</b> — hapus ticket, produktivitas, import, audit. Master &amp; user tetap.</span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" checked={resetScope === 'full'} onChange={() => setResetScope('full')} />
                  <span><b>Full</b> — semua di atas + user non-admin &amp; master data operasional (kembali ke seed).</span>
                </label>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm">Ketik <b className="font-mono">RESET</b> untuk mengonfirmasi</Label>
                <Input id="reset-confirm" className="max-w-xs font-mono" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESET" />
              </div>
              <div className="flex gap-2">
                <Button variant="destructive" disabled={busy || confirmText.trim() !== 'RESET'} onClick={doReset}>
                  {busy ? 'Memproses…' : 'Ya, Reset Data'}
                </Button>
                <Button variant="outline" onClick={() => setResetOpen(false)}>Batal</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
