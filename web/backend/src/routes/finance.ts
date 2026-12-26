import { Hono } from 'hono';
import crypto from 'node:crypto';
import { sql } from '../db';
import { authenticate, requireRole } from '../middleware/auth';
import { generateApiToken, hashPassword } from '../lib/crypto';
import {
  callTg,
  getTelegramConfig,
  getWibDate,
  runTelegramResultCleanup,
  sendTgMessage,
} from '../services/telegram';

export const financeRoutes = new Hono();

financeRoutes.use('*', authenticate);

financeRoutes.post('/deposit-request', requireRole('admin', 'owner'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const amount = Number(body.amount || 0);
  const paymentAccountId = body.payment_account_id ? Number(body.payment_account_id) : null;
  const proofNote = String(body.proof_note || '').trim();

  if (amount <= 0) return c.json({ ok: false, error: 'Nominal deposit harus lebih dari 0' }, 400);

  const [reqRow] = await sql`
    INSERT INTO deposit_requests (admin_id, amount, payment_account_id, proof_note)
    VALUES (${user.id}, ${amount}, ${paymentAccountId}, ${proofNote})
    RETURNING *
  `;
  return c.json({ ok: true, deposit_request: reqRow });
});

financeRoutes.post('/withdraw', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const amount = Number(body.amount || 0);

  if (amount < 25000) return c.json({ ok: false, error: 'Minimal penarikan adalah Rp 25.000' }, 400);
  if (!user.bank_name || !user.bank_account_number || !user.bank_account_name) {
    return c.json({ ok: false, error: 'Lengkapi data rekening bank di menu Akun Saya terlebih dahulu' }, 400);
  }

  const bankSnapshot = `${user.bank_name} - ${user.bank_account_number} (${user.bank_account_name})`;

  try {
    const wd = await sql.begin(async (tx) => {
      const [debited] = await tx`
        UPDATE users
        SET balance = balance - ${amount}, updated_at = NOW()
        WHERE id = ${user.id} AND balance >= ${amount}
        RETURNING balance::text
      `;
      if (!debited) throw new Error('INSUFFICIENT_BALANCE');

      const [row] = await tx`
        INSERT INTO withdrawals (user_id, amount, bank_snapshot)
        VALUES (${user.id}, ${amount}, ${bankSnapshot})
        RETURNING *
      `;

      await tx`
        INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
        VALUES (${user.id}, 'balance', ${-amount}, ${debited.balance}, 'withdraw', ${row.id}, ${bankSnapshot})
      `;
      return row;
    });
    return c.json({ ok: true, withdrawal: wd });
  } catch (err: any) {
    if (err.message === 'INSUFFICIENT_BALANCE') {
      return c.json({ ok: false, error: 'Saldo gaji tidak mencukupi' }, 400);
    }
    throw err;
  }
});

financeRoutes.post('/room-payment-request', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const roomId = Number(body.room_id || 0);
  const amount = Number(body.amount || 0);
  const note = String(body.note || '').trim();

  if (!roomId || amount <= 0) {
    return c.json({ ok: false, error: 'Ruangan aktif dan nominal wajib diisi' }, 400);
  }
  if (!user.bank_name || !user.bank_account_number || !user.bank_account_name) {
    return c.json({ ok: false, error: 'Lengkapi data rekening bank di menu Akun Saya terlebih dahulu' }, 400);
  }

  const [room] = await sql`SELECT id, creator_id FROM rooms WHERE id = ${roomId} LIMIT 1`;
  if (!room) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);

  const bankSnapshot = `${user.bank_name} - ${user.bank_account_number} (${user.bank_account_name})`;

  const [row] = await sql`
    INSERT INTO room_payment_requests (user_id, room_id, admin_id, amount, bank_snapshot, note)
    VALUES (${user.id}, ${roomId}, ${room.creator_id}, ${amount}, ${bankSnapshot}, ${note})
    RETURNING *
  `;
  return c.json({ ok: true, request: row });
});

