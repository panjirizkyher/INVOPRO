import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import api, { getToken, setToken, clearToken, LoginResult } from '../lib/api';

interface AuthState {
  token: string | null;
  user: LoginResult['user'] | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  loading: boolean;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setT] = useState<string | null>(() => getToken());
  const [user, setUser] = useState<LoginResult['user'] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (token && !user) {
      // decode minimal user from token payload (backend JWT has id/email/role)
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setUser({ id: payload.id, email: payload.email, role: payload.role });
      } catch {
        /* ignore */
      }
    }
  }, [token, user]);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setToken(res.token);
      setT(res.token);
      setUser(res.user);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    clearToken();
    setT(null);
    setUser(null);
  };

  return (
    <AuthCtx.Provider value={{ token, user, login, logout, loading }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
