/**
 * WIPMS frontend API client.
 * Talks to the layered backend at /api/v1. All methods are typed and throw
 * ApiError on non-2xx so callers can show errors. Token stored in localStorage.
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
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
  user: { id: number; email: string; role?: string };
}

export const api = {
  login: (email: string, password: string) =>
    request<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  // ---- Master Data ----
  listMaster: (resource: string, params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<{ data: any[]; total: number }>(
      `/master-data/${resource}${qs ? `?${qs}` : ''}`,
    );
  },
  createMaster: (resource: string, body: Record<string, unknown>) =>
    request<any>(`/master-data/${resource}`, { method: 'POST', body: JSON.stringify(body) }),
  updateMaster: (resource: string, id: number | string, body: Record<string, unknown>) =>
    request<any>(`/master-data/${resource}/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteMaster: (resource: string, id: number | string) =>
    request<any>(`/master-data/${resource}/${id}`, { method: 'DELETE' }),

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
  importHistory: (module: string) =>
    request<any[]>(`/import/${module}/jobs`),

  // ---- Export ----
  exportUrl: (module: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return `${API_BASE}/export/${module}${qs ? `?${qs}` : ''}`;
  },
};

export default api;
