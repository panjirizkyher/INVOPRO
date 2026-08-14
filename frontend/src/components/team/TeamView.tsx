import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { RoleBadge } from '../Badges';

// Gate G / P-2: User Management — admin creates users (no self-registration),
// assigns roles, activates/deactivates. RBAC enforced server-side (user:manage).
export default function TeamView() {
  const { hasPerm } = useAuth();
  const { t } = useI18n();
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // create-user form state
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    employee_id: '',
    department_id: '',
    role_id: '',
    warehouse_id: '',
  });

  const load = useCallback(async () => {
    try {
      const [u, r, d] = await Promise.all([
        api.listUsers({ perPage: 100 }),
        api.listRoles(),
        api.listMaster('department', { active: 'all' }),
      ]);
      setUsers(Array.isArray(u) ? u : (u as any).data || []);
      setRoles(Array.isArray(r) ? r : (r as any).data || []);
      setDepartments(Array.isArray(d) ? d : (d as any).data || []);
    } catch (e: any) {
      setErr(e?.message || 'Gagal memuat data');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!hasPerm('user:manage')) return <p className="err">Tidak ada akses manajemen user.</p>;
  if (err) return <p className="err">{err}</p>;

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setMsg(null); setBusy(true);
    try {
      await api.createUser({
        full_name: form.full_name,
        email: form.email,
        password: form.password,
        employee_id: form.employee_id || undefined,
        department_id: form.department_id ? Number(form.department_id) : undefined,
        role_id: Number(form.role_id),
        warehouse_id: form.warehouse_id ? Number(form.warehouse_id) : undefined,
      });
      setForm({ full_name: '', email: '', password: '', employee_id: '', department_id: '', role_id: '', warehouse_id: '' });
      setMsg(t('users.created'));
      await load();
    } catch (e2: any) {
      setErr(e2?.message || 'Gagal membuat user');
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (id: number, roleId: number) => {
    setErr(null); setMsg(null);
    try {
      await api.setUserRole(id, roleId);
      setMsg(t('team.roleUpdated'));
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Gagal mengubah role');
    }
  };

  const toggleActive = async (id: number, active: boolean) => {
    setErr(null); setMsg(null);
    try {
      await api.updateUser(id, { is_active: active ? 1 : 0 });
      setMsg('Status user diperbarui');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Gagal mengubah status');
    }
  };

  const roleLabel = (id: number | null | undefined) => {
    const r = roles.find((x) => x.id === id);
    return r ? t(`role.${r.name}`) : String(id ?? '—');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">{t('users.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('users.createHint')}</p>
        </div>
      </header>

      {msg && <p className="text-sm font-medium text-emerald-600">{msg}</p>}
      {err && <p className="text-sm text-destructive">{err}</p>}

      {/* Create user form (matches Lovable reference) */}
      <div className="panel space-y-4 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('users.create')}</h3>
        <form onSubmit={createUser} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="u-name">{t('auth.fullName')}</Label>
            <Input id="u-name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="Nama lengkap" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-email">{t('auth.email')}</Label>
            <Input id="u-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="Email" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-pass">{t('auth.password')}</Label>
            <Input id="u-pass" type="password" value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="Password" minLength={6} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-nik">{t('users.employeeId')}</Label>
            <Input id="u-nik" value={form.employee_id} onChange={(e) => set('employee_id', e.target.value)} placeholder="NIK / Employee ID" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-dept">{t('auth.department')}</Label>
            <select id="u-dept" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.department_id} onChange={(e) => set('department_id', e.target.value)}>
              <option value="">—</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-role">{t('common.role')}</Label>
            <select id="u-role" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.role_id} onChange={(e) => set('role_id', e.target.value)} required>
              <option value="">—</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{t(`role.${r.name}`)}</option>)}
            </select>
          </div>
          <div className="flex items-end sm:col-span-2 lg:col-span-3">
            <Button type="submit" disabled={busy}>{busy ? '...' : t('users.create')}</Button>
          </div>
        </form>
      </div>

      {/* User list (matches Lovable reference) */}
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3">{t('common.profile')}</th>
              <th className="px-4 py-3">{t('users.employeeId')}</th>
              <th className="px-4 py-3">{t('common.role')}</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {(users || []).map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="px-4 py-3">
                  <p className="font-semibold">{u.full_name || u.email}</p>
                  <p className="text-xs text-muted-foreground">{u.email}</p>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{u.employee_id || '—'}</td>
                <td className="px-4 py-3">
                  <RoleBadge role={u.role_name} />
                  <select
                    className="mt-1 h-7 w-36 rounded border border-input bg-background px-1 text-xs"
                    value={u.role_id}
                    onChange={(e) => changeRole(u.id, Number(e.target.value))}
                  >
                    {roles.map((r) => <option key={r.id} value={r.id}>{t(`role.${r.name}`)}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                    {u.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    className="text-xs font-semibold text-accent hover:underline"
                    onClick={() => toggleActive(u.id, !u.is_active)}
                  >
                    {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </td>
              </tr>
            ))}
            {!users.length && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Belum ada data</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
