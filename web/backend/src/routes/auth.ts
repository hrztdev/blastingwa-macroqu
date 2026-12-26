import { Hono } from 'hono';
import { sql } from '../db';
import { generateApiToken, hashPassword, verifyPassword } from '../lib/crypto';
import { authenticate } from '../middleware/auth';

export const authRoutes = new Hono();

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!username || !password) {
    return c.json({ ok: false, error: 'Username dan password wajib diisi' }, 400);
  }

  const rows = await sql`
    SELECT id, username, full_name, password_hash, role, status, api_token
    FROM users
    WHERE LOWER(username) = ${username}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return c.json({ ok: false, error: 'Username atau password salah' }, 401);
  }

  const user = rows[0];
  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return c.json({ ok: false, error: 'Username atau password salah' }, 401);
  }

  if (user.status === 'pending') {
    return c.json({ ok: false, error: 'Akun Anda masih menunggu persetujuan (ACC) Owner' }, 403);
  }
  if (user.status !== 'active') {
    return c.json({ ok: false, error: 'Akun dinonaktifkan' }, 403);
  }

  const newToken = user.api_token || generateApiToken();
  if (!user.api_token) {
    await sql`UPDATE users SET api_token = ${newToken}, updated_at = NOW() WHERE id = ${user.id}`;
  }

  return c.json({
    ok: true,
    token: newToken,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      status: user.status,
    },
  });
});

authRoutes.post('/register', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const fullName = String(body.full_name || username).trim();
  const password = String(body.password || '');
  const role = body.role === 'admin' ? 'admin' : 'user';
  const roomName = String(body.room_name || '').trim();
  const roomNotes = body.room_notes ? String(body.room_notes).trim() : null;

  if (username.length < 4 || /\s/.test(username) || password.length < 5) {
    return c.json(
      { ok: false, error: 'Username minimal 4 karakter tanpa spasi dan password minimal 5 karakter' },
      400
    );
  }

  const exists = await sql`
    SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) LIMIT 1
  `;
  if (exists.length > 0) {
    return c.json({ ok: false, error: 'Username sudah terdaftar' }, 409);
  }

  const hash = await hashPassword(password);
  const token = generateApiToken();
  const status = 'pending';

  const created = await sql.begin(async (tx) => {
    const [u] = await tx`
      INSERT INTO users (username, full_name, password_hash, role, status, api_token)
      VALUES (${username}, ${fullName}, ${hash}, ${role}, ${status}, ${token})
      RETURNING id, username, full_name, role, status
    `;

    if (role === 'admin') {
      await tx`
        INSERT INTO rooms (creator_id, name, status, rate_per_msg, delay_seconds, max_followers, rules_note)
        VALUES (${u.id}, ${roomName || `Room ${u.username}`}, 'closed', 750, 3, 20, ${roomNotes})
      `;
    }
    return u;
  });

  return c.json({
    ok: true,
    message: 'Registrasi berhasil. Akun Anda menunggu ACC Owner sebelum bisa login.',
    token: null,
    user: {
      id: created.id,
      username: created.username,
      full_name: created.full_name,
      role: created.role,
      status: created.status,
    },
  });
});

authRoutes.get('/me', authenticate, async (c) => {
  const user = c.get('user');
  return c.json({ ok: true, user });
});

authRoutes.post('/profile/update', authenticate, async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));

  const fullName = body.full_name !== undefined ? String(body.full_name).trim() : user.full_name;
  const newPassword = body.new_password ? String(body.new_password) : '';

  if (newPassword && newPassword.length < 5) {
    return c.json({ ok: false, error: 'Password baru minimal 5 karakter' }, 400);
  }

  const bankMethod = body.bank_method === 'ewallet' ? 'ewallet' : 'bank';
  const bankName = String(body.bank_name || '').trim();
  const accountNumber = String(body.bank_account_number || '').replace(/\s+/g, '').trim();
  const accountName = String(body.bank_account_name || '').trim();
  const wantsBankSave = Boolean(bankName || accountNumber || accountName);

  if (wantsBankSave && !user.bank_locked) {
    if (!bankName || !accountNumber || !accountName) {
      return c.json({ ok: false, error: 'Bank/E-Wallet, nomor rekening, dan atas nama wajib lengkap' }, 400);
    }
    const dup = await sql`
      SELECT id FROM users
      WHERE bank_account_number = ${accountNumber} AND id <> ${user.id}
      LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json({ ok: false, error: 'Nomor rekening sudah digunakan oleh akun lain' }, 409);
    }
  }

  const nextHash = newPassword ? await hashPassword(newPassword) : null;

  const [updated] = await sql`
    UPDATE users
    SET full_name = ${fullName || user.username},
        password_hash = COALESCE(${nextHash}, password_hash),
        bank_method = CASE WHEN ${wantsBankSave && !user.bank_locked} THEN ${bankMethod} ELSE bank_method END,
        bank_name = CASE WHEN ${wantsBankSave && !user.bank_locked} THEN ${bankName} ELSE bank_name END,
        bank_account_number = CASE WHEN ${wantsBankSave && !user.bank_locked} THEN ${accountNumber} ELSE bank_account_number END,
        bank_account_name = CASE WHEN ${wantsBankSave && !user.bank_locked} THEN ${accountName} ELSE bank_account_name END,
        bank_locked = CASE WHEN ${wantsBankSave && !user.bank_locked} THEN TRUE ELSE bank_locked END,
        updated_at = NOW()
    WHERE id = ${user.id}
    RETURNING id, username, full_name, role, bank_method, bank_name, bank_account_number, bank_account_name, bank_locked
  `;

  return c.json({ ok: true, user: updated });
});

authRoutes.post('/profile/regenerate-token', authenticate, async (c) => {
  const user = c.get('user');
  const newToken = generateApiToken();

  await sql`
    UPDATE users SET api_token = ${newToken}, updated_at = NOW()
    WHERE id = ${user.id}
  `;

  return c.json({ ok: true, api_token: newToken });
});
