import { api } from './api';

// All dashboard data is fetched from the backend. The frontend NEVER computes
// productivity points, KPI, SLA, or achievement — it only displays server values.
// Period values sent to the backend are WIB-derived server-side; the frontend
// does not use browser timezone as source of truth.

export type Period = 'today' | 'week' | 'month';

export interface DashboardSummary {
  total: number;
  open: number;
  process: number;
  done: number;
  overdue: number;
}

export interface KpiMetric {
  actual: number;
  target: number | null;
  unit: string;
}

export interface KpiResponse {
  period_type: string;
  period_key: string;
  metrics: Record<string, KpiMetric>;
}

export interface LeaderboardEntry {
  user_id: number;
  full_name: string;
  productivity_points: number;
  completed_tasks: number;
  quantity: number;
  achievement_value: number | null;
  sla_value: number | null;
  avg_completion_seconds: number | null;
  rank: number;
}

export interface TrendPoint {
  date: string;
  points: number;
}

export interface ByTaskType {
  task_type: string;
  points: number;
  quantity: number;
}

export interface TicketRow {
  id: number;
  ticket_no: string;
  task_name: string;
  priority_name: string;
  status_name: string;
  reporter_name: string | null;
  pic_name: string | null;
  created_at: string;
  processing_seconds: number | null;
}

// Legacy dashboard summary (ticket counts, productivity, trend, top/bottom performer)
// Legacy dashboard summary uses { ok, stats, leaderboard, ... } envelope
export async function getDashboardSummary() {
  const r = await api.get('/dashboard');
  return r.data; // { ok, stats, leaderboard, productivityToday, ... }
}

// KPI endpoints use { success, data, meta } envelope -> content in .data.data
export async function getKpiMe(period: Period = 'today') {
  const r = await api.get('/kpi/me', { params: { period_type: mapPeriod(period), period_key: '' } });
  return r.data.data as KpiResponse;
}

export async function getKpiTeam(period: Period = 'month') {
  const r = await api.get('/kpi/team', { params: { period_type: mapPeriod(period) } });
  return r.data.data;
}

export async function getKpiLeaderboard(period: Period = 'month') {
  const r = await api.get('/kpi/leaderboard', { params: { period_type: mapPeriod(period), metric: 'PRODUCTIVITY_POINTS' } });
  return r.data.data as { board: LeaderboardEntry[] };
}

export async function getProductivityByTaskType(period: Period = 'month') {
  const r = await api.get('/productivity/by-task-type', { params: { period } });
  return r.data.data as ByTaskType[];
}

export async function getRecentTickets(limit = 10) {
  const r = await api.get('/tickets', { params: { per_page: limit, page: 1 } });
  return (r.data?.rows ?? r.data?.data?.rows ?? []) as TicketRow[];
}

// Map UI period to backend period_type (DAILY/WEEKLY/MONTHLY)
function mapPeriod(p: Period): string {
  if (p === 'today') return 'DAILY';
  if (p === 'week') return 'WEEKLY';
  return 'MONTHLY';
}