financeRoutes.post('/room-payment-approve', requireRole('admin', 'owner'), async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const reqId = Number(body.id);
  const approve = Boolean(body.approve);

  const [reqRow] = await sql`SELECT * FROM room_payment_requests WHERE id = ${reqId} LIMIT 1`;
  if (!reqRow) return c.json({ ok: false, error: 'Permintaan tidak ditemukan' }, 404);
  if (actor.role !== 'owner' && reqRow.admin_id !== actor.id) {
    return c.json({ ok: false, error: 'Akses ditolak' }, 403);
  }

  await sql`
    UPDATE room_payment_requests
    SET status = ${approve ? 'approved' : 'rejected'}, reviewed_by = ${actor.id}, reviewed_at = NOW()
    WHERE id = ${reqId} AND status = 'pending'
  `;
  return c.json({ ok: true });
});

financeRoutes.post('/bank-reset-request', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const reason = String(body.reason || '').trim();

  const [row] = await sql`
    INSERT INTO bank_reset_requests (user_id, reason)
    VALUES (${user.id}, ${reason})
    RETURNING *
  `;
  return c.json({ ok: true, request: row });
});

// Owner management endpoints
financeRoutes.get('/owner/overview', requireRole('owner'), async (c) => {
  const pendingAdmins = await sql`
    SELECT id, username, full_name, role, status, created_at
    FROM users WHERE status = 'pending' ORDER BY id DESC
  `;
  const admins = await sql`
    SELECT u.id, u.username, u.full_name, u.status, u.deposit_balance::text, u.admin_badge,
           (SELECT ROUND(AVG(score)::numeric, 1)::text FROM admin_ratings ar WHERE ar.admin_id = u.id) AS avg_rating,
           (SELECT COALESCE(SUM((SELECT COUNT(*) FROM queue q WHERE q.room_id = r.id AND q.status = 'ready')), 0)::int FROM rooms r WHERE r.creator_id = u.id) AS total_ready_db
    FROM users u
    WHERE u.role = 'admin'
    ORDER BY u.id DESC
  `;
  const allUsers = await sql`
    SELECT u.id, u.username, u.full_name, u.role, u.status, u.balance::text, u.deposit_balance::text,
           u.total_sent, u.admin_badge, u.bank_name, u.bank_account_number, u.bank_locked,
           (SELECT r.name FROM room_followers rf JOIN rooms r ON r.id = rf.room_id WHERE rf.user_id = u.id LIMIT 1) AS followed_room
    FROM users u ORDER BY u.id DESC LIMIT 150
  `;
  const pendingDeposits = await sql`
    SELECT d.*, u.username AS admin_username
    FROM deposit_requests d JOIN users u ON u.id = d.admin_id
    WHERE d.status = 'pending' ORDER BY d.id DESC
  `;
  const pendingWithdraws = await sql`
    SELECT w.*, u.username
    FROM withdrawals w JOIN users u ON u.id = w.user_id
    WHERE w.status = 'pending' ORDER BY w.id DESC
  `;
  const pendingRoomPayments = await sql`
    SELECT rp.*, u.username, r.name AS room_name
    FROM room_payment_requests rp
    JOIN users u ON u.id = rp.user_id
    JOIN rooms r ON r.id = rp.room_id
    WHERE rp.status = 'pending' ORDER BY rp.id DESC
  `;
  const pendingBankResets = await sql`
    SELECT b.*, u.username, u.bank_name, u.bank_account_number
    FROM bank_reset_requests b JOIN users u ON u.id = b.user_id
    WHERE b.status = 'pending' ORDER BY b.id DESC
  `;
  const allPaymentAccounts = await sql`
    SELECT * FROM owner_payment_accounts ORDER BY id DESC
  `;

  return c.json({
    ok: true,
    pendingAdmins,
    admins,
    allUsers,
    pendingDeposits,
    pendingWithdraws,
    pendingRoomPayments,
    pendingBankResets,
    allPaymentAccounts,
  });
});

financeRoutes.post('/owner/approve-admin', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = Number(body.user_id);
  const status = body.approve ? 'active' : 'suspended';
  await sql`UPDATE users SET status = ${status}, updated_at = NOW() WHERE id = ${userId} AND role <> 'owner'`;
  return c.json({ ok: true });
});

financeRoutes.post('/owner/suspend-user', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = Number(body.user_id);
  const nextStatus = body.suspend ? 'suspended' : 'active';
  await sql`UPDATE users SET status = ${nextStatus}, updated_at = NOW() WHERE id = ${userId} AND role <> 'owner'`;
  return c.json({ ok: true });
});

