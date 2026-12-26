import { Hono } from 'hono';
import { sql } from '../db';
import { authenticate, requireRole } from '../middleware/auth';
import { normalizePhone, renderMessageTemplate } from '../lib/crypto';
import { notifyRoomClosedToTelegram } from '../services/telegram';

export const roomRoutes = new Hono();
const MAX_ROOMS_PER_CREATOR = 5;

roomRoutes.use('*', authenticate);

async function canManageRoom(user: any, roomId: number) {
  const [room] = await sql`SELECT * FROM rooms WHERE id = ${roomId} LIMIT 1`;
  if (!room) return null;
  if (user.role === 'owner' || room.creator_id === user.id) return room;
  return false;
}

roomRoutes.get('/dashboard', async (c) => {
  const user = c.get('user');
  const activeRoomIdParam = Number(c.req.query('room_id') || 0);

  const [setting] = await sql`SELECT value FROM settings WHERE key = 'deposit_rate_per_db' LIMIT 1`;
  const depositRate = Number(setting?.value || 100);

  const openRooms = await sql`
    SELECT r.*, u.username AS creator_name, u.full_name AS creator_full_name, u.role AS creator_role, u.admin_badge AS creator_badge,
           (SELECT COUNT(*)::int FROM room_followers rf WHERE rf.room_id = r.id) AS follower_count,
           (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'ready') AS ready_count,
           (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'sent') AS sent_count,
           (SELECT ROUND(AVG(score)::numeric, 1)::text FROM admin_ratings ar WHERE ar.admin_id = r.creator_id) AS avg_rating,
           (SELECT COUNT(*)::int FROM admin_ratings ar WHERE ar.admin_id = r.creator_id) AS rating_count,
           (SELECT score FROM admin_ratings ar WHERE ar.admin_id = r.creator_id AND ar.user_id = ${user.id} LIMIT 1) AS my_rating,
           EXISTS(SELECT 1 FROM room_followers rf WHERE rf.room_id = r.id AND rf.user_id = ${user.id}) AS is_following
    FROM rooms r
    JOIN users u ON u.id = r.creator_id
    WHERE r.status = 'open' AND u.status = 'active'
    ORDER BY r.id DESC
  `;

  const allRoomsForOwner =
    user.role === 'owner'
      ? await sql`
          SELECT r.*, u.username AS creator_name,
                 (SELECT COUNT(*)::int FROM room_followers rf WHERE rf.room_id = r.id) AS follower_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'ready') AS ready_count
          FROM rooms r
          JOIN users u ON u.id = r.creator_id
          ORDER BY r.id DESC
        `
      : [];

  const myRooms =
    user.role === 'owner' || user.role === 'admin'
      ? await sql`
          SELECT r.*, u.username AS creator_name,
                 (SELECT COUNT(*)::int FROM room_followers rf WHERE rf.room_id = r.id) AS follower_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'ready') AS ready_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'processing') AS processing_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'sent') AS sent_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'non_wa') AS non_wa_count,
                 (SELECT COUNT(*)::int FROM queue q WHERE q.room_id = r.id AND q.status = 'failed') AS failed_count,
                 (SELECT ROUND(AVG(score)::numeric, 1)::text FROM admin_ratings ar WHERE ar.admin_id = r.creator_id) AS avg_rating,
                 (SELECT COUNT(*)::int FROM admin_ratings ar WHERE ar.admin_id = r.creator_id) AS rating_count
          FROM rooms r
          JOIN users u ON u.id = r.creator_id
          WHERE r.creator_id = ${user.id}
          ORDER BY r.id DESC
        `
      : [];

  const selectedRoom =
    myRooms.find((r) => r.id === activeRoomIdParam) || myRooms[0] || null;

  let activeRoomQueue: any[] = [];
  let activeRoomSent: any[] = [];
  let activeRoomFailed: any[] = [];
  let roomFollowers: any[] = [];
  let roomPaymentRequests: any[] = [];

  if (selectedRoom && (user.role === 'owner' || user.role === 'admin')) {
    activeRoomQueue = await sql`
      SELECT q.id, q.phone, q.target_name, q.status, q.assigned_device_code, q.claimed_at, u.username AS worker_username
      FROM queue q
      LEFT JOIN users u ON u.id = q.assigned_user_id
      WHERE q.room_id = ${selectedRoom.id} AND q.status IN ('ready', 'processing')
      ORDER BY q.status DESC, q.id ASC
      LIMIT 25
    `;
    activeRoomSent = await sql`
      SELECT q.id, q.phone, q.target_name, q.status, q.assigned_device_code, q.reported_at, u.username AS worker_username
      FROM queue q
      LEFT JOIN users u ON u.id = q.assigned_user_id
      WHERE q.room_id = ${selectedRoom.id} AND q.status = 'sent'
      ORDER BY q.reported_at DESC
      LIMIT 25
    `;
    activeRoomFailed = await sql`
      SELECT q.id, q.phone, q.status
      FROM queue q
      WHERE q.room_id = ${selectedRoom.id} AND q.status IN ('failed', 'non_wa')
      ORDER BY q.reported_at DESC
      LIMIT 50
    `;
    roomFollowers = await sql`
      SELECT u.id, u.username, u.full_name, u.bank_method, u.bank_name, u.bank_account_number, u.bank_account_name, u.total_sent,
             r.name AS room_name,
             (SELECT COUNT(*)::int FROM devices d WHERE d.user_id = u.id) AS device_count
      FROM room_followers rf
      JOIN users u ON u.id = rf.user_id
      JOIN rooms r ON r.id = rf.room_id
      WHERE r.creator_id = ${user.id}
      ORDER BY rf.joined_at DESC
    `;
    roomPaymentRequests = await sql`
      SELECT rp.*, u.username, r.name AS room_name
      FROM room_payment_requests rp
      JOIN users u ON u.id = rp.user_id
      JOIN rooms r ON r.id = rp.room_id
      WHERE rp.admin_id = ${user.id}
      ORDER BY rp.id DESC
      LIMIT 50
    `;
  }

  const devices = await sql`
    SELECT id, device_code, last_room_id, sent_today, last_reset_date, last_seen_at
    FROM devices
    WHERE user_id = ${user.id}
    ORDER BY last_seen_at DESC
  `;

  const manualTasks = await sql`
    SELECT q.id, q.room_id, q.phone, q.target_name, q.var1, q.var2, q.var3, q.var4, q.var5,
           q.var6, q.var7, q.var8, q.var9, q.var10, q.custom_message, q.claimed_at,
           r.name AS room_name, r.rate_per_msg
    FROM queue q
    JOIN rooms r ON r.id = q.room_id
    WHERE q.assigned_user_id = ${user.id}
      AND q.assigned_device_code = 'manual-web'
      AND q.status = 'processing'
    ORDER BY q.claimed_at ASC
    LIMIT 20
  `;

  const activeTemplates =
    manualTasks.length > 0
      ? await sql`SELECT room_id, content FROM templates WHERE room_id = ANY(${manualTasks.map((t) => t.room_id)}) AND is_active = TRUE`
      : [];

  const manualTasksWithMsg = manualTasks.map((t) => {
    const roomTpls = activeTemplates.filter((tp) => tp.room_id === t.room_id);
    const rawTpl =
      t.custom_message ||
      (roomTpls.length > 0 ? roomTpls[Math.floor(Math.random() * roomTpls.length)].content : 'Halo {nama}.');
    return {
      ...t,
      rendered_message: renderMessageTemplate(rawTpl, {
        nama: t.target_name,
        var1: t.var1,
        var2: t.var2,
        var3: t.var3,
        var4: t.var4,
        var5: t.var5,
        var6: t.var6,
        var7: t.var7,
        var8: t.var8,
        var9: t.var9,
        var10: t.var10,
      }),
    };
  });

  const topWorkers = await sql`
    SELECT u.username, u.full_name, u.total_sent,
           (SELECT r.name FROM room_followers rf JOIN rooms r ON r.id = rf.room_id WHERE rf.user_id = u.id LIMIT 1) AS active_room_name
    FROM users u
    WHERE u.role = 'user' AND u.status = 'active'
    ORDER BY u.total_sent DESC
    LIMIT 10
  `;

  const paymentAccounts = await sql`
    SELECT id, account_type, bank_name, account_number, account_name, note, is_active
    FROM owner_payment_accounts
    WHERE is_active = TRUE
    ORDER BY id ASC
  `;

  const myWithdrawals = await sql`
    SELECT id, amount::text, bank_snapshot, status, created_at
    FROM withdrawals
    WHERE user_id = ${user.id}
    ORDER BY id DESC
    LIMIT 20
  `;

  const myRoomPaymentRequests = await sql`
    SELECT rp.*, r.name AS room_name
    FROM room_payment_requests rp
    JOIN rooms r ON r.id = rp.room_id
    WHERE rp.user_id = ${user.id}
    ORDER BY rp.id DESC
    LIMIT 20
  `;

  const [{ total_ready_global }] = await sql`
    SELECT COUNT(*)::int AS total_ready_global
    FROM queue q JOIN rooms r ON r.id = q.room_id
    WHERE q.status = 'ready' AND r.status = 'open'
  `;

  return c.json({
    ok: true,
    user,
    depositRate,
    totalReadyGlobal: total_ready_global || 0,
    openRooms,
    myRooms,
    allRoomsForOwner,
    selectedRoom,
    activeRoomQueue,
    activeRoomSent,
    activeRoomFailed,
    roomFollowers,
    roomPaymentRequests,
    devices,
    manualTasks: manualTasksWithMsg,
    topWorkers,
    paymentAccounts,
    myWithdrawals,
    myRoomPaymentRequests,
  });
});

