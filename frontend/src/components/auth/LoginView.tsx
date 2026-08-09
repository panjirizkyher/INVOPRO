import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export default function LoginView() {
  const { login, loading } = useAuth();
  const [email, setEmail] = useState('su@wipms.com');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err?.message || 'Login gagal');
    }
  };

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h2>WIPMS Login</h2>
        <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" /></label>
        <label>Password<input value={password} onChange={(e) => setPassword(e.target.value)} type="password" /></label>
        {error && <p className="err">{error}</p>}
        <button type="submit" disabled={loading}>{loading ? '...' : 'Login'}</button>
      </form>
    </div>
  );
}