financeRoutes.post('/owner/approve-deposit', requireRole('owner'), async (c) => {
  const owner = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const reqId = Number(body.id);
  const approve = Boolean(body.approve);

  await sql.begin(async (tx) => {
    const [dep] = await tx`
      UPDATE deposit_requests
      SET status = ${approve ? 'approved' : 'rejected'}, reviewed_by = ${owner.id}, reviewed_at = NOW()
      WHERE id = ${reqId} AND status = 'pending'
      RETURNING *
    `;
    if (!dep || !approve) return;

    const [updated] = await tx`
      UPDATE users
      SET deposit_balance = deposit_balance + ${dep.amount}, updated_at = NOW()
      WHERE id = ${dep.admin_id}
      RETURNING deposit_balance::text
    `;
    await tx`
      INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
      VALUES (${dep.admin_id}, 'deposit_balance', ${dep.amount}, ${updated.deposit_balance}, 'deposit', ${dep.id}, 'Deposit Approved')
    `;
  });

  return c.json({ ok: true });
});

financeRoutes.post('/owner/approve-withdraw', requireRole('owner'), async (c) => {
  const owner = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const reqId = Number(body.id);
  const approve = Boolean(body.approve);

  await sql.begin(async (tx) => {
    const [wd] = await tx`
      UPDATE withdrawals
      SET status = ${approve ? 'approved' : 'rejected'}, reviewed_by = ${owner.id}, reviewed_at = NOW()
      WHERE id = ${reqId} AND status = 'pending'
      RETURNING *
    `;
    if (!wd) return;

    if (!approve) {
      const [refunded] = await tx`
        UPDATE users SET balance = balance + ${wd.amount}, updated_at = NOW()
        WHERE id = ${wd.user_id}
        RETURNING balance::text
      `;
      await tx`
        INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
        VALUES (${wd.user_id}, 'balance', ${wd.amount}, ${refunded.balance}, 'withdraw', ${wd.id}, 'Withdraw Rejected (Refund)')
      `;
    }
  });

  return c.json({ ok: true });
});

financeRoutes.post('/owner/approve-bank-reset', requireRole('owner'), async (c) => {
  const owner = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const reqId = Number(body.id);
  const approve = Boolean(body.approve);

  await sql.begin(async (tx) => {
    const [reqRow] = await tx`
      UPDATE bank_reset_requests
      SET status = ${approve ? 'approved' : 'rejected'}, reviewed_by = ${owner.id}, reviewed_at = NOW()
      WHERE id = ${reqId} AND status = 'pending'
      RETURNING *
    `;
    if (reqRow && approve) {
      await tx`
        UPDATE users
        SET bank_method = 'bank', bank_name = NULL, bank_account_number = NULL, bank_account_name = NULL, bank_locked = FALSE, updated_at = NOW()
        WHERE id = ${reqRow.user_id}
      `;
    }
  });

  return c.json({ ok: true });
});

financeRoutes.post('/owner/settings', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (body.deposit_rate_per_db !== undefined) {
    const val = String(Math.max(0, Number(body.deposit_rate_per_db)));
    await sql`
      INSERT INTO settings (key, value) VALUES ('deposit_rate_per_db', ${val})
      ON CONFLICT (key) DO UPDATE SET value = ${val}
    `;
  }
  return c.json({ ok: true });
});

financeRoutes.post('/owner/payment-accounts', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (body.delete_id) {
    await sql`DELETE FROM owner_payment_accounts WHERE id = ${Number(body.delete_id)}`;
    return c.json({ ok: true });
  }
  if (body.toggle_id) {
    await sql`UPDATE owner_payment_accounts SET is_active = NOT is_active WHERE id = ${Number(body.toggle_id)}`;
    return c.json({ ok: true });
  }
  const accountType = body.account_type === 'ewallet' ? 'ewallet' : 'bank';
  const bankName = String(body.bank_name || '').trim();
  const accountNumber = String(body.account_number || '').trim();
  const accountName = String(body.account_name || '').trim();
  const note = body.note ? String(body.note).trim() : null;
  if (!bankName || !accountNumber || !accountName) {
    return c.json({ ok: false, error: 'Data rekening wajib lengkap' }, 400);
  }
  const [acc] = await sql`
    INSERT INTO owner_payment_accounts (account_type, bank_name, account_number, account_name, note)
    VALUES (${accountType}, ${bankName}, ${accountNumber}, ${accountName}, ${note})
    RETURNING *
  `;
  return c.json({ ok: true, account: acc });
});

