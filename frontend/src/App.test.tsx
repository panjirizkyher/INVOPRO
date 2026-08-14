import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AuthProvider } from './context/AuthContext';
import App from './App';

// in-memory localStorage (jsdom + globalThis to match api.ts)
const mem: Record<string, string> = {};
const lsStub = {
  getItem: (k: string) => (k in mem ? mem[k] : null),
  setItem: (k: string, v: string) => { mem[k] = String(v); },
  removeItem: (k: string) => { delete mem[k]; },
  clear: () => { Object.keys(mem).forEach((k) => delete mem[k]); },
};
vi.stubGlobal('localStorage', lsStub);

// helper: make a JWT-ish token with given permissions (payload base64)
function fakeToken(perms: string[], role = 'admin') {
  const payload = btoa(JSON.stringify({ id: 1, email: 'a@b.c', role, permissions: perms }));
  return `h.${payload}.s`;
}

// we intercept api.me so the provider hydrates permissions from /me
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);
function mockJson(status: number, body: any) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => 'application/json' }, json: async () => body } as any;
}

beforeEach(() => {
  lsStub.clear();
  fetchMock.mockReset();
});

describe('AppShell permission-based navigation (Gate A)', () => {
  it('hides Ticket nav when user lacks ticket perms, shows Dashboard when has kpi perm', async () => {
    lsStub.setItem('wipms_token', fakeToken(['kpi:view_all'])); // no ticket perms
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { id: 1, email: 'a@b.c', role: 'admin', permissions: ['kpi:view_all'] } }));
    render(<AuthProvider><App /></AuthProvider>);
    // wait for /me to resolve
    await screen.findByText('Dashboard', {}, { timeout: 2000 }).catch(() => {});
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ticket')).toBeNull();
  });

  it('shows Ticket nav when user has ticket:view_all', async () => {
    lsStub.setItem('wipms_token', fakeToken(['ticket:view_all', 'template:view']));
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { id: 1, email: 'a@b.c', role: 'admin', permissions: ['ticket:view_all', 'template:view'] } }));
    render(<AuthProvider><App /></AuthProvider>);
    await screen.findByRole('button', { name: 'Ticket' }, { timeout: 2000 });
    expect(screen.queryByRole('button', { name: 'Template' })).not.toBeNull();
  });
});