roomRoutes.delete('/devices/:id', async (c) => {
  const user = c.get('user');
  const deviceId = Number(c.req.param('id'));
  await sql`DELETE FROM devices WHERE id = ${deviceId} AND user_id = ${user.id}`;
  return c.json({ ok: true });
});

roomRoutes.post('/rooms', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  if (!name) return c.json({ ok: false, error: 'Nama ruangan wajib diisi' }, 400);

  const [{ count }] = await sql`
    SELECT COUNT(*)::int AS count FROM rooms WHERE creator_id = ${user.id}
  `;
  if (count >= MAX_ROOMS_PER_CREATOR) {
    return c.json({ ok: false, error: `Maksimal ${MAX_ROOMS_PER_CREATOR} ruangan per akun` }, 400);
  }

  const rate = Math.max(0, Number(body.rate_per_msg ?? 750));
  const delay = Math.max(1, Number(body.delay_seconds ?? 3));
  const maxFollowers = Math.max(1, Number(body.max_followers ?? 20));
  const rulesNote = body.rules_note ? String(body.rules_note).trim() : null;

  const [room] = await sql`
    INSERT INTO rooms (creator_id, name, status, rate_per_msg, delay_seconds, max_followers, rules_note)
    VALUES (${user.id}, ${name}, 'open', ${rate}, ${delay}, ${maxFollowers}, ${rulesNote})
    RETURNING *
  `;
  return c.json({ ok: true, room });
});

