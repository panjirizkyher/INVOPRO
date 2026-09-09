/**
 * WIPMS frontend API client.
 * Talks to the layered backend at /api/v1. All methods are typed and throw
 * ApiError on non-2xx so callers can show errors. Token stored in localStorage.
 *
 * PHASE 4: every Supabase call is REMOVED. The backend REST API + PostgreSQL
 * is the single source of truth. No business logic lives here — only transport.
 */

export const API_BASE =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE) ||
  'http://localhost:4000/api/v1';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TOKEN_KEY = 'wipms_token';

export function getToken(): string | null {
  const ls = typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined;
  return ls ? ls.getItem(TOKEN_KEY) : null;
}
export function setToken(t: string) {
  const ls = typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined;
  if (ls) ls.setItem(TOKEN_KEY, t);
}
export function clearToken() {
  const ls = typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined;
  if (ls) ls.removeItem(TOKEN_KEY);
}

// global 401 handler (set by AuthContext) — lets the app force logout on expiry
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    if (res.status === 401 && onUnauthorized) onUnauthorized();
    const errBody = data?.error;
    throw new ApiError(
      errBody?.message || `Request failed: ${res.status}`,
      res.status,
      errBody?.code,
      errBody?.details,
    );
  }
  // success envelope: { success, data }
  return (data?.data ?? data) as T;
}

export interface LoginResult {
  token: string;
  user: { id: number; email: string; role?: string; permissions?: string[] };
}
export interface AuthUser {
  id: number;
  email: string;
  full_name?: string;
  role?: string;
  role_name?: string;
  role_label?: string;
  role_id?: number;
  permissions?: string[];
}

/** /auth/me response shape: { user, permissions } */
export interface MeResponse {
  user: AuthUser;
  permissions: string[];
}

