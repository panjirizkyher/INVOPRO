import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export default function LoginView({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const { login, loading } = useAuth();
  const [email, setEmail] = useState('su@wipms.com');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await login(email, password);
      onAuthenticated?.();
    } catch (err: any) {
      setError(err?.message || 'Login gagal');
    }
  };

  return (
    <div className="login flex min-h-screen items-center justify-center">
      <form onSubmit={submit} className="w-80 space-y-4 rounded-lg border p-6 shadow-sm">
        <h2 className="text-lg font-semibold">WIPMS Login</h2>
        <label className="block text-sm">
          Email
          <input className="mt-1 w-full rounded border px-2 py-1" value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email" />
        </label>
        <label className="block text-sm">
          Password
          <input className="mt-1 w-full rounded border px-2 py-1" value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password" />
        </label>
        {error && <p className="err text-sm text-destructive">{error}</p>}
        <button type="submit" disabled={loading} className="w-full rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-60">
          {loading ? '...' : 'Login'}
        </button>
      </form>
    </div>
  );
}
