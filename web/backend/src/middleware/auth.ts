import type { Context, Next } from 'hono';
import { sql } from '../db';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string | null;
  role: 'owner' | 'admin' | 'user';
  status: 'active' | 'pending' | 'suspended';
  api_token: string;
  balance: string;
  deposit_balance: string;
  total_sent: number;
  bank_method: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
  bank_locked: boolean;
  admin_badge: string | null;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

async function extractToken(c: Context): Promise<string | null> {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const xToken = c.req.header('x-api-token');
  if (xToken) return xToken.trim();

  const queryToken = c.req.query('token');
  if (queryToken) return queryToken.trim();

  if (c.req.method === 'POST' || c.req.method === 'PUT') {
    const contentType = c.req.header('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        const cloned = c.req.raw.clone();
        const body = (await cloned.json()) as Record<string, unknown>;
        if (typeof body?.token === 'string' && body.token.trim()) {
          return body.token.trim();
        }
      } catch {
        // ignore invalid JSON
      }
    }
  }
  return null;
}

export async function authenticate(c: Context, next: Next) {
  const token = await extractToken(c);
  if (!token) {
    return c.json({ ok: false, error: 'Token autentikasi tidak ditemukan' }, 401);
  }

  const rows = await sql<AuthUser[]>`
    SELECT id, username, full_name, role, status, api_token, balance::text, deposit_balance::text,
           total_sent, bank_method, bank_name, bank_account_number, bank_account_name, bank_locked, admin_badge
    FROM users
    WHERE api_token = ${token}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return c.json({ ok: false, error: 'Token tidak valid atau sudah kedaluwarsa' }, 401);
  }

  const user = rows[0];
  if (user.status !== 'active') {
    return c.json({ ok: false, error: `Akun berstatus ${user.status}` }, 403);
  }

  c.set('user', user);
  await next();
}

export function requireRole(...roles: Array<'owner' | 'admin' | 'user'>) {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    if (!user || !roles.includes(user.role)) {
      return c.json({ ok: false, error: 'Akses ditolak untuk role ini' }, 403);
    }
    await next();
  };
}
