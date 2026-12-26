import { Hono } from 'hono';
import { sql } from '../db';
import { authenticate } from '../middleware/auth';
import { normalizePhone, renderMessageTemplate } from '../lib/crypto';

export const workerRoutes = new Hono();

function encodeWaText(raw: string): string {
  return encodeURIComponent(raw).replace(/[!'()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

async function getDeviceLastSeen(userId: number, deviceCode: string): Promise<Date | null> {
  const [row] = await sql`
    SELECT last_seen_at FROM devices
    WHERE user_id = ${userId} AND device_code = ${deviceCode}
    LIMIT 1
  `;
  return row?.last_seen_at ? new Date(row.last_seen_at) : null;
}

async function upsertUserDevice(userId: number, deviceCode: string, roomId: number | null) {
  await sql`
    INSERT INTO devices (user_id, device_code, last_room_id, sent_today, last_reset_date, last_seen_at)
    VALUES (${userId}, ${deviceCode}, ${roomId}, 0, CURRENT_DATE, NOW())
    ON CONFLICT (user_id, device_code)
    DO UPDATE SET
      last_room_id = COALESCE(${roomId}, devices.last_room_id),
      sent_today = CASE WHEN devices.last_reset_date < CURRENT_DATE THEN 0 ELSE devices.sent_today END,
      last_reset_date = CURRENT_DATE,
      last_seen_at = NOW()
  `;
}

async function resolveTargetRoomForWorker(userId: number, requestedRoomId?: number) {
  if (requestedRoomId) {
    const rows = await sql`
      SELECT r.*
      FROM rooms r
      LEFT JOIN room_followers rf ON rf.room_id = r.id AND rf.user_id = ${userId}
      WHERE r.id = ${requestedRoomId} AND r.status = 'open'
        AND (rf.user_id IS NOT NULL OR r.creator_id = ${userId})
      LIMIT 1
    `;
    if (rows.length > 0) return rows[0];
  }

  const followed = await sql`
    SELECT r.*
    FROM rooms r
    INNER JOIN room_followers rf ON rf.room_id = r.id
    WHERE rf.user_id = ${userId} AND r.status = 'open'
    ORDER BY (
      SELECT COUNT(*) FROM queue q WHERE q.room_id = r.id AND q.status = 'ready'
    ) DESC, r.id ASC
    LIMIT 1
  `;
  if (followed.length > 0) return followed[0];

  const own = await sql`
    SELECT r.* FROM rooms r
    WHERE r.creator_id = ${userId} AND r.status = 'open'
    ORDER BY r.id ASC
    LIMIT 1
  `;
  return own[0] || null;
}

async function buildMandatoryWatchItemIfNeeded(
  room: any,
  userId: number,
  deviceCode: string,
  prevLastSeen: Date | null,
  forceNewSession: boolean
) {
  if (!room.watch_enabled || !room.watch_phone) return null;
  const watchPhone = normalizePhone(String(room.watch_phone));
  if (!watchPhone) return null;

  const mode = room.watch_mode === 'periodic' ? 'periodic' : 'idle';
  const intervalMin = Math.max(1, Number(room.watch_interval_minutes || 15));

  if (forceNewSession) {
    await sql`
      UPDATE watch_sessions
      SET status = 'expired'
      WHERE room_id = ${room.id} AND user_id = ${userId} AND device_code = ${deviceCode} AND status IN ('pending', 'done')
    `;
  }

  // Check if there is already an active pending watch session (reuse it instead of creating duplicates)
  let [pending] = await sql`
    SELECT * FROM watch_sessions
    WHERE room_id = ${room.id}
      AND user_id = ${userId}
      AND device_code = ${deviceCode}
      AND status = 'pending'
    ORDER BY id DESC
    LIMIT 1
  `;

  if (!pending && !forceNewSession) {
    if (mode === 'idle') {
      // V1-style idle check: if device was seen within intervalMin AND already completed a watch session, skip!
      const isActiveWithinWindow =
        prevLastSeen !== null && Date.now() - prevLastSeen.getTime() < intervalMin * 60 * 1000;

      if (isActiveWithinWindow) {
        const [hasDone] = await sql`
          SELECT id FROM watch_sessions
          WHERE room_id = ${room.id}
            AND user_id = ${userId}
            AND device_code = ${deviceCode}
            AND status = 'done'
          LIMIT 1
        `;
        if (hasDone) return null;
      }
    } else {
      // Periodic mode: skip if completed within intervalMin
      const [recentDone] = await sql`
        SELECT id FROM watch_sessions
        WHERE room_id = ${room.id}
          AND user_id = ${userId}
          AND device_code = ${deviceCode}
          AND status = 'done'
          AND done_at > NOW() - (${intervalMin} || ' minutes')::interval
        LIMIT 1
      `;
      if (recentDone) return null;
    }

    [pending] = await sql`
      INSERT INTO watch_sessions (room_id, user_id, device_code, watch_phone, status)
      VALUES (${room.id}, ${userId}, ${deviceCode}, ${watchPhone}, 'pending')
      RETURNING *
    `;
  }

  if (!pending) {
    [pending] = await sql`
      INSERT INTO watch_sessions (room_id, user_id, device_code, watch_phone, status)
      VALUES (${room.id}, ${userId}, ${deviceCode}, ${watchPhone}, 'pending')
      RETURNING *
    `;
  }

  const wibTime = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(11, 19) + ' WIB';
  const rawWatchMsg = room.watch_message || 'Tes pantau akun dari {hp} jam {waktu}';
  const renderedWatchMsg = rawWatchMsg
    .replace(/\{hp\}/gi, deviceCode)
    .replace(/\{waktu\}/gi, wibTime);

  return {
    id: `watch_${pending.id}`,
    phone: pending.watch_phone,
    name: `Pantau WA (${deviceCode})`,
    is_watch: true,
    room_id: room.id,
    message: encodeWaText(renderedWatchMsg),
    raw_message: renderedWatchMsg,
    encoded_message: encodeWaText(renderedWatchMsg),
    delay_seconds: room.delay_seconds,
  };
}

async function handleNextTask(c: any, defaultLimit = 1) {
  const user = c.get('user');
  const body = c.req.method === 'POST' ? await c.req.json().catch(() => ({})) : {};
  const action = String(body.action || c.req.query('action') || '').toLowerCase();
  const deviceCode = String(
    body.device_code ||
      body.hp ||
      c.req.query('device_code') ||
      c.req.query('hp') ||
      c.req.header('x-device-code') ||
      'HP-DEFAULT'
  ).trim();

  // Support V1 log_akun signal to reset watch session cleanly when HP stops
  if (action === 'log_akun') {
    await sql`
      UPDATE watch_sessions
      SET status = 'expired'
      WHERE user_id = ${user.id} AND device_code = ${deviceCode} AND status IN ('pending', 'done')
    `;
    return c.json({ ok: true, action: 'log_akun', device_code: deviceCode });
  }

  const requestedRoomId = Number(body.room_id || c.req.query('room_id') || 0) || undefined;
  const limit = Math.min(
    Math.max(Number(body.batch_size || body.limit || c.req.query('batch_size') || c.req.query('limit') || defaultLimit), 1),
    20
  );
  const newSessionFlag = ['1', 'true', 'yes', 'on'].includes(
    String(
      body.new_session ||
        c.req.query('new_session') ||
        c.req.header('x-new-session') ||
        ''
    ).toLowerCase()
  );

  const prevLastSeen = await getDeviceLastSeen(user.id, deviceCode);
  const room = await resolveTargetRoomForWorker(user.id, requestedRoomId);
  await upsertUserDevice(user.id, deviceCode, room ? room.id : null);

  if (!room) {
    return c.json({ ok: true, has_task: false, message: 'Tidak ada ruangan terbuka yang diikuti', task: null, items: [] });
  }

  const watchItem = await buildMandatoryWatchItemIfNeeded(room, user.id, deviceCode, prevLastSeen, newSessionFlag);
  if (watchItem) {
    return c.json({
      ok: true,
      has_task: true,
      room_id: room.id,
      delay_sec: Number(room.delay_seconds || 3),
      delay_seconds: Number(room.delay_seconds || 3),
      task: watchItem,
      items: [watchItem],
    });
  }

  const templates = await sql`
    SELECT content FROM templates
    WHERE room_id = ${room.id} AND is_active = TRUE
  `;

  const claimed = await sql.begin(async (tx) => {
    return await tx`
      UPDATE queue
      SET status = 'processing',
          assigned_user_id = ${user.id},
          assigned_device_code = ${deviceCode},
          claimed_at = NOW()
      WHERE id IN (
        SELECT id FROM queue
        WHERE room_id = ${room.id} AND status = 'ready'
        ORDER BY id ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, room_id, phone, target_name, var1, var2, var3, var4, var5, var6, var7, var8, var9, var10, custom_message
    `;
  });

  if (claimed.length === 0) {
    return c.json({ ok: true, has_task: false, room_id: room.id, message: 'Antrean habis', task: null, items: [] });
  }

  const items = claimed.map((row) => {
    const rawTpl =
      row.custom_message ||
      (templates.length > 0
        ? templates[Math.floor(Math.random() * templates.length)].content
        : 'Halo {nama}.');
    const finalMsg = renderMessageTemplate(rawTpl, {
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
    });
    const encoded = encodeWaText(finalMsg);
    return {
      id: row.id,
      is_watch: false,
      room_id: row.room_id,
      phone: row.phone,
      name: row.target_name || '',
      target_name: row.target_name || '',
      message: finalMsg,
      raw_message: finalMsg,
      encoded_message: encoded,
      delay_seconds: Number(room.delay_seconds || 3),
    };
  });

  const first = items[0];
  return c.json({
    ok: true,
    has_task: true,
    room_id: room.id,
    delay_sec: Number(room.delay_seconds || 3),
    delay_seconds: Number(room.delay_seconds || 3),
    task: {
      ...first,
      message: first.encoded_message,
      raw_message: first.raw_message,
    },
    items,
  });
}

function normalizeReportStatus(raw: string): 'sent' | 'non_wa' | 'failed' {
  const s = raw.trim().toLowerCase();
  if (['sent', 'terkirim', 'ok', 'success', 'done'].includes(s)) return 'sent';
  if (['non_wa', 'tidak_terdaftar', 'invalid'].includes(s)) return 'non_wa';
  return 'failed';
}

async function handleReportTask(c: any) {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const deviceCode = String(
    body.device_code || body.hp || c.req.query('device_code') || c.req.query('hp') || c.req.header('x-device-code') || 'HP-DEFAULT'
  ).trim();

  const rawReports = Array.isArray(body.reports)
    ? body.reports
    : Array.isArray(body.items)
      ? body.items
      : [
          {
            id: body.id ?? body.task_id ?? c.req.query('id') ?? c.req.query('task_id'),
            status: body.status ?? c.req.query('status'),
            error_note: body.error_note ?? body.note ?? c.req.query('note'),
          },
        ];

  let processed = 0;
  let credited = 0;
  let lastStatus = 'failed';

  for (const item of rawReports) {
    const rawId = String(item.id ?? item.task_id ?? '').trim();
    const numId = Number(rawId);
    const isWatchReport =
      rawId.startsWith('watch_') ||
      item.is_watch === true ||
      !rawId ||
      rawId === '0' ||
      rawId.toLowerCase() === 'nan' ||
      rawId.toLowerCase() === 'null' ||
      Number.isNaN(numId) ||
      numId <= 0;

    if (isWatchReport) {
      if (rawId.startsWith('watch_')) {
        const watchId = Number(rawId.replace('watch_', ''));
        if (watchId) {
          await sql`
            UPDATE watch_sessions
            SET status = 'done', done_at = NOW()
            WHERE id = ${watchId} AND user_id = ${user.id}
          `;
        }
      } else if (deviceCode !== 'HP-DEFAULT') {
        await sql`
          UPDATE watch_sessions
          SET status = 'done', done_at = NOW()
          WHERE user_id = ${user.id} AND device_code = ${deviceCode} AND status = 'pending'
        `;
      } else {
        await sql`
          UPDATE watch_sessions
          SET status = 'done', done_at = NOW()
          WHERE id = (
            SELECT id FROM watch_sessions
            WHERE user_id = ${user.id} AND status = 'pending'
            ORDER BY id DESC LIMIT 1
          )
        `;
      }
      if (deviceCode !== 'HP-DEFAULT') {
        await upsertUserDevice(user.id, deviceCode, null);
      }
      processed++;
      lastStatus = 'watch_ok';
      continue;
    }

    const status = normalizeReportStatus(String(item.status || ''));
    const queueId = numId;

    const result = await sql.begin(async (tx) => {
      const [q] = await tx`
        UPDATE queue
        SET status = ${status},
            reported_at = NOW(),
            error_note = ${item.error_note || item.note || null}
        WHERE id = ${queueId}
          AND assigned_user_id = ${user.id}
          AND status = 'processing'
        RETURNING id, room_id
      `;
      if (!q) return null;

      if (status === 'sent') {
        const [room] = await tx`SELECT rate_per_msg FROM rooms WHERE id = ${q.room_id} LIMIT 1`;
        const rate = Number(room?.rate_per_msg || 0);

        await tx`
          UPDATE devices
          SET sent_today = CASE WHEN last_reset_date < CURRENT_DATE THEN 1 ELSE sent_today + 1 END,
              last_reset_date = CURRENT_DATE,
              last_seen_at = NOW()
          WHERE user_id = ${user.id} AND device_code = ${deviceCode}
        `;

        const [updatedUser] = await tx`
          UPDATE users
          SET total_sent = total_sent + 1,
              balance = balance + ${rate},
              updated_at = NOW()
          WHERE id = ${user.id}
          RETURNING balance::text
        `;

        if (rate > 0) {
          await tx`
            INSERT INTO balance_logs (user_id, wallet_type, delta, balance_after, ref_type, ref_id, note)
            VALUES (${user.id}, 'balance', ${rate}, ${updatedUser.balance}, 'msg_sent', ${q.id}, ${`Room #${q.room_id}`})
          `;
        }
        return rate;
      }
      return 0;
    });

    if (result !== null) {
      processed++;
      credited += result;
      lastStatus = status;
    }
  }

  if (processed === 0) {
    const resolvedWatch =
      deviceCode !== 'HP-DEFAULT'
        ? await sql`
            UPDATE watch_sessions
            SET status = 'done', done_at = NOW()
            WHERE user_id = ${user.id} AND device_code = ${deviceCode} AND status = 'pending'
            RETURNING id
          `
        : await sql`
            UPDATE watch_sessions
            SET status = 'done', done_at = NOW()
            WHERE id = (
              SELECT id FROM watch_sessions
              WHERE user_id = ${user.id} AND status = 'pending'
              ORDER BY id DESC LIMIT 1
            )
            RETURNING id
          `;
    if (resolvedWatch.length > 0) {
      if (deviceCode !== 'HP-DEFAULT') {
        await upsertUserDevice(user.id, deviceCode, null);
      }
      processed = resolvedWatch.length;
      lastStatus = 'watch_ok';
    }
  }

  return c.json({ ok: true, status: lastStatus, processed, credited });
}

workerRoutes.use('*', authenticate);

workerRoutes.get('/worker/next', (c) => handleNextTask(c, 1));
workerRoutes.post('/worker/next', (c) => handleNextTask(c, 1));
workerRoutes.get('/next', (c) => handleNextTask(c, 1));
workerRoutes.post('/next', (c) => handleNextTask(c, 1));
workerRoutes.get('/apk/batch-get', (c) => handleNextTask(c, 5));
workerRoutes.post('/apk/batch-get', (c) => handleNextTask(c, 5));

workerRoutes.get('/worker/report', handleReportTask);
workerRoutes.post('/worker/report', handleReportTask);
workerRoutes.get('/report', handleReportTask);
workerRoutes.post('/report', handleReportTask);
workerRoutes.get('/apk/batch-report', handleReportTask);
workerRoutes.post('/apk/batch-report', handleReportTask);