roomRoutes.post('/rooms/:id/settings', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const body = await c.req.json().catch(() => ({}));
  const name = body.name ? String(body.name).trim() : room.name;
  const rate = body.rate_per_msg !== undefined ? Math.max(0, Number(body.rate_per_msg)) : room.rate_per_msg;
  const delay = body.delay_seconds !== undefined ? Math.max(1, Number(body.delay_seconds)) : room.delay_seconds;
  const maxFollowers =
    body.max_followers !== undefined ? Math.max(1, Number(body.max_followers)) : room.max_followers;
  const rulesNote = body.rules_note !== undefined ? String(body.rules_note).trim() : room.rules_note;
  const watchEnabled = body.watch_enabled !== undefined ? Boolean(body.watch_enabled) : room.watch_enabled;
  const watchPhone =
    body.watch_phone !== undefined
      ? body.watch_phone
        ? normalizePhone(String(body.watch_phone))
        : null
      : room.watch_phone;
  const watchMessage =
    body.watch_message !== undefined ? String(body.watch_message).trim() : room.watch_message;
  const watchMode = body.watch_mode === 'periodic' ? 'periodic' : 'idle';
  const watchIntervalMinutes =
    body.watch_interval_minutes !== undefined
      ? Math.max(1, Number(body.watch_interval_minutes || 15))
      : Number(room.watch_interval_minutes || 15);

  if (watchEnabled && !watchPhone) {
    return c.json({ ok: false, error: 'Nomor WA Pantau wajib diisi jika saklar pantau ON' }, 400);
  }

  const [updated] = await sql`
    UPDATE rooms
    SET name = ${name},
        rate_per_msg = ${rate},
        delay_seconds = ${delay},
        max_followers = ${maxFollowers},
        rules_note = ${rulesNote},
        watch_enabled = ${watchEnabled},
        watch_phone = ${watchPhone},
        watch_message = ${watchMessage},
        watch_mode = ${watchMode},
        watch_interval_minutes = ${watchIntervalMinutes}
    WHERE id = ${roomId}
    RETURNING *
  `;

  if (watchEnabled && (!room.watch_enabled || room.watch_phone !== watchPhone)) {
    await sql`
      UPDATE watch_sessions
      SET status = 'expired'
      WHERE room_id = ${roomId} AND status IN ('pending', 'done')
    `;
  }

  return c.json({ ok: true, room: updated });
});

