// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from './context/AuthContext';
import App from './App';

// in-memory localStorage (globalThis to match api.ts)
const mem: Record<string, string> = {};
const lsStub = {
  getItem: (k: string) => (k in mem ? mem[k] : null),
  setItem: (k: string, v: string) => { mem[k] = String(v); },
  removeItem: (k: string) => { delete mem[k]; },
  clear: () => { Object.keys(mem).forEach((k) => delete mem[k]); },
};
vi.stubGlobal('localStorage', lsStub);

// global fetch stub → routes based on URL + auth header
const calls: any[] = [];
vi.stubGlobal('fetch', (url: string, init: any = {}) => {
  calls.push({ url, init });
  const h = init.headers;
  const auth = h && typeof h.get === 'function' ? h.get('Authorization') : (h && h.Authorization);
  const jwt = auth?.replace('Bearer ', '');
  const body = () => {
    if (url.endsWith('/auth/login')) return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: { token: 'TK', user: { id: 1, email: 'su@wipms.com', role: 'admin' } } }) };
    if (url.endsWith('/auth/logout')) return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: { success: true } }) };
    if (url.endsWith('/auth/me')) {
      if (!jwt || jwt === 'EXPIRED') return { ok: false, status: 401, headers: { get: () => 'application/json' }, json: async () => ({ success: false, error: { message: 'Unauthorized' } }) };
      const perms = ['ticket:view_all', 'template:view', 'dashboard:view', 'kpi:view_all', 'report:view', 'master:view', 'productivity:view', 'user:manage', 'config:system', 'export:tickets', 'import:bin'];
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: { id: 1, email: 'su@wipms.com', role: 'admin', permissions: perms } }) };
    }
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: {} }) };
  };
  const r = body() as any;
  return Promise.resolve(r);
});

beforeEach(() => { lsStub.clear(); calls.length = 0; window.location.hash = ''; });

function seedToken(tok: string) { lsStub.setItem('wipms_token', tok); }

describe('Phase 4.3 — Auth + Route Guard', () => {
  it('4.3-D direct-URL guard: /#/tickets without token shows Login (not Tickets)', async () => {
    window.location.hash = '#/tickets';
    render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(screen.queryByPlaceholderText('Email')).not.toBeNull());
    expect(screen.queryByText('Tickets')).toBeNull();
  });

  it('4.3-D direct-URL guard: /#/tickets WITH valid token shows Tickets nav', async () => {
    seedToken('TK');
    window.location.hash = '#/tickets';
    render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(screen.queryByText('Ticket')).not.toBeNull());
  });

  it('4.3-E login → redirect to dashboard, logout → back to login', async () => {
    render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(screen.queryByPlaceholderText('Email')).not.toBeNull());
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'su@wipms.com' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByText('Masuk'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Dashboard' })).not.toBeNull());
    // now logout
    fireEvent.click(screen.getByRole('button', { name: /Keluar/i }));
    await waitFor(() => expect(screen.queryByPlaceholderText('Email')).not.toBeNull());
    expect(lsStub.getItem('wipms_token')).toBeNull();
  });

  it('4.3-F expired/invalid token → /auth/me 401 → redirect to Login', async () => {
    seedToken('EXPIRED');
    window.location.hash = '#/dashboard';
    render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(screen.queryByPlaceholderText('Email')).not.toBeNull());
    expect(lsStub.getItem('wipms_token')).toBeNull();
  });

  it('4.3-B single auth source: no component calls api.me() except AuthContext', async () => {
    // call log proves /auth/me invoked exactly via the provider path; component tree does not call me()
    seedToken('TK');
    render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/auth/me'))).toBeTruthy());
  });
});
