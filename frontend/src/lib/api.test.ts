import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

// In-memory localStorage stub (jsdom's can be flaky across module boundaries)
const mem: Record<string, string> = {};
const lsStub = {
  getItem: (k: string) => (k in mem ? mem[k] : null),
  setItem: (k: string, v: string) => { mem[k] = String(v); },
  removeItem: (k: string) => { delete mem[k]; },
  clear: () => { Object.keys(mem).forEach((k) => delete mem[k]); },
};
vi.stubGlobal('localStorage', lsStub);

import { api, ApiError, getToken, setToken, clearToken } from './api';

function mockJson(status: number, body: any) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  } as any;
}

beforeEach(() => {
  fetchMock.mockReset();
  lsStub.clear();
});

describe('api client', () => {
  it('login returns token (storage handled by AuthContext)', async () => {
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { token: 'T1', user: { id: 1, email: 'a@b.c' } } }));
    const res = await api.login('a@b.c', 'pw');
    expect(res.token).toBe('T1');
    expect(fetchMock.mock.calls[0][0]).toContain('/auth/login');
  });

  it('throws ApiError on 401', async () => {
    fetchMock.mockResolvedValue(mockJson(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid' } }));
    await expect(api.login('a@b.c', 'bad')).rejects.toBeInstanceOf(ApiError);
  });

  it('listMaster sends auth header when token present', async () => {
    setToken('TK');
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { data: [{ id: 1, bin_code: 'B1' }], total: 1 } }));
    const res = await api.listMaster('bin', { perPage: 50 });
    expect(res.data[0].bin_code).toBe('B1');
    const hdr = fetchMock.mock.calls[0][1].headers as Headers;
    expect(hdr.get('Authorization')).toBe('Bearer TK');
    expect(getToken()).toBe('TK');
  });

  it('exportUrl builds correct path', () => {
    expect(api.exportUrl('bin')).toContain('/export/bin');
    expect(api.exportUrl('cycle-count')).toContain('/export/cycle-count');
  });

  it('me returns user with permissions[]', async () => {
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { user: { id: 1, email: 'a@b.c', role: 'admin' }, permissions: ['ticket:view_all', 'template:view'] } }));
    const u = await api.me();
    expect(u.user.email).toBe('a@b.c');
    expect(u.permissions).toContain('ticket:view_all');
    expect(fetchMock.mock.calls[0][0]).toContain('/auth/me');
  });

  it('401 triggers registered unauthorized handler', async () => {
    const handler = vi.fn();
    const { setUnauthorizedHandler } = await import('./api');
    setUnauthorizedHandler(handler);
    fetchMock.mockResolvedValue(mockJson(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'expired' } }));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalled();
    setUnauthorizedHandler(null);
  });

  it('logout posts to /auth/logout', async () => {
    fetchMock.mockResolvedValue(mockJson(200, { success: true, data: { success: true } }));
    await api.logout();
    expect(fetchMock.mock.calls[0][0]).toContain('/auth/logout');
  });
  it('clearToken removes token', () => {
    setToken('X');
    expect(getToken()).toBe('X');
    clearToken();
    expect(getToken()).toBeNull();
  });
});