roomRoutes.post('/rooms/:id/open', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const [updated] = await sql`
    UPDATE rooms
    SET status = 'open', shift_started_at = NOW(), closed_at = NULL
    WHERE id = ${roomId}
    RETURNING *
  `;
  return c.json({ ok: true, room: updated });
});

export async function closeRoomAndResetQueue(roomId: number) {
  return await sql.begin(async (tx) => {
    const [room] = await tx`
      UPDATE rooms SET status = 'closed', closed_at = NOW()
      WHERE id = ${roomId}
      RETURNING *
    `;
    if (!room) return null;

    await tx`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL
      WHERE room_id = ${roomId} AND status = 'processing'
    `;
    await tx`DELETE FROM room_followers WHERE room_id = ${roomId}`;

    const [stats] = await tx`
      SELECT
        COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
        COUNT(*) FILTER (WHERE status = 'non_wa')::int AS non_wa,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE status = 'ready')::int AS ready
      FROM queue WHERE room_id = ${roomId}
    `;

    return { room, stats };
  });
}

roomRoutes.post('/rooms/:id/close', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const closed = await closeRoomAndResetQueue(roomId);
  if (closed?.room?.telegram_chat_id) {
    await notifyRoomClosedToTelegram(closed.room.telegram_chat_id, closed.room.name, closed.stats);
  }
  return c.json({ ok: true, ...closed });
});

roomRoutes.get('/rooms/:id/export-excel', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (!room) return c.text('Akses ditolak', 403);

  const rows = await sql`
    SELECT q.id, q.phone, q.target_name, q.var1, q.status, q.assigned_device_code, q.error_note,
           COALESCE(q.reported_at, q.claimed_at, q.created_at) AS waktu
    FROM queue q
    WHERE q.room_id = ${roomId}
    ORDER BY q.id ASC
  `;

  const escHtml = (v: unknown) =>
    String(v == null ? '' : v)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');

  const statusStyle: Record<string, string> = {
    sent: 'background:#dcfce7;color:#166534;font-weight:bold;',
    non_wa: 'background:#f3f4f6;color:#374151;font-weight:bold;',
    failed: 'background:#fee2e2;color:#991b1b;font-weight:bold;',
    processing: 'background:#fef3c7;color:#92400e;font-weight:bold;',
    ready: 'background:#dbeafe;color:#1e40af;font-weight:bold;',
  };

  const statusLabel: Record<string, string> = {
    sent: 'terkirim',
    non_wa: 'non_wa',
    failed: 'gagal',
    processing: 'proses',
    ready: 'ready',
  };

  const bodyRows = rows
    .map((r) => {
      const st = String(r.status || '');
      const css = statusStyle[st] || '';
      const lbl = statusLabel[st] || st;
      const waktu = r.waktu ? new Date(r.waktu).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '-';
      return `<tr>
        <td style="text-align:center;">${escHtml(r.id)}</td>
        <td style="mso-number-format:'\\@';font-weight:bold;">${escHtml(r.phone)}</td>
        <td style="text-align:center;">${escHtml(r.target_name || '-')}</td>
        <td>${escHtml(r.var1 || '-')}</td>
        <td style="text-align:center;${css}">${escHtml(lbl)}</td>
        <td style="text-align:center;">${escHtml(r.assigned_device_code || '-')}</td>
        <td style="text-align:center;">${escHtml(r.error_note || '-')}</td>
        <td style="text-align:center;">${escHtml(waktu)}</td>
      </tr>`;
    })
    .join('');

  const xlsHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11pt; }
  th { background-color: #f1f5f9; color: #334155; font-weight: bold; border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  td { border: 1px solid #cbd5e1; padding: 6px 10px; vertical-align: middle; }
</style>
</head>
<body>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Nomor WA</th>
        <th>Nama</th>
        <th>Var1</th>
        <th>Status</th>
        <th>Device</th>
        <th>Catatan</th>
        <th>Update (WIB)</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
</body>
</html>`;

  return new Response('\uFEFF' + xlsHtml, {
    headers: {
      'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
      'Content-Disposition': `attachment; filename="laporan_blastwa_room_${roomId}.xls"`,
    },
  });
});

roomRoutes.get('/rooms/:id/export-failed', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (!room) return c.text('Akses ditolak', 403);

  const rows = await sql`
    SELECT phone, status FROM queue
    WHERE room_id = ${roomId} AND status IN ('failed', 'non_wa')
    ORDER BY reported_at DESC
  `;
  const csv = ['Nomor WA,Status', ...rows.map((r) => `${r.phone},${r.status}`)].join('\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gagal_nonwa_room_${roomId}.csv"`,
    },
  });
});

