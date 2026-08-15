import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, X, Check } from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../ui/button';

/** Human label dari code permission, contoh: master:warehouse:view -> "View Warehouse" */
function permLabel(code: string): string {
  const parts = code.split(':');
  const action = parts[parts.length - 1] || '';
  const resource = parts.slice(0, -1).join(' ');
  const actionLabel: Record<string, string> = {
    view: 'View', create: 'Create', update: 'Update', delete: 'Delete',
    manage: 'Manage', configure: 'Configure', export: 'Export',
    claim: 'Claim', complete: 'Complete', comment: 'Comment', assign: 'Assign',
    upload: 'Upload', view_all: 'View All', view_own: 'View Own', view_team: 'View Team',
  };
  const a = actionLabel[action] || action;
  const r = resource
    .replace(/_/g, ' ')
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return `${a} ${r}`.trim();
}

function groupCode(code: string): string {
  const parts = code.split(':');
  return parts[0] + (parts[1] ? ':' + parts[1] : '');
}

export default function PermissionMatrixModal({
  userId, userName, userEmail, userNik, userRole, onClose, onSaved,
}: {
  userId: number;
  userName: string;
  userEmail: string;
  userNik?: string | null;
  userRole?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [all, setAll] = useState<{ id: number; code: string }[]>([]);
  const [rolePerms, setRolePerms] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getUserPermissions(userId).then((d: any) => {
      setAll(d.all || []);
      setRolePerms(d.role_permissions || []);
      setOverrides(d.overrides || {});
    }).catch((e: any) => setErr(e?.message || 'Gagal memuat permission'));
  }, [userId]);

  const activeSet = useMemo(() => {
    const s = new Set(rolePerms);
    for (const [pid, granted] of Object.entries(overrides)) {
      const perm = all.find((p) => String(p.id) === pid);
      if (!perm) continue;
      if (granted) s.add(perm.code);
      else s.delete(perm.code);
    }
    return s;
  }, [rolePerms, overrides, all]);

  const activeCount = activeSet.size;

  // toggle: klik card -> override kebalikan dari status aktif saat ini
  const toggle = (pid: number) => {
    const perm = all.find((p) => p.id === pid);
    if (!perm) return;
    const currentlyActive = activeSet.has(perm.code);
    setOverrides((ov) => ({ ...ov, [String(pid)]: !currentlyActive }));
  };

  const save = async () => {
    setSaving(true); setErr(null); setMsg(null);
    try {
      await api.setUserPermissions(userId, overrides);
      setMsg('Permission diperbarui');
      onSaved();
    } catch (e: any) {
      setErr(e?.message || 'Gagal menyimpan permission');
    } finally {
      setSaving(false);
    }
  };

  const groups = useMemo(() => {
    const g: Record<string, { id: number; code: string }[]> = {};
    for (const p of all) {
      const k = groupCode(p.code);
      (g[k] ||= []).push(p);
    }
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  }, [all]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-full bg-amber-400/20 text-amber-400">
              <ShieldCheck className="size-5" />
            </div>
            <h3 className="text-base font-bold">Granular Permission Matrix — {userName}</h3>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Tutup">
            <X className="size-5" />
          </button>
        </div>

        {/* User info bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 px-5 py-3">
          <div className="text-sm">
            <p className="font-semibold">{userName} <span className="text-muted-foreground">({userEmail})</span></p>
            <p className="text-xs text-muted-foreground">
              NIK: {userNik || '—'} · Role: {userRole || '—'}
            </p>
          </div>
          <span className="rounded-full bg-teal-500/15 px-3 py-1 text-xs font-bold text-teal-500">
            {activeCount} Active Rights
          </span>
        </div>

        {err && <p className="border-b border-border px-5 py-2 text-sm text-destructive">{err}</p>}
        {msg && <p className="border-b border-border px-5 py-2 text-sm text-emerald-600">{msg}</p>}

        {/* Permission grid */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {groups.map(([group, perms]) => (
            <div key={group}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{group}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {perms.map((p) => {
                  const active = activeSet.has(p.code);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggle(p.id)}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active ? 'border-amber-400/40 bg-amber-400/5' : 'border-border bg-muted/30 hover:bg-muted/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{permLabel(p.code)}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">{p.code}</p>
                      </div>
                      <div
                        className={`flex size-7 shrink-0 items-center justify-center rounded-md ${
                          active ? 'bg-amber-400 text-black' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Check className="size-4" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-5 py-3">
          <Button variant="outline" onClick={onClose}>Batal</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan Permission'}</Button>
        </div>
      </div>
    </div>
  );
}
