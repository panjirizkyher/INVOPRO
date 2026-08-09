import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../src/pages/Dashboard';
import * as dash from '../src/services/dashboard';

// --- Mock auth: permission-driven (never role-name) ---
let currentPerms: string[] = [];
vi.mock('../src/hooks/useAuth', () => ({
  AuthProvider: ({ children }: any) => children,
  useAuth: () => ({ can: (p: string) => currentPerms.includes(p), user: { id: 3, full_name: 'Tester' } }),
}));

// Mock the API layer — dashboard must only display server values, never compute.
vi.mock('../src/services/dashboard', () => ({
  getDashboardSummary: vi.fn(),
  getKpiMe: vi.fn(),
  getKpiTeam: vi.fn(),
  getKpiLeaderboard: vi.fn(),
  getProductivityByTaskType: vi.fn(),
  getRecentTickets: vi.fn(),
}));

const summaryOk = {
  ok: true,
  total: 128, stats: { total: 128, open: 24, process: 17, done: 87, overdue: 3 },
  productivityToday: 575, productivityMonth: 12000, avgCompletionTime: 1080,
  topPerformer: { full_name: 'Budi', pts: 1200 }, bottomPerformer: { full_name: 'Andi', pts: 300 },
  productivityTrend: [
    { date: '2026-08-03', count: 400 }, { date: '2026-08-04', count: 520 },
    { date: '2026-08-05', count: 610 }, { date: '2026-08-06', count: 700 },
    { date: '2026-08-07', count: 540 }, { date: '2026-08-08', count: 800 },
    { date: '2026-08-09', count: 900 },
  ],
};
const kpiMeOk = {
  period_type: 'DAILY', period_key: '2026-08-09',
  metrics: {
    PRODUCTIVITY_POINTS: { actual: 575, target: 500, achievement: 115, unit: 'POINTS' },
    COMPLETION_RATE: { actual: 93, target: 95, achievement: 98, unit: 'PERCENT' },
    SLA_ACHIEVEMENT: { actual: 97, target: 90, achievement: 108, unit: 'PERCENT' },
    AVERAGE_COMPLETION_TIME: { actual: 1080, target: 3600, achievement: null, unit: 'SECONDS' },
    COMPLETED_TASKS: { actual: 8, target: 10, achievement: 80, unit: 'COUNT' },
    QUANTITY_COMPLETED: { actual: 240, target: 300, achievement: 80, unit: 'COUNT' },
  },
};
const teamOk = {
  totalProductivity: 5400, totalCompleted: 87, totalQuantity: 2100,
  completionRate: 93, slaAchievement: 95, avgCompletionSeconds: 1100, targetAchievement: 108,
};
const leaderboardOk = { board: [
  { user_id: 1, full_name: 'Budi', productivity_points: 1200, completed_tasks: 20, quantity: 500, achievement_value: 120, sla_value: 98, avg_completion_seconds: 900, rank: 1 },
  { user_id: 2, full_name: 'Andi', productivity_points: 900, completed_tasks: 15, quantity: 300, achievement_value: 90, sla_value: 92, avg_completion_seconds: 1100, rank: 2 },
] };
const byTaskOk = [
  { task_type: 'Cycle Count', points: 3000, quantity: 30 },
  { task_type: 'Mark Out', points: 1500, quantity: 15 },
];
const ticketsOk = [
  { id: 1, ticket_no: 'T-1001', task_name: 'Cycle Count', priority_name: 'MEDIUM', status_name: 'Done', reporter_name: 'Budi', pic_name: 'Andi', created_at: '2026-08-09T10:00:00' },
];

beforeEach(() => {
  vi.clearAllMocks();
  currentPerms = [];
  vi.mocked(dash.getDashboardSummary).mockResolvedValue(summaryOk);
  vi.mocked(dash.getKpiMe).mockResolvedValue(kpiMeOk);
  vi.mocked(dash.getKpiTeam).mockResolvedValue(teamOk);
  vi.mocked(dash.getKpiLeaderboard).mockResolvedValue(leaderboardOk);
  vi.mocked(dash.getProductivityByTaskType).mockResolvedValue(byTaskOk);
  vi.mocked(dash.getRecentTickets).mockResolvedValue(ticketsOk);
});

