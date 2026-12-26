const API_BASE = '/api';

export function getStoredToken(): string | null {
  return localStorage.getItem('bulk_api_token');
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem('bulk_api_token', token);
  else localStorage.removeItem('bulk_api_token');
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({ ok: false, error: 'Respon server tidak valid' }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export function formatRp(val: string | number): string {
  const num = Number(val || 0);
  return 'Rp ' + num.toLocaleString('id-ID');
}
