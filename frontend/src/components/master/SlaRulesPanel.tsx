import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

// P-5: ATURAN SLA — persis reference Lovable.
// Kolom: Jenis Task (nama + kode) | SLA (menit, editable) | Bobot Poin (editable)
// Tombol Simpan per baris (ikon floppy). Semua tersimpan server-side.
export default function SlaRulesPanel() {
  const { t } = useI18n();
  const [taskSla, setTaskSla] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [savingSla, setSavingSla] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [tt, sla] = await Promise.all([
        api.listMaster('task_type', { perPage: 200, active: 'all' }),
        api.listMaster('sla', { perPage: 200, active: 'all' }),
      ]);
      const tasks = Array.isArray(tt) ? tt : tt?.data || [];
      const slaRows = Array.isArray(sla) ? sla : sla?.data || [];
      // join sla_config onto task types
      const joined = tasks.map((x: any) => {
        const sl = slaRows.find((r: any) => Number(r.task_type_id) === Number(x.id));
        return { ...x, sla_minutes: sl?.minutes ?? null, sla_id: sl?.id ?? null };
      });
      setTaskSla(joined);
    } catch (e: any) {
      setErr(e?.message || 'Gagal memuat aturan SLA');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveRow = async (id: number, minutes: string, weight: string) => {
    setErr(null); setMsg(null); setSavingSla(id);
    try {
      await api.updateMaster('task_type', id, { default_weight: Number(weight) || 0 });
      const slId = taskSla.find((x: any) => x.id === id)?.sla_id;
      if (slId) {
        await api.updateMaster('sla', slId, { minutes: Number(minutes) || 0 });
      } else {
        await api.createMaster('sla', { task_type_id: id, minutes: Number(minutes) || 0 });
      }
      setMsg(t('common.saved'));
      setTimeout(() => setMsg(null), 2500);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Gagal menyimpan aturan SLA');
    } finally {
      setSavingSla(null);
    }
  };

  return (
    <div className="panel overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('master.slaRules')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('master.slaRulesHint')}</p>
        </div>
      </div>
      {err && <p className="px-5 pt-3 text-sm text-destructive">{err}</p>}
      {msg && <p className="px-5 pt-3 text-sm font-medium text-emerald-600">{msg}</p>}
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="px-5 py-3 font-semibold">{t('ticket.taskType')}</th>
            <th className="px-5 py-3 font-semibold">SLA (menit)</th>
            <th className="px-5 py-3 font-semibold">{t('master.points')}</th>
            <th className="px-5 py-3 font-semibold" />
          </tr>
        </thead>
        <tbody>
          {taskSla.map((x: any) => (
            <SlaRuleRow key={x.id} row={x} saving={savingSla === x.id} onSave={saveRow} />
          ))}
          {taskSla.length === 0 && (
            <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">{t('dash.noData')}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function SlaRuleRow({ row, saving, onSave }: { row: any; saving: boolean; onSave: (id: number, minutes: string, weight: string) => void }) {
  const [minutes, setMinutes] = useState(String(row.sla_minutes ?? ''));
  const [weight, setWeight] = useState(String(row.default_weight ?? 1));
  useEffect(() => {
    setMinutes(String(row.sla_minutes ?? ''));
    setWeight(String(row.default_weight ?? 1));
  }, [row.id, row.sla_minutes, row.default_weight]);

  return (
    <tr className="border-b last:border-0">
      <td className="px-5 py-2.5">
        <p className="font-medium">{row.name}</p>
        {row.code && <p className="font-mono text-[11px] text-muted-foreground">{String(row.code).toLowerCase()}</p>}
      </td>
      <td className="px-5 py-2.5">
        <Input className="w-28 text-center" type="number" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </td>
      <td className="px-5 py-2.5">
        <Input className="w-20 text-center" type="number" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} />
      </td>
      <td className="px-5 py-2.5 text-right">
        <Button size="sm" variant="outline" disabled={saving} onClick={() => onSave(row.id, minutes, weight)}>
          <Save className="mr-1 size-3.5" /> {saving ? '...' : 'Simpan'}
        </Button>
      </td>
    </tr>
  );
}