export const api = {
  // ---- Auth (replaces supabase.auth) ----
  login: (email: string, password: string) =>
    request<LoginResult>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => request<MeResponse>('/auth/me'),
  changePassword: (old_password: string, new_password: string) =>
    request<{ success: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ old_password, new_password }),
    }),

  // ---- Tickets ----
  listTickets: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<{ data: any[]; total: number }>(`/tickets${qs ? `?${qs}` : ''}`);
  },
  getTicket: (id: number | string) => request<any>(`/tickets/${id}`),
  createTicket: (body: Record<string, unknown>) =>
    request<any>('/tickets', { method: 'POST', body: JSON.stringify(body) }),
  updateTicket: (id: number | string, body: Record<string, unknown>) =>
    request<any>(`/tickets/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  claimTicket: (id: number | string) => request<any>(`/tickets/${id}/claim`, { method: 'POST' }),
  completeTicket: (id: number | string) => request<any>(`/tickets/${id}/complete`, { method: 'POST' }),
  // Bulk complete (Panji): selesaikan banyak tiket DIAMBIL dlm 1 klik
  bulkCompleteTickets: (ids: number[]) =>
    request<any>('/tickets/bulk/complete', { method: 'POST', body: JSON.stringify({ ids }) }),
  assignTicket: (id: number | string, userId: number) =>
    request<any>(`/tickets/${id}/assign`, { method: 'POST', body: JSON.stringify({ assignedTo: userId }) }),
  commentTicket: (id: number | string, text: string) =>
    request<any>(`/tickets/${id}/comments`, { method: 'POST', body: JSON.stringify({ message: text }) }),
  uploadTicketImage: (id: number | string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/tickets/${id}/images`, { method: 'POST', body: fd });
  },
  // Serves a previously-uploaded ticket image. Backend now exposes uploaded
  // attachment files under /uploads/<uuid-filename> (see server.js static mount).
  // `filePath` is the UUID filename stored in ticket_images.file_path.
  ticketImageUrl: (_id: number | string, filePath: string) =>
    `${API_BASE.replace('/api/v1', '')}/uploads/${filePath}`,

  // ---- KPI / Dashboard (all computed server-side) ----
  // NOTE: backend has no /kpi/dashboard; the team dashboard aggregate lives at
  // /kpi/summary (period_type/period_key + team metrics + top board). Aliased here.
  kpiDashboard: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any>(`/kpi/summary${qs ? `?${qs}` : ''}`);
  },
  kpiSummary: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any>(`/kpi/summary${qs ? `?${qs}` : ''}`);
  },
  kpiMe: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any>(`/kpi/me${qs ? `?${qs}` : ''}`);
  },
  kpiHistory: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any[]>(`/kpi/history${qs ? `?${qs}` : ''}`);
  },
  kpiLeaderboard: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any>(`/kpi/leaderboard${qs ? `?${qs}` : ''}`);
  },
  // Dashboard operasional (Panji) — ringkasan lengkap ala Lovable
  operationalDashboard: () => request<any>('/dashboard/operational'),

  // ---- Chat internal (Panji, ala Chatwoot) ----
  chatContacts: () => request<any[]>('/chat/contacts'),
  chatConversations: () => request<any[]>('/chat/conversations'),
  chatMessages: (userId: number | string) => request<any[]>(`/chat/${userId}/messages`),
  chatSend: (userId: number | string, body: string) =>
    request<any>(`/chat/${userId}/messages`, { method: 'POST', body: JSON.stringify({ body }) }),
  chatMarkRead: (userId: number | string) =>
    request<any>(`/chat/${userId}/read`, { method: 'POST' }),
  // General chat / forum bersama
  chatGeneralMessages: () => request<any[]>('/chat/general/messages'),
  chatGeneralSend: (body: string) =>
    request<any>('/chat/general/messages', { method: 'POST', body: JSON.stringify({ body }) }),
  // Bersihkan chat (Panji)
  chatClearDm: (userId: number | string) =>
    request<any>(`/chat/${userId}/clear`, { method: 'POST' }),
  chatClearForum: () =>
    request<any>('/chat/general/clear', { method: 'POST', body: JSON.stringify({}) }),

  // ---- Productivity ----
  productivityTransactions: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<{ data: any[]; total: number }>(`/productivity/transactions${qs ? `?${qs}` : ''}`);
  },
  productivityByTaskType: () => request<any[]>('/productivity/by-task-type'),
  productivityLeaderboard: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<any[]>(`/productivity/leaderboard${qs ? `?${qs}` : ''}`);
  },

  // ---- Templates (dynamic — UI is data-driven, no per-template page) ----
  listTemplates: () => request<any[]>('/templates'),
  getTemplate: (id: number | string) => request<any>(`/templates/${id}`),
  createTemplate: (body: Record<string, unknown>) =>
    request<any>('/templates', { method: 'POST', body: JSON.stringify(body) }),
  updateTemplate: (id: number | string, body: Record<string, unknown>) =>
    request<any>(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  activateTemplate: (id: number | string, active: boolean) =>
    request<any>(`/templates/${id}/active`, { method: 'PUT', body: JSON.stringify({ is_active: active ? 1 : 0 }) }),
  setTemplateMappings: (id: number | string, mappings: any[]) =>
    request<any>(`/templates/${id}/mappings`, { method: 'PUT', body: JSON.stringify({ mappings }) }),
  setTemplateValidations: (id: number | string, validations: any[]) =>
    request<any>(`/templates/${id}/validations`, { method: 'PUT', body: JSON.stringify({ validations }) }),
  processTemplate: (id: number | string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/templates/${id}/process`, { method: 'POST', body: fd });
  },
  previewTemplate: (id: number | string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/templates/${id}/preview`, { method: 'POST', body: fd });
  },

  // ---- Reference data for filters / create form (real master-data endpoints) ----
  listWarehouses: () => request<any[]>('/master-data/warehouse'),
  listAreas: (warehouseId?: number | string) => {
    const qs = warehouseId ? `?warehouse_id=${warehouseId}` : '';
    return request<any[]>('/master-data/area' + qs);
  },
  listTaskTypes: () => request<any[]>('/master-data/task_type'),
  listPriorities: () => request<any[]>('/master-data/priority'),
  listStatuses: () => request<any[]>('/master-data/status'),

  // ---- Team / Users (RBAC management) ----
  listUsers: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<any[]>('/users' + (qs ? `?${qs}` : ''));
  },
  createUser: (body: Record<string, unknown>) =>
    request<any>('/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: number | string, body: Record<string, unknown>) =>
    request<any>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  // Hapus user (Panji) — hanya jika tanpa riwayat data
  deleteUser: (id: number | string) =>
    request<any>(`/users/${id}`, { method: 'DELETE' }),
  getUserPermissions: (id: number | string) =>
    request<any>(`/users/${id}/permissions`),
  setUserPermissions: (id: number | string, overrides: Record<string, boolean>) =>
    request<any>(`/users/${id}/permissions`, { method: 'PUT', body: JSON.stringify({ overrides }) }),
  setUserRole: (id: number | string, roleId: number) =>
    request<any>(`/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role_id: roleId }) }),
  listRoles: () => request<any[]>('/users/roles'),
  listUserOptions: () => request<any[]>('/users/options'),

  // ---- P-3 Report Center ----
  reportSummary: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<any>(`/reports/summary${qs ? `?${qs}` : ''}`);
  },
  reportDetail: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<any>(`/reports/detail${qs ? `?${qs}` : ''}`);
  },
  // Daily Report Inventory (Panji): upload matrix report -> dashboard
  dailyInventoryDashboard: () => request<any>('/reports/daily-inventory'),
  dailyInventoryUploads: () => request<any>('/reports/daily-inventory/uploads'),
  dailyInventoryUpload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>('/reports/daily-inventory/upload', { method: 'POST', body: fd });
  },

  // ---- Export Report Center (grouped summary + full detail .xlsx) ----
  exportReport: async (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    const tok = getToken();
    const res = await fetch(`${API_BASE}/export/report${qs ? `?${qs}` : ''}`, {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {},
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const j = await res.json(); msg = j?.error?.message || msg; } catch { /* non-json */ }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'laporan.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // ---- Settings (KPI config + SLA per priority) ----
  getSettings: () => request<Record<string, unknown>>('/settings'),
  updateSettings: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>('/settings', { method: 'PUT', body: JSON.stringify(body) }),
  // ---- KPI targets (batch config) ----
  getKpiTargets: () => request<any>('/kpi/summary?period_type=MONTHLY'),
  updateKpiTargets: (body: Record<string, number>) =>
    request<any>('/kpi/targets', { method: 'PUT', body: JSON.stringify(body) }),
  listKpiRules: () => request<any[]>('/kpi/rules'),
  // ---- Admin (go-live data reset) ----
  resetData: (scope: 'transactions' | 'full', confirm: string) =>
    request<any>('/admin/reset', { method: 'POST', body: JSON.stringify({ scope, confirm }) }),
  // Database Management — preview & purge data lama (Panji)
  dbPreview: (params: Record<string, string | number>) =>
    request<any>(`/admin/db/preview?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`),
  dbPurge: (body: Record<string, unknown>, confirm: string) =>
    request<any>('/admin/db/purge', { method: 'POST', body: JSON.stringify({ ...body, confirm }) }),

  // ---- Master Data ----
  listMaster: (resource: string, params: Record<string, string | number> = {}) => {
    // backend expects snake_case per_page (was camelCase perPage -> silently
    // defaulted to 20 rows, losing data past the first page)
    const { perPage, ...rest } = params;
    const q = { ...rest, ...(perPage !== undefined ? { per_page: perPage } : {}) };
    const qs = new URLSearchParams(q as Record<string, string>).toString();
    return request<{ data: any[]; total: number }>(`/master-data/${resource}${qs ? `?${qs}` : ''}`);
  },
  createMaster: (resource: string, body: Record<string, unknown>) =>
    request<any>(`/master-data/${resource}`, { method: 'POST', body: JSON.stringify(body) }),
  updateMaster: (resource: string, id: number | string, body: Record<string, unknown>) =>
    request<any>(`/master-data/${resource}/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMaster: (resource: string, id: number | string) =>
    request<any>(`/master-data/${resource}/${id}`, { method: 'DELETE' }),
  setMasterStatus: (resource: string, id: number | string, active: boolean) =>
    request<any>(`/master-data/${resource}/${id}/status`, { method: 'PATCH', body: JSON.stringify({ active }) }),

  // ---- Import ----
  importPreview: (module: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ jobId: number; total: number; valid: number; invalid: number; errors: any[] }>(
      `/import/${module}`,
      { method: 'POST', body: fd },
    );
  },
  importConfirm: (module: string, jobId: number) =>
    request<{ jobId: number; imported: number; status: string }>(`/import/${module}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ jobId }),
    }),
  importHistory: (module: string) => request<any[]>(`/import/${module}/jobs`),

  // ---- Export (real file from PG) ----
  exportUrl: (module: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return `${API_BASE}/export/${module}${qs ? `?${qs}` : ''}`;
  },
};

export default api;
