import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export default function LoginView({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const { login, loading } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState<'signin' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (mode === 'forgot') {
      // Backend reset-password lands in P-2 (auth phase); surface the state honestly.
      setInfo(t('auth.resetSoon'));
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
      onAuthenticated?.();
    } catch (err: any) {
      setError(err?.message || t('auth.invalid'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = () => {
    // Google OAuth lands in P-2 (auth phase); visual only for now.
    setInfo(t('auth.googleSoon'));
  };

  // Subtle hexagon brand texture (Opsi 2 – Abu Muda style)
  const hexPattern = "url(\"data:image/svg+xml,%3Csvg width='64' height='110' viewBox='0 0 64 110' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M32 6 L58 20 L58 48 L32 62 L6 48 L6 20 Z' fill='none' stroke='%23000' stroke-opacity='0.05' stroke-width='1.5'/%3E%3C/svg%3E\")";

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left hero panel — light grey with subtle hexagon texture (branding) */}
      <div
        className="hidden flex-col justify-between bg-muted p-10 text-foreground lg:flex"
        style={{ backgroundImage: hexPattern, backgroundSize: '64px 110px' }}
      >
        <div className="flex items-center gap-2.5">
          <img src="/logo-horizontal.png" alt="INVOPRO" className="h-52 w-auto max-w-full object-contain" />
        </div>
        <div>
          <h2 className="max-w-md text-3xl font-extrabold leading-tight">{t('app.heroTitle')}</h2>
          <p className="mt-4 max-w-md text-sm text-muted-foreground">{t('app.heroDesc')}</p>
        </div>
        <p className="text-xs text-muted-foreground">{t('app.fullName')}</p>
      </div>

      {/* Right form panel */}
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <img src="/logo-horizontal.png" alt="INVOPRO" className="h-14 w-auto max-w-full object-contain" />
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight">
            {mode === 'signin' ? t('auth.welcome') : t('auth.forgot')}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{t('app.tagline')}</p>

          <Button type="button" variant="outline" className="mt-7 w-full" onClick={handleGoogle} disabled={busy}>
            {t('auth.google')}
          </Button>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs uppercase tracking-wider text-muted-foreground">{t('auth.or')}</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={255}
                placeholder="Email"
                required
              />
            </div>
            {mode === 'signin' ? (
              <div className="space-y-1.5">
                <Label htmlFor="password">{t('auth.password')}</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  placeholder="Password"
                  required
                />
              </div>
            ) : null}

            {error && <p className="err text-sm text-destructive">{error}</p>}
            {info && <p className="text-sm text-muted-foreground">{info}</p>}

            <Button type="submit" className="w-full" disabled={busy || loading}>
              {busy || loading ? <Loader2 className="size-4 animate-spin" /> : null}
              {mode === 'signin' ? t('auth.signIn') : t('auth.forgot')}
            </Button>
          </form>

          <div className="mt-6 space-y-2 text-center text-sm text-muted-foreground">
            <button
              type="button"
              className="font-semibold text-accent hover:underline"
              onClick={() => { setMode(mode === 'signin' ? 'forgot' : 'signin'); setError(null); setInfo(null); }}
            >
              {mode === 'signin' ? t('auth.forgot') : t('auth.signIn')}
            </button>
            <p className="text-xs">{t('auth.adminOnly')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