financeRoutes.post('/owner/set-badge', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = Number(body.user_id);
  const badge = body.badge ? String(body.badge).trim() : null;
  await sql`UPDATE users SET admin_badge = ${badge}, updated_at = NOW() WHERE id = ${userId}`;
  return c.json({ ok: true });
});

financeRoutes.post('/owner/reset-password', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = Number(body.user_id);
  const newPass = String(body.new_password || '');
  if (newPass.length < 5) return c.json({ ok: false, error: 'Password minimal 5 karakter' }, 400);

  const hash = await hashPassword(newPass);
  await sql`UPDATE users SET password_hash = ${hash}, updated_at = NOW() WHERE id = ${userId}`;
  return c.json({ ok: true });
});

financeRoutes.post('/owner/create-user', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const fullName = String(body.full_name || username).trim();
  const password = String(body.password || '');
  const role = body.role === 'admin' ? 'admin' : 'user';
  const roomName = String(body.room_name || '').trim();

  if (username.length < 3 || /\s/.test(username) || password.length < 5) {
    return c.json({ ok: false, error: 'Username min 3 karakter tanpa spasi dan password min 5 karakter' }, 400);
  }

  const exists = await sql`SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) LIMIT 1`;
  if (exists.length > 0) {
    return c.json({ ok: false, error: 'Username sudah terdaftar' }, 409);
  }

  const hash = await hashPassword(password);
  const token = generateApiToken();

  const created = await sql.begin(async (tx) => {
    const [u] = await tx`
      INSERT INTO users (username, full_name, password_hash, role, status, api_token)
      VALUES (${username}, ${fullName}, ${hash}, ${role}, 'active', ${token})
      RETURNING id, username, full_name, role, status
    `;
    if (role === 'admin') {
      await tx`
        INSERT INTO rooms (creator_id, name, status, rate_per_msg, delay_seconds, max_followers)
        VALUES (${u.id}, ${roomName || `Room ${u.username}`}, 'closed', 750, 3, 20)
      `;
    }
    return u;
  });

  return c.json({ ok: true, user: created });
});

financeRoutes.post('/owner/update-username', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = Number(body.user_id);
  const newUsername = String(body.new_username || '').trim();

  if (!userId || newUsername.length < 3 || /\s/.test(newUsername)) {
    return c.json({ ok: false, error: 'Username baru minimal 3 karakter tanpa spasi' }, 400);
  }

  const dup = await sql`
    SELECT id FROM users WHERE LOWER(username) = LOWER(${newUsername}) AND id <> ${userId} LIMIT 1
  `;
  if (dup.length > 0) {
    return c.json({ ok: false, error: 'Username sudah digunakan oleh akun lain' }, 409);
  }

  await sql`UPDATE users SET username = ${newUsername}, updated_at = NOW() WHERE id = ${userId}`;
  return c.json({ ok: true });
});

financeRoutes.get('/owner/telegram-config', requireRole('owner'), async (c) => {
  const cfg = await getTelegramConfig();
  const rooms = await sql`
    SELECT id, name, status, telegram_chat_id::text, telegram_group_title
    FROM rooms
    ORDER BY id ASC
  `;
  const maskedToken = cfg.token
    ? cfg.token.slice(0, 6) + '***' + cfg.token.slice(-4)
    : '';
  return c.json({
    ok: true,
    connected: Boolean(cfg.token),
    bot_username: cfg.botUsername,
    masked_token: maskedToken,
    owner_chat_id: cfg.ownerChatId,
    result_retention_days: cfg.resultRetentionDays,
    notify_flags: cfg.notifyFlags,
    rooms,
  });
});