roomRoutes.get('/rooms/:id/templates', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const templates = await sql`SELECT * FROM templates WHERE room_id = ${roomId} ORDER BY id DESC`;
  return c.json({ ok: true, templates });
});

roomRoutes.post('/rooms/:id/templates', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const body = await c.req.json().catch(() => ({}));
  if (body.delete_id) {
    await sql`DELETE FROM templates WHERE id = ${Number(body.delete_id)} AND room_id = ${roomId}`;
    return c.json({ ok: true });
  }

  const title = String(body.title || 'Template').trim();
  const content = String(body.content || '').trim();
  if (!content) return c.json({ ok: false, error: 'Isi template wajib diisi' }, 400);

  const [tpl] = await sql`
    INSERT INTO templates (room_id, title, content, is_active)
    VALUES (${roomId}, ${title}, ${content}, TRUE)
    RETURNING *
  `;
  return c.json({ ok: true, template: tpl });
});

roomRoutes.post('/rooms/:id/import-db', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const body = await c.req.json().catch(() => ({}));
  const rawLines = String(body.numbers || '').split(/\r?\n/);
  const items: Array<{
    phone: string;
    target_name: string | null;
    var1: string | null;
    var2: string | null;
    var3: string | null;
    var4: string | null;
    var5: string | null;
    var6: string | null;
    var7: string | null;
    var8: string | null;
    var9: string | null;
    var10: string | null;
  }> = [];
  const seen = new Set<string>();

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = trimmed.includes('\t')
      ? trimmed.split('\t')
      : trimmed.includes('|')
        ? trimmed.split('|')
        : trimmed.split(';');
    const phone = normalizePhone((cols[0] || '').trim());
    if (phone.length < 8 || seen.has(phone)) continue;
    seen.add(phone);
    const getCol = (idx: number) => (cols[idx] ? cols[idx].trim() || null : null);
    items.push({
      phone,
      target_name: getCol(1),
      var1: getCol(1),
      var2: getCol(2),
      var3: getCol(3),
      var4: getCol(4),
      var5: getCol(5),
      var6: getCol(6),
      var7: getCol(7),
      var8: getCol(8),
      var9: getCol(9),
      var10: getCol(10),
    });
  }

  if (items.length === 0) {
    return c.json({ ok: false, error: 'Tidak ada nomor valid untuk diimpor' }, 400);
  }

  const [setting] = await sql`SELECT value FROM settings WHERE key = 'deposit_rate_per_db' LIMIT 1`;
  const ratePerDb = Number(setting?.value || 100);
  const totalCost = user.role === 'owner' ? 0 : items.length * ratePerDb;

  try {
    const result = await sql.begin(async (tx) => {
      if (totalCost > 0) {
        const [debited] = await tx`
          UPDATE users
          SET deposit_balance = deposit_balance - ${totalCost}, updated_at = NOW()
          WHERE id = ${user.id} AND deposit_balance >= ${totalCost}
          RETURNING deposit_balance::text
        `;
        if (!debited) {
          throw new Error(`INSUFFICIENT_DEPOSIT:${totalCost}`);
        }
        await tx`
          INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
          VALUES (${user.id}, 'deposit_balance', ${-totalCost}, ${debited.deposit_balance}, 'import_db', ${roomId}, ${`Import ${items.length} nomor`})
        `;
      }

      const phones = items.map((i) => i.phone);
      const names = items.map((i) => i.target_name);
      const v1s = items.map((i) => i.var1);
      const v2s = items.map((i) => i.var2);
      const v3s = items.map((i) => i.var3);
      const v4s = items.map((i) => i.var4);
      const v5s = items.map((i) => i.var5);
      const v6s = items.map((i) => i.var6);
      const v7s = items.map((i) => i.var7);
      const v8s = items.map((i) => i.var8);
      const v9s = items.map((i) => i.var9);
      const v10s = items.map((i) => i.var10);
      await tx`
        INSERT INTO queue (room_id, phone, target_name, var1, var2, var3, var4, var5, var6, var7, var8, var9, var10, status)
        SELECT ${roomId}, p, n, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, 'ready'
        FROM UNNEST(
          ${phones}::text[], ${names}::text[], ${v1s}::text[], ${v2s}::text[], ${v3s}::text[],
          ${v4s}::text[], ${v5s}::text[], ${v6s}::text[], ${v7s}::text[], ${v8s}::text[],
          ${v9s}::text[], ${v10s}::text[]
        ) AS t(p, n, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10)
      `;
      return { inserted: items.length, cost: totalCost };
    });

    return c.json({ ok: true, ...result });
  } catch (err: any) {
    if (String(err.message).startsWith('INSUFFICIENT_DEPOSIT:')) {
      return c.json(
        { ok: false, error: `Saldo deposit tidak mencukupi (butuh Rp ${totalCost.toLocaleString('id-ID')})` },
        400
      );
    }
    throw err;
  }
});

