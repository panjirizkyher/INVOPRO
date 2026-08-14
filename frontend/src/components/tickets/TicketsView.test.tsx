// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../../lib/theme';
import { I18nProvider } from '../../lib/i18n';
import { AuthProvider } from '../../context/AuthContext';
import TicketsView from '../../components/tickets/TicketsView';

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
  const method = (init.method || 'GET').toUpperCase();
  const json = (body: any) => Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body });
  if (url.endsWith('/auth/login')) return json({ success: true, data: { token: 'TK', user: { id: 1, email: 'a@b.c', role: 'admin' } } });
  if (url.endsWith('/auth/me')) return json({ success: true, data: { id: 1, email: 'a@b.c', role: 'admin', permissions: PERMS } });
  if (url.endsWith('/tickets') && method === 'POST') return json({ success: true, data: { id: 2, ticket_no: 'WIP-2' } });
  if (/\/tickets\/\d+\/claim$/.test(url) && method === 'POST') return json({ success: true, data: { id: 1 } });
  if (/\/tickets\/\d+\/images$/.test(url) && method === 'POST') return json({ success: true, data: { id: 5, file_path: 'uuid.png' } });
  if (url.includes('/master-data/warehouse')) return json({ success: true, data: [{ id: 1, code: 'WH-JKT', name: 'Jakarta' }] });
  if (url.includes('/master-data/area')) return json({ success: true, data: [{ id: 1, code: 'A1', name: 'Area A', warehouse_id: 1 }] });
  if (url.includes('/master-data/task_type')) return json({ success: true, data: [{ id: 12, name: 'Putaway' }] });
  if (url.includes('/master-data/priority')) return json({ success: true, data: [{ id: 2, name: 'Medium' }] });
  if (url.includes('/master-data/status')) return json({ success: true, data: [{ id: 1, name: 'Open' }] });
  if (url.endsWith('/users')) return json({ success: true, data: [{ id: 1, full_name: 'Panji' }] });
  if (url.includes('/tickets')) return json({ success: true, data: [{ id: 1, ticket_no: 'WIP-1', description: 'do thing', status_name: 'Open', priority_name: 'High', pic_name: null, task_type_name: 'Putaway', warehouse_name: 'WH-JKT', status_id: 1, pic_id: null, is_overdue: 0, created_at: '2026-08-12' }] });
  return json({ success: true, data: {} });
});

let PERMS = ['ticket:view_all', 'ticket:create', 'ticket:claim', 'ticket:complete', 'ticket:comment', 'ticket:upload'];
beforeEach(() => { lsStub.clear(); calls.length = 0; PERMS = ['ticket:view_all', 'ticket:create', 'ticket:claim', 'ticket:complete', 'ticket:comment', 'ticket:upload']; });

function renderView(props: any = {}) {
  return render(
    <ThemeProvider><I18nProvider><AuthProvider><TicketsView {...props} /></AuthProvider></I18nProvider></ThemeProvider>,
  );
}

describe('TicketsView (visual-foundation rebuild)', () => {
  it('lists tickets from real API and renders status/priority badges', async () => {
    lsStub.setItem('wipms_token', 'TK');
    renderView();
    await screen.findAllByText('WIP-1'); // table + mobile card both present in DOM
    expect((await screen.findAllByText('Open')).length).toBeGreaterThan(0);   // status badge
    expect((await screen.findAllByText('Tinggi')).length).toBeGreaterThan(0);    // priority badge (id label)
    expect(calls.some((c) => c.url.includes('/tickets') && (c.init?.method || 'GET').toUpperCase() === 'GET')).toBeTruthy();
  });

  it('loads reference data for filters (warehouses/task-types/priorities/users)', async () => {
    lsStub.setItem('wipms_token', 'TK');
    renderView();
    await waitFor(() => expect(calls.some((c) => c.url.includes('/master-data/warehouse'))).toBeTruthy());
    await waitFor(() => expect(calls.some((c) => c.url.includes('/master-data/task_type'))).toBeTruthy());
    await waitFor(() => expect(calls.some((c) => c.url.includes('/master-data/priority'))).toBeTruthy());
    await waitFor(() => expect(calls.some((c) => c.url.includes('/users'))).toBeTruthy());
  });

  it('create ticket → POST /tickets with real form body (gated by ticket:create)', async () => {
    lsStub.setItem('wipms_token', 'TK');
    renderView({ create: true });
    fireEvent.change(await screen.findByLabelText(/Jenis Task/i), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(/Prioritas/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Warehouse/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Deskripsi/i), { target: { value: 'new task' } });
    fireEvent.click(screen.getByRole('button', { name: /Buat Ticket/ }));
    await waitFor(() => {
      const c = calls.find((x) => x.url.endsWith('/tickets') && (x.init?.method || 'GET').toUpperCase() === 'POST');
      expect(c).toBeTruthy();
      expect(JSON.parse(c.init.body).description).toBe('new task');
    });
  });

  it('claim button absent when user lacks ticket:claim', async () => {
    lsStub.setItem('wipms_token', 'TK');
    PERMS = ['ticket:view_all']; // no claim perm
    renderView();
    await screen.findAllByText('WIP-1');
    await waitFor(() => expect(screen.queryByText('AMBIL TUGAS')).toBeNull());
    expect(calls.some((c) => /\/tickets\/\d+\/claim$/.test(c.url))).toBeFalsy();
  });
});
