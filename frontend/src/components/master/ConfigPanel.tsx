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
  // KPI targets (dari kpi_rules — target poin/completion/SLA/waktu/dll)
  const [targets, setTargets] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s || {});
      // load current target values from active KPI rules
      const rules = await api.listKpiRules();
      const t: Record<string, string> = {};
      for (const m of ['PRODUCTIVITY_POINTS', 'COMPLETION_RATE', 'SLA_ACHIEVEMENT', 'AVERAGE_COMPLETION_TIME', 'COMPLETED_TASKS', 'QUANTITY_COMPLETED']) {
        const r = (rules || []).filter((x: any) => x.metric === m && Number(x.is_active) === 1).sort((a: any, b: any) => (a.id < b.id ? 1 : -1))[0];
        if (r && r.target_value != null) t[m] = String(r.target_value);
      }
      setTargets(t);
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
        'sla.start_mode': settings['sla.start_mode'] || 'created',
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

  const saveTargets = async () => {
    setErr(null); setMsg(null); setBusy(true);
    try {
      const body: Record<string, number> = {};
      for (const m of Object.keys(targets)) {
        const v = Number(targets[m]);
        if (Number.isFinite(v) && v > 0) body[m] = v;
      }
      await api.updateKpiTargets(body);
      setMsg('Target KPI disimpan.');
      setTimeout(() => setMsg(null), 2500);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Gagal menyimpan target KPI');
    } finally { setBusy(false); }
  };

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

      {/* 1b. TARGET KPI */}
      <div className="panel space-y-4 p-5">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Target KPI</h3>
          <p className="text-xs text-muted-foreground">Target yang ditampilkan di Dashboard &amp; Produktivitas (per periode bulanan, berlaku semua user)</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="tg-pts">Poin Produktivitas</Label>
            <Input id="tg-pts" type="number" step="any" value={targets.PRODUCTIVITY_POINTS ?? ''} onChange={(e) => setTargets((p) => ({ ...p, PRODUCTIVITY_POINTS: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-cr">Completion Rate (%)</Label>
            <Input id="tg-cr" type="number" step="any" value={targets.COMPLETION_RATE ?? ''} onChange={(e) => setTargets((p) => ({ ...p, COMPLETION_RATE: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-sla">SLA Achievement (%)</Label>
            <Input id="tg-sla" type="number" step="any" value={targets.SLA_ACHIEVEMENT ?? ''} onChange={(e) => setTargets((p) => ({ ...p, SLA_ACHIEVEMENT: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-time">Rata-rata Waktu (detik)</Label>
            <Input id="tg-time" type="number" step="any" value={targets.AVERAGE_COMPLETION_TIME ?? ''} onChange={(e) => setTargets((p) => ({ ...p, AVERAGE_COMPLETION_TIME: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-done">Completed Tasks</Label>
            <Input id="tg-done" type="number" step="any" value={targets.COMPLETED_TASKS ?? ''} onChange={(e) => setTargets((p) => ({ ...p, COMPLETED_TASKS: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-qty">Quantity</Label>
            <Input id="tg-qty" type="number" step="any" value={targets.QUANTITY_COMPLETED ?? ''} onChange={(e) => setTargets((p) => ({ ...p, QUANTITY_COMPLETED: e.target.value }))} />
          </div>
        </div>
        <Button onClick={saveTargets} disabled={busy}>{busy ? '...' : t('common.save')}</Button>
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

        {/* MODE SLA — kapan hitungan SLA dimulai (Panji) */}
        <div className="space-y-2 rounded-md border border-border bg-muted/20 p-4">
          <p className="text-sm font-semibold">Waktu SLA Mulai Dihitung</p>
          <p className="text-[11px] text-muted-foreground">
            Pilih kapan hitungan SLA dimulai. Berlaku untuk semua ticket baru.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setS('sla.start_mode', 'created')}
              className={`rounded-lg border px-3 py-2 text-left text-xs ${(settings['sla.start_mode'] || 'created') === 'created' ? 'border-primary bg-primary/10 font-semibold' : 'border-border bg-background hover:bg-muted'}`}
            >
              <b>Saat Ticket Dibuat</b>
              <br />
              <span className="text-muted-foreground">Hitungan mulai saat tugas masuk (tugas nganggur ikut dihitung)</span>
            </button>
            <button
              type="button"
              onClick={() => setS('sla.start_mode', 'claimed')}
              className={`rounded-lg border px-3 py-2 text-left text-xs ${(settings['sla.start_mode'] || 'created') === 'claimed' ? 'border-primary bg-primary/10 font-semibold' : 'border-border bg-background hover:bg-muted'}`}
            >
              <b>Saat Di-Claim</b>
              <br />
              <span className="text-muted-foreground">Hitungan mulai saat staff mengambil tugas</span>
            </button>
          </div>
        </div>

        <Button onClick={saveKpi} disabled={busy}>{busy ? '...' : t('common.save')}</Button>
      </div>

      {/* 3. ATURAN SLA per task type */}
      <SlaRulesPanel />
    </div>
  );
}
