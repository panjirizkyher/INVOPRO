import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../lib/api';

// Gate G: Team / Users / Roles — fully API-driven (RBAC still enforced server-side).
export default function TeamView() {
  const { hasPerm } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.listUsers({ perPage: 100 }).then((r) => { if (alive) setUsers(Array.isArray(r) ? r : (r as any).data || []); }).catch((e: any) => { if (alive) setErr(e?.message); });
    return () => { alive = false; };
  }, []);

  if (!hasPerm('user:manage')) return <p className="err">Tidak ada akses manajemen user.</p>;
  if (err) return <p className="err">{err}</p>;
  return (
    <section className="team">
      <h2>Team</h2>
      <table>
        <thead><tr><th>Email</th><th>Role</th><th>Perms</th></tr></thead>
        <tbody>
          {(users || []).map((u) => (
            <tr key={u.id}><td>{u.email}</td><td>{u.role_name || u.role_id}</td><td>{(u.permissions || []).length}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