financeRoutes.post('/owner/telegram-config', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const current = await getTelegramConfig();
  const newToken = String(body.bot_token || '').trim();
  const ownerChatId = String(body.owner_chat_id ?? current.ownerChatId ?? '').trim();
  const notifyFlags = body.notify_flags || current.notifyFlags;
  const retentionInput = body.result_retention_days;
  const retentionDays =
    retentionInput !== undefined && retentionInput !== null && Number.isFinite(Number(retentionInput))
      ? Math.max(0, Math.min(365, Math.floor(Number(retentionInput))))
      : current.resultRetentionDays;

  const upsertSetting = async (key: string, value: string) => {
    await sql`
      INSERT INTO settings (key, value) VALUES (${key}, ${value})
      ON CONFLICT (key) DO UPDATE SET value = ${value}
    `;
  };

  let botUsername = current.botUsername;
  if (newToken) {
    const meRes: any = await callTg('getMe', {}, newToken);
    if (!meRes?.ok || !meRes?.result?.username) {
      return c.json({ ok: false, error: 'Bot Token tidak valid atau gagal terhubung ke Telegram' }, 400);
    }
    botUsername = String(meRes.result.username);
    const secret = current.secret || crypto.randomBytes(24).toString('hex');
    const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL || 'https://blastingwa.my.id/api/telegram/webhook';
    const whRes: any = await callTg(
      'setWebhook',
      { url: webhookUrl, secret_token: secret },
      newToken
    );
    if (!whRes?.ok) {
      return c.json({ ok: false, error: whRes?.description || 'Gagal mendaftarkan webhook Telegram' }, 400);
    }
    await upsertSetting('telegram_bot_token', newToken);
    await upsertSetting('telegram_bot_username', botUsername);
    await upsertSetting('telegram_webhook_secret', secret);
  }

  await upsertSetting('telegram_owner_chat_id', ownerChatId);
  await upsertSetting('telegram_notify_flags', JSON.stringify(notifyFlags));
  await upsertSetting('telegram_result_retention_days', String(retentionDays));

  return c.json({
    ok: true,
    connected: Boolean(newToken || current.token),
    bot_username: botUsername,
    result_retention_days: retentionDays,
  });
});

financeRoutes.post('/owner/telegram-test', requireRole('owner'), async (c) => {
  const cfg = await getTelegramConfig();
  if (!cfg.token) return c.json({ ok: false, error: 'Bot Token belum dikonfigurasi' }, 400);
  if (!cfg.ownerChatId) return c.json({ ok: false, error: 'Isi Chat ID Owner / Grup terlebih dahulu' }, 400);

  const res: any = await sendTgMessage(
    cfg.ownerChatId,
    '<b>Tes Koneksi Bot Telegram</b>\nBot berhasil terhubung dengan sistem BlastingWA.'
  );
  if (!res?.ok) {
    return c.json({ ok: false, error: res?.description || 'Gagal mengirim pesan tes ke Chat ID tersebut' }, 400);
  }
  const updatedCfg = await getTelegramConfig();
  const migratedChatId = updatedCfg.ownerChatId && updatedCfg.ownerChatId !== cfg.ownerChatId
    ? updatedCfg.ownerChatId
    : null;
  return c.json({ ok: true, migrated_chat_id: migratedChatId });
});

financeRoutes.post('/owner/telegram-disconnect', requireRole('owner'), async (c) => {
  const cfg = await getTelegramConfig();
  if (cfg.token) {
    await callTg('deleteWebhook', {}, cfg.token);
  }
  await sql`
    DELETE FROM settings
    WHERE key IN ('telegram_bot_token', 'telegram_bot_username', 'telegram_webhook_secret')
  `;
  return c.json({ ok: true });
});

financeRoutes.post('/owner/telegram-unbind-room', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const roomId = Number(body.room_id);
  await sql`
    UPDATE rooms SET telegram_chat_id = NULL, telegram_group_title = NULL
    WHERE id = ${roomId}
  `;
  return c.json({ ok: true });
});