function renderDash() {
  return render(<MemoryRouter><Dashboard /></MemoryRouter>);
}

describe('Dashboard', () => {
  it('1. renders without crashing', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('Dashboard Operational').length).toBeGreaterThan(0));
  });

  it('2. shows loading state (skeleton) before data arrives', () => {
    currentPerms = ['kpi:view_own'];
    vi.mocked(dash.getDashboardSummary).mockReturnValue(new Promise(() => {}));
    renderDash();
    expect(screen.getAllByText(/Memuat/).length).toBeGreaterThan(0);
  });

  it('3. shows error state when summary fails', async () => {
    currentPerms = ['kpi:view_own'];
    vi.mocked(dash.getDashboardSummary).mockRejectedValue({ response: { status: 500 } });
    renderDash();
    await waitFor(() => expect(screen.getAllByText(/Gagal memuat data dashboard/).length).toBeGreaterThan(0));
  });

  it('4. shows empty state when no tickets', async () => {
    currentPerms = ['kpi:view_own'];
    vi.mocked(dash.getRecentTickets).mockResolvedValue([]);
    renderDash();
    await waitFor(() => expect(screen.getAllByText(/Belum ada data pada periode ini/).length).toBeGreaterThan(0));
  });

  it('5. shows 403/forbidden state on permission denial', async () => {
    currentPerms = ['kpi:view_own'];
    vi.mocked(dash.getKpiMe).mockRejectedValue({ response: { status: 403 } });
    renderDash();
    await waitFor(() => expect(screen.getAllByText(/tidak memiliki akses ke KPI/).length).toBeGreaterThan(0));
  });

  it('6. kpi:view_own renders personal KPI section', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('KPI Saya').length).toBeGreaterThan(0));
    expect(screen.getAllByText('575').length).toBeGreaterThan(0);
  });

  it('7. kpi:view_all renders team KPI + leaderboard', async () => {
    currentPerms = ['kpi:view_all'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('KPI Tim').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getAllByText('Leaderboard').length).toBeGreaterThan(0));
    expect(screen.getAllByText('Budi').length).toBeGreaterThan(0);
  });

  it('8. leaderboard hidden without kpi:view_all', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.queryAllByText('Leaderboard').length).toBe(0));
  });

  it('9. personal KPI hidden without kpi:view_own', async () => {
    currentPerms = [];
    renderDash();
    await waitFor(() => expect(screen.queryAllByText('KPI Saya').length).toBe(0));
    expect(screen.getAllByText(/tidak memiliki akses KPI/).length).toBeGreaterThan(0);
  });

  it('10. renders ticket summary numbers', async () => {
    currentPerms = [];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('128').length).toBeGreaterThan(0));
    expect(screen.getAllByText('87').length).toBeGreaterThan(0);
  });

  it('11. refresh button triggers reload', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('KPI Saya').length).toBeGreaterThan(0));
    const before = (dash.getDashboardSummary as any).mock.calls.length;
    fireEvent.click(screen.getByText(/Refresh/));
    await waitFor(() => expect((dash.getDashboardSummary as any).mock.calls.length).toBeGreaterThan(before));
  });

  it('12. period filter changes request param', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('KPI Saya').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('Bulan'));
    await waitFor(() => expect((dash.getKpiMe as any).mock.calls.some((c: any) => c[0] === 'month')).toBe(true));
  });

  it('13. does NOT compute productivity — displays server achievement %', async () => {
    currentPerms = ['kpi:view_own'];
    renderDash();
    await waitFor(() => expect(screen.getAllByText('575').length).toBeGreaterThan(0));
    // 115% is server-derived (actual 575 / target 500); frontend only displays it, never computes.
    expect(screen.getAllByText(/115%/).length).toBeGreaterThan(0);
  });
});
