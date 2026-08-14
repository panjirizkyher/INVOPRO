import { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import SlaRulesPanel from './SlaRulesPanel';

// P-5/P-6: Konfigurasi — KPI config (target/bonus/penalti/jam), SLA per prioritas,
// aturan SLA per task type (menit + bobot poin). Semua tersimpan server-side,
// tampilan mengikuti reference Lovable (3 card).
export default function ConfigPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s || {});
    } catch (e: any) {
      setErr(e?.message || 'Gagal memuat konfigurasi');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const setS = (k: string, v: string) => setSettings((prev) => ({ ...prev, [k]: v }));

  const saveKpi = async () => {
    setErr(null); setMsg(null); setBusy(true);
    try {
      await api.updateSettings({
        'kpi.daily_target': Number(settings['kpi.daily_target']),
        'kpi.on_time_bonus': Number(settings['kpi.on_time_bonus']),
        'kpi.late_penalty': Number(settings['kpi.late_penalty']),
        'kpi.working_hours': Number(settings['kpi.working_hours']),
        'sla.priority.low': Number(settings['sla.priority.low']),
        'sla.priority.medium': Number(settings['sla.priority.medium']),
        'sla.priority.high': Number(settings['sla.priority.high']),
        'sla.priority.critical': Number(settings['sla.priority.critical']),
      });
      setMsg(t('common.saved'));
      setTimeout(() => setMsg(null), 2500);
    } catch (e: any) {
      setErr(e?.message || 'Gagal menyimpan');
    } finally {
      setBusy(false);
    }
  };

  const num = (k: string) => settings[k] ?? '';

  return (
    <div className="space-y-6">
      {err && <p className="text-sm text-destructive">{err}</p>}
      {msg && <p className="text-sm font-medium text-emerald-600">{msg}</p>}

      {/* 1. KONFIGURASI KPI */}
      <div className="panel space-y-4 p-5">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('kpi.config')}</h3>
          <p className="text-xs text-muted-foreground">{t('kpi.configHint')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="k-daily">{t('kpi.dailyTarget')}</Label>
            <Input id="k-daily" type="number" step="any" value={num('kpi.daily_target')} onChange={(e) => setS('kpi.daily_target', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="k-bonus">{t('kpi.onTimeBonus')}</Label>
            <Input id="k-bonus" type="number" step="any" value={num('kpi.on_time_bonus')} onChange={(e) => setS('kpi.on_time_bonus', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="k-penalty">{t('kpi.latePenalty')}</Label>
            <Input id="k-penalty" type="number" step="any" value={num('kpi.late_penalty')} onChange={(e) => setS('kpi.late_penalty', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="k-hours">{t('kpi.workingHours')}</Label>
            <Input id="k-hours" type="number" step="any" value={num('kpi.working_hours')} onChange={(e) => setS('kpi.working_hours', e.target.value)} />
          </div>
        </div>
        <Button onClick={saveKpi} disabled={busy}>{busy ? '...' : t('common.save')}</Button>
      </div>

      {/* 2. SLA PER PRIORITAS */}
      <div className="panel space-y-4 p-5">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('master.slaPriority')}</h3>
          <p className="text-xs text-muted-foreground">{t('master.slaPriorityHint')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-low">{t('priority.low')}</Label>
            <Input id="s-low" type="number" value={num('sla.priority.low')} onChange={(e) => setS('sla.priority.low', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-medium">{t('priority.medium')}</Label>
            <Input id="s-medium" type="number" value={num('sla.priority.medium')} onChange={(e) => setS('sla.priority.medium', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-high">{t('priority.high')}</Label>
            <Input id="s-high" type="number" value={num('sla.priority.high')} onChange={(e) => setS('sla.priority.high', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-critical">{t('priority.critical')}</Label>
            <Input id="s-critical" type="number" value={num('sla.priority.critical')} onChange={(e) => setS('sla.priority.critical', e.target.value)} />
          </div>
        </div>
        <Button onClick={saveKpi} disabled={busy}>{busy ? '...' : t('common.save')}</Button>
      </div>

      {/* 3. ATURAN SLA per task type */}
      <SlaRulesPanel />
    </div>
  );
}
