import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import api, { getToken, setToken, clearToken, setUnauthorizedHandler, type AuthUser } from '../lib/api';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  permissions: string[];
  isAuthenticated: boolean;
  ready: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasPerm: (...codes: string[]) => boolean;
}

const AuthCtx = createContext<AuthState | null>(null);

function decodeToken(t: string): { id: number; email: string; role?: string; permissions?: string[] } | null {
  try {
    const payload = JSON.parse(atob(t.split('.')[1]));
    return payload;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setT] = useState<string | null>(() => getToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  // force logout on 401 (expired/invalid token) — backend is authoritative
  useEffect(() => {
    setUnauthorizedHandler(forceLogout);
    return () => setUnauthorizedHandler(null);
  }, []);

  function forceLogout() {
    clearToken();
    setT(null);
    setUser(null);
    setPermissions([]);
  }

  // hydrate from JWT, then confirm via GET /auth/me; mark ready when settled
  useEffect(() => {
    let alive = true;
    if (!token) {
      setUser(null);
      setPermissions([]);
      setReady(true);
      return;
    }
    const p = decodeToken(token);
    if (p) {
      setUser({ id: p.id, email: p.email, role: p.role, permissions: p.permissions || [] });
      setPermissions(p.permissions || []);
    }
    api
      .me()
      .then((u) => {
        if (!alive) return;
        const me = u?.user ?? u;
        setUser(me);
        setPermissions(u?.permissions || me?.permissions || []);
      })
      .catch(() => {
        if (!alive) return;
        forceLogout();
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setToken(res.token);
      setT(res.token);
      const p = decodeToken(res.token);
      const perms = res.user?.permissions || p?.permissions || [];
      setUser({ id: res.user.id, email: res.user.email, role: res.user.role || p?.role, permissions: perms });
      setPermissions(perms);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    try {
      void api.logout();
    } catch {
      /* ignore */
    }
    forceLogout();
  };

  const hasPerm = (...codes: string[]) => {
    if (codes.length === 0) return true;
    return codes.some((c) => permissions.includes(c));
  };

  const value = useMemo<AuthState>(
    () => ({
      token,
      user,
      permissions,
      isAuthenticated: !!user,
      ready,
      loading,
      login,
      logout,
      hasPerm,
    }),
    [token, user, permissions, ready, loading],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