financeRoutes.get('/telegram-results', requireRole('owner', 'admin'), async (c) => {
  await runTelegramResultCleanup().catch(() => {});
  const user = c.get('user');
  const cfg = await getTelegramConfig();
  const range = (c.req.query('range') || '7d').toLowerCase();
  const roomIdParam = Number(c.req.query('room_id') || 0);

  let startDate = getWibDate(-6);
  let endDate = getWibDate(0);
  if (range === 'today') {
    startDate = getWibDate(0);
    endDate = getWibDate(0);
  } else if (range === 'yesterday') {
    startDate = getWibDate(-1);
    endDate = getWibDate(-1);
  } else if (range === 'all') {
    startDate = '2020-01-01';
    endDate = getWibDate(1);
  }

  const accessibleRooms =
    user.role === 'owner'
      ? await sql`SELECT id, name, rate_per_msg, telegram_chat_id::text, telegram_group_title FROM rooms ORDER BY id ASC`
      : await sql`SELECT id, name, rate_per_msg, telegram_chat_id::text, telegram_group_title FROM rooms WHERE creator_id = ${user.id} ORDER BY id ASC`;

  const roomIds = accessibleRooms.map((r) => Number(r.id));
  if (user.role !== 'owner' && roomIds.length === 0) {
    return c.json({
      ok: true,
      retention_days: cfg.resultRetentionDays,
      rooms: [],
      per_user: [],
      logs: [],
      totals: { verified_db: 0, pending_db: 0, rejected_db: 0, estimated_pay: 0 },
    });
  }

  const filterByRoom = roomIdParam > 0 && (user.role === 'owner' || roomIds.includes(roomIdParam));

  const perUserRows =
    user.role === 'owner'
      ? filterByRoom
        ? await sql`
            SELECT
              tr.tg_user_id::text,
              tr.tg_username,
              COALESCE(tr.room_id, r.id) AS room_id,
              COALESCE(r.name, tr.chat_title, 'Grup Belum Terikat') AS room_name,
              COALESCE(r.rate_per_msg, 0)::numeric AS rate_per_msg,
              COALESCE(SUM(CASE WHEN tr.status = 'VERIFIED' THEN tr.verified_qty ELSE 0 END), 0)::bigint AS verified_db,
              COALESCE(SUM(CASE WHEN tr.status = 'PENDING' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS pending_db,
              COALESCE(SUM(CASE WHEN tr.status = 'REJECTED' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS rejected_db
            FROM telegram_results tr
            LEFT JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
            WHERE tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
              AND COALESCE(tr.room_id, r.id) = ${roomIdParam}
            GROUP BY tr.tg_user_id, tr.tg_username, COALESCE(tr.room_id, r.id), COALESCE(r.name, tr.chat_title, 'Grup Belum Terikat'), COALESCE(r.rate_per_msg, 0)
            ORDER BY verified_db DESC, pending_db DESC
          `
        : await sql`
            SELECT
              tr.tg_user_id::text,
              tr.tg_username,
              COALESCE(tr.room_id, r.id) AS room_id,
              COALESCE(r.name, tr.chat_title, 'Grup Belum Terikat') AS room_name,
              COALESCE(r.rate_per_msg, 0)::numeric AS rate_per_msg,
              COALESCE(SUM(CASE WHEN tr.status = 'VERIFIED' THEN tr.verified_qty ELSE 0 END), 0)::bigint AS verified_db,
              COALESCE(SUM(CASE WHEN tr.status = 'PENDING' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS pending_db,
              COALESCE(SUM(CASE WHEN tr.status = 'REJECTED' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS rejected_db
            FROM telegram_results tr
            LEFT JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
            WHERE tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
            GROUP BY tr.tg_user_id, tr.tg_username, COALESCE(tr.room_id, r.id), COALESCE(r.name, tr.chat_title, 'Grup Belum Terikat'), COALESCE(r.rate_per_msg, 0)
            ORDER BY verified_db DESC, pending_db DESC
          `
      : filterByRoom
        ? await sql`
            SELECT
              tr.tg_user_id::text,
              tr.tg_username,
              r.id AS room_id,
              r.name AS room_name,
              r.rate_per_msg::numeric AS rate_per_msg,
              COALESCE(SUM(CASE WHEN tr.status = 'VERIFIED' THEN tr.verified_qty ELSE 0 END), 0)::bigint AS verified_db,
              COALESCE(SUM(CASE WHEN tr.status = 'PENDING' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS pending_db,
              COALESCE(SUM(CASE WHEN tr.status = 'REJECTED' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS rejected_db
            FROM telegram_results tr
            JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
            WHERE r.creator_id = ${user.id} AND r.id = ${roomIdParam}
              AND tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
            GROUP BY tr.tg_user_id, tr.tg_username, r.id, r.name, r.rate_per_msg
            ORDER BY verified_db DESC, pending_db DESC
          `
        : await sql`
            SELECT
              tr.tg_user_id::text,
              tr.tg_username,
              r.id AS room_id,
              r.name AS room_name,
              r.rate_per_msg::numeric AS rate_per_msg,
              COALESCE(SUM(CASE WHEN tr.status = 'VERIFIED' THEN tr.verified_qty ELSE 0 END), 0)::bigint AS verified_db,
              COALESCE(SUM(CASE WHEN tr.status = 'PENDING' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS pending_db,
              COALESCE(SUM(CASE WHEN tr.status = 'REJECTED' THEN tr.claimed_qty ELSE 0 END), 0)::bigint AS rejected_db
            FROM telegram_results tr
            JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
            WHERE r.creator_id = ${user.id}
              AND tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
            GROUP BY tr.tg_user_id, tr.tg_username, r.id, r.name, r.rate_per_msg
            ORDER BY verified_db DESC, pending_db DESC
          `;

  const perUser = perUserRows.map((row) => {
    const verifiedDb = Number(row.verified_db || 0);
    const pendingDb = Number(row.pending_db || 0);
    const rejectedDb = Number(row.rejected_db || 0);
    const rate = Number(row.rate_per_msg || 0);
    return {
      tg_user_id: row.tg_user_id,
      tg_username: row.tg_username,
      room_id: row.room_id ? Number(row.room_id) : null,
      room_name: row.room_name,
      rate_per_msg: rate,
      verified_db: verifiedDb,
      pending_db: pendingDb,
      rejected_db: rejectedDb,
      estimated_pay: verifiedDb * rate,
    };
  });

  const totals = perUser.reduce(
    (acc, r) => ({
      verified_db: acc.verified_db + r.verified_db,
      pending_db: acc.pending_db + r.pending_db,
      rejected_db: acc.rejected_db + r.rejected_db,
      estimated_pay: acc.estimated_pay + r.estimated_pay,
    }),
    { verified_db: 0, pending_db: 0, rejected_db: 0, estimated_pay: 0 }
  );

  const logs =
    user.role === 'owner'
      ? await sql`
          SELECT
            tr.id::bigint,
            tr.tg_username,
            tr.phone_target,
            tr.claimed_qty,
            tr.verified_qty,
            tr.status,
            tr.reviewed_by,
            tr.report_date::text,
            tr.created_at,
            COALESCE(r.name, tr.chat_title, 'Grup') AS room_name
          FROM telegram_results tr
          LEFT JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
          WHERE tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
            ${filterByRoom ? sql`AND COALESCE(tr.room_id, r.id) = ${roomIdParam}` : sql``}
          ORDER BY tr.id DESC
          LIMIT 100
        `
      : await sql`
          SELECT
            tr.id::bigint,
            tr.tg_username,
            tr.phone_target,
            tr.claimed_qty,
            tr.verified_qty,
            tr.status,
            tr.reviewed_by,
            tr.report_date::text,
            tr.created_at,
            r.name AS room_name
          FROM telegram_results tr
          JOIN rooms r ON r.id = tr.room_id OR (tr.room_id IS NULL AND r.telegram_chat_id = tr.chat_id)
          WHERE r.creator_id = ${user.id}
            AND tr.report_date >= ${startDate}::date AND tr.report_date <= ${endDate}::date
            ${filterByRoom ? sql`AND r.id = ${roomIdParam}` : sql``}
          ORDER BY tr.id DESC
          LIMIT 100
        `;

  return c.json({
    ok: true,
    retention_days: cfg.resultRetentionDays,
    rooms: accessibleRooms,
    per_user: perUser,
    logs,
    totals,
  });
});

financeRoutes.post('/owner/telegram-results/reset', requireRole('owner'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const mode = body.mode === 'all' ? 'all' : 'expired';
  if (mode === 'all') {
    const deleted = await sql`DELETE FROM telegram_results RETURNING id`;
    return c.json({ ok: true, deleted: deleted.length });
  }
  const deleted = await runTelegramResultCleanup(true);
  return c.json({ ok: true, deleted });
});
