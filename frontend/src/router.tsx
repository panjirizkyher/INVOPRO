import { useEffect, useState, useCallback } from 'react';

export type Route = 'auth' | 'app';

const APP_ROUTES = ['dashboard', 'tickets', 'productivity', 'leaderboard', 'reports', 'master', 'import', 'export', 'team', 'templates', 'settings'];

function parseHash(): string {
  const h = window.location.hash.replace(/^#\/?/, '');
  return h || 'dashboard';
}

export function useRoute() {
  const [route, setRoute] = useState<string>(() => parseHash());

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((to: string) => {
    window.location.hash = `#/${to}`;
    setRoute(to || 'dashboard');
  }, []);

  return { route, navigate };
}

export function normalizeInitialRoute() {
  const full = parseHash();
  if (full === 'dashboard') return full;
  return full;
}

export { APP_ROUTES };
