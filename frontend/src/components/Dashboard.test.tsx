// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../lib/theme';
import { I18nProvider } from '../lib/i18n';
import { AuthProvider } from '../context/AuthContext';
import Dashboard from './Dashboard';

const mem: Record<string, string> = {};
const lsStub = {
  getItem: (k: string) => (k in mem ? mem[k] : null),
  setItem: (k: string, v: string) => { mem[k] = String(v); },
  removeItem: (k: string) => { delete mem[k]; },
  clear: () => { Object.keys(mem).forEach((k) => delete mem[k]); },
};
vi.stubGlobal('localStorage', lsStub);

const calls: any[] = [];
vi.stubGlobal('fetch', (url: string, init: any = {}) => {
  calls.push({ url, init });
  const body = () => {
    if (url.endsWith('/auth/me')) return { success: true, data: { id: 1, email: 'a@b.c', role: 'admin', permissions: ['kpi:view_all', 'dashboard:view'] } };
    // REAL backend endpoint: /kpi/summary → { period_type, period_key, team, top }
    if (url.includes('/kpi/summary')) return { success: true, data: { period_type: 'MONTHLY', period_key: '2026-08', team: { totalProductivity: 350, totalQuantity: 1200, totalCompleted: 42, averageCompletionTime: 318, completionRate: 87.5, slaAchievement: 95.2, targetAchievement: 70.0 }, top: [{ user_id: 1, user_name: 'Panji', productivityPoints: 350 }] } };
    if (url.includes('/kpi/leaderboard')) return { success: true, data: { period_type: 'MONTHLY', period_key: '2026-08', metric: 'PRODUCTIVITY_POINTS', board: [{ user_id: 1, user_name: 'Panji', productivityPoints: 350 }, { user_id: 2, user_name: 'Budi', productivityPoints: 210 }] } };
    if (url.includes('/kpi/history')) return { success: true, data: [{ metric: 'PRODUCTIVITY_POINTS', points: 350 }, { metric: 'QUANTITY', points: 1200 }] };
    return { success: true, data: {} };
  };
  return Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body() });
});

beforeEach(() => { lsStub.clear(); calls.length = 0; });

describe('Dashboard (Phase 4.4)', () => {
  it('loads from real /kpi/summary + leaderboard + history and renders API values (no local computation)', async () => {
    lsStub.setItem('wipms_token', 'TK');
    render(<ThemeProvider><I18nProvider><AuthProvider><Dashboard /></AuthProvider></I18nProvider></ThemeProvider>);
    // proves Dashboard hits the REAL endpoints, not a fabricated /kpi/dashboard
    await waitFor(() => expect(calls.some((c) => c.url.includes('/kpi/summary'))).toBeTruthy());
    // leaderboard + history are gated by kpi:view_all; they fire once permissions hydrate
    await waitFor(() => expect(calls.some((c) => c.url.includes('/kpi/leaderboard'))).toBeTruthy());
    await waitFor(() => expect(calls.some((c) => c.url.includes('/kpi/history'))).toBeTruthy());
    // values rendered verbatim from API JSON — React does not compute them
    expect((await screen.findAllByText('350')).length).toBeGreaterThan(0); // totalProductivity + leaderboard
    expect(screen.getByText('1200')).toBeTruthy();          // totalQuantity
    expect(screen.getByText('87.5%')).toBeTruthy();        // completionRate
    expect(screen.getByText('95.2%')).toBeTruthy();        // slaAchievement
    expect(screen.getByText('Panji')).toBeTruthy();        // leaderboard name from API
  });
});