roomRoutes.post('/rooms/:id/queue/action', requireRole('owner', 'admin'), async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const room = await canManageRoom(user, roomId);
  if (room === null) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);
  if (room === false) return c.json({ ok: false, error: 'Akses ditolak' }, 403);

  const body = await c.req.json().catch(() => ({}));
  const action = String(body.action || '');

  if (action === 'reset_processing') {
    await sql`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL
      WHERE room_id = ${roomId} AND status = 'processing'
    `;
  } else if (action === 'retry_all_failed') {
    await sql`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL, reported_at = NULL
      WHERE room_id = ${roomId} AND status = 'failed'
    `;
  } else if (action === 'retry_one' && body.queue_id) {
    await sql`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL, reported_at = NULL
      WHERE room_id = ${roomId} AND id = ${Number(body.queue_id)}
    `;
  } else if (action === 'clear_done') {
    await sql`DELETE FROM queue WHERE room_id = ${roomId} AND status IN ('sent', 'non_wa')`;
  } else if (action === 'clear_all') {
    await sql`DELETE FROM queue WHERE room_id = ${roomId}`;
  } else {
    return c.json({ ok: false, error: 'Aksi antrean tidak dikenal' }, 400);
  }

  return c.json({ ok: true });
});

roomRoutes.post('/rooms/:id/follow', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const [room] = await sql`SELECT * FROM rooms WHERE id = ${roomId} AND status = 'open' LIMIT 1`;
  if (!room) return c.json({ ok: false, error: 'Ruangan tidak ditemukan atau sedang tutup' }, 404);

  const existingFollows = await sql`SELECT room_id FROM room_followers WHERE user_id = ${user.id}`;
  if (existingFollows.length > 0 && existingFollows[0].room_id !== roomId) {
    return c.json(
      { ok: false, error: 'Maksimal 1 ruangan aktif. Unfollow ruangan sebelumnya terlebih dahulu.' },
      400
    );
  }

  const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM room_followers WHERE room_id = ${roomId}`;
  const isAlready = existingFollows.some((f) => f.room_id === roomId);

  if (!isAlready && count >= room.max_followers) {
    return c.json({ ok: false, error: 'Kuota follower ruangan sudah penuh' }, 400);
  }

  await sql`
    INSERT INTO room_followers (room_id, user_id)
    VALUES (${roomId}, ${user.id})
    ON CONFLICT (room_id, user_id) DO NOTHING
  `;
  return c.json({ ok: true });
});

roomRoutes.post('/rooms/:id/unfollow', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  await sql`DELETE FROM room_followers WHERE room_id = ${roomId} AND user_id = ${user.id}`;
  return c.json({ ok: true });
});

roomRoutes.post('/rooms/:id/manual-claim', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const count = Math.min(Math.max(Number(body.count || 1), 1), 10);

  const [room] = await sql`SELECT * FROM rooms WHERE id = ${roomId} AND status = 'open' LIMIT 1`;
  if (!room) return c.json({ ok: false, error: 'Ruangan sedang tutup' }, 400);

  const templates = await sql`SELECT content FROM templates WHERE room_id = ${roomId} AND is_active = TRUE`;
  const claimed = await sql`
    UPDATE queue
    SET status = 'processing',
        assigned_user_id = ${user.id},
        assigned_device_code = 'manual-web',
        claimed_at = NOW()
    WHERE id IN (
      SELECT id FROM queue
      WHERE room_id = ${roomId} AND status = 'ready'
      ORDER BY id ASC
      LIMIT ${count}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, room_id, phone, target_name, var1, var2, var3, var4, var5, var6, var7, var8, var9, var10, custom_message
  `;

  if (claimed.length === 0) return c.json({ ok: false, error: 'Antrean habis' }, 404);

  const tasks = claimed.map((row) => {
    const rawTpl =
      row.custom_message ||
      (templates.length > 0 ? templates[Math.floor(Math.random() * templates.length)].content : 'Halo {nama}.');
    return {
      id: row.id,
      room_id: row.room_id,
      phone: row.phone,
      message: renderMessageTemplate(rawTpl, {
        nama: row.target_name,
        var1: row.var1,
        var2: row.var2,
        var3: row.var3,
        var4: row.var4,
        var5: row.var5,
        var6: row.var6,
        var7: row.var7,
        var8: row.var8,
        var9: row.var9,
        var10: row.var10,
      }),
    };
  });

  return c.json({ ok: true, count: tasks.length, tasks });
});

roomRoutes.post('/rooms/:id/manual-release', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const queueId = body.queue_id ? Number(body.queue_id) : null;

  if (queueId) {
    await sql`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL
      WHERE id = ${queueId} AND room_id = ${roomId} AND assigned_user_id = ${user.id} AND status = 'processing'
    `;
  } else {
    await sql`
      UPDATE queue
      SET status = 'ready', assigned_user_id = NULL, assigned_device_code = NULL, claimed_at = NULL
      WHERE room_id = ${roomId} AND assigned_user_id = ${user.id} AND assigned_device_code = 'manual-web' AND status = 'processing'
    `;
  }
  return c.json({ ok: true });
});

roomRoutes.post('/rooms/:id/manual-report', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));

  const items: Array<{ queue_id: number; status: string }> = Array.isArray(body.items)
    ? body.items
    : [{ queue_id: Number(body.queue_id), status: String(body.status || '') }];

  let count = 0;
  for (const item of items) {
    const queueId = Number(item.queue_id);
    const status = String(item.status || '').toLowerCase();
    if (!queueId || !['sent', 'non_wa', 'failed'].includes(status)) continue;

    await sql.begin(async (tx) => {
      const [q] = await tx`
        UPDATE queue
        SET status = ${status}, reported_at = NOW()
        WHERE id = ${queueId} AND room_id = ${roomId} AND assigned_user_id = ${user.id} AND status = 'processing'
        RETURNING id, room_id
      `;
      if (!q) return;

      count++;
      if (status === 'sent') {
        const [room] = await tx`SELECT rate_per_msg FROM rooms WHERE id = ${roomId} LIMIT 1`;
        const rate = Number(room?.rate_per_msg || 0);
        const [updatedUser] = await tx`
          UPDATE users SET total_sent = total_sent + 1, balance = balance + ${rate}, updated_at = NOW()
          WHERE id = ${user.id}
          RETURNING balance::text
        `;
        if (rate > 0) {
          await tx`
            INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
            VALUES (${user.id}, 'balance', ${rate}, ${updatedUser.balance}, 'msg_sent', ${q.id}, ${`Manual Room #${roomId}`})
          `;
        }
      }
    });
  }

  return c.json({ ok: true, count });
});

roomRoutes.post('/rooms/:id/rate-admin', async (c) => {
  const user = c.get('user');
  const roomId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const score = Math.min(5, Math.max(1, Number(body.score || 5)));
  const comment = String(body.comment || '').trim();

  const [room] = await sql`SELECT creator_id FROM rooms WHERE id = ${roomId} LIMIT 1`;
  if (!room) return c.json({ ok: false, error: 'Ruangan tidak ditemukan' }, 404);

  await sql`
    INSERT INTO admin_ratings (admin_id, user_id, score, comment)
    VALUES (${room.creator_id}, ${user.id}, ${score}, ${comment})
    ON CONFLICT (admin_id, user_id)
    DO UPDATE SET score = ${score}, comment = ${comment}, created_at = NOW()
  `;

  return c.json({ ok: true });
});
