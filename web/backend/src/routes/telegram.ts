import { Hono } from 'hono';
import { sql } from '../db';
import { closeRoomAndResetQueue } from './rooms';
import {
  callTg,
  getTelegramConfig,
  getWibDate,
  handleChatMigration,
  isTgGroupAdmin,
  runTelegramResultCleanup,
  sendTgMessage,
  sendTgTextFile,
  setGroupChatOpen,
} from '../services/telegram';

function parseVideoCaption(caption = ''): { phone: string | null; qty: number } | null {
  const match = caption.match(/(?:(\d{6,20})\s*)?\/\/\s*(\d+)/);
  if (!match) return null;
  const qty = Number(match[2]);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  return { phone: match[1] || null, qty };
}

function fmtNum(n: number | string): string {
  return Number(n || 0).toLocaleString('id-ID');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const telegramRoutes = new Hono();

telegramRoutes.post('/webhook', async (c) => {
  const cfg = await getTelegramConfig();
  if (cfg.secret && c.req.header('x-telegram-bot-api-secret-token') !== cfg.secret) {
    return c.json({ ok: false }, 401);
  }

  const update = await c.req.json().catch(() => null);

  if (update?.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message?.chat?.id;
    const adminId = cb.from?.id;
    if (!chatId || !adminId) return c.json({ ok: true });

    const allowed = await isTgGroupAdmin(chatId, adminId);
    if (!allowed) {
      await callTg('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Khusus admin grup.',
        show_alert: true,
      });
      return c.json({ ok: true });
    }

    const [action, idStr] = String(cb.data || '').split(':');
    const resultId = Number(idStr);
    if (!resultId || (action !== 'acc' && action !== 'rej')) {
      await callTg('answerCallbackQuery', { callback_query_id: cb.id });
      return c.json({ ok: true });
    }

    const reviewer = cb.from.username ? `@${cb.from.username}` : cb.from.first_name || 'Admin';
    const [row] = await sql`SELECT * FROM telegram_results WHERE id = ${resultId} LIMIT 1`;
    if (!row) {
      await callTg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Data tidak ditemukan.' });
      return c.json({ ok: true });
    }
    if (row.status !== 'PENDING') {
      await callTg('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: `Sudah diproses (${row.status}).`,
      });
      return c.json({ ok: true });
    }

    const isAcc = action === 'acc';
    const newStatus = isAcc ? 'VERIFIED' : 'REJECTED';
    const verifiedQty = isAcc ? Number(row.claimed_qty) : 0;

    const [updated] = await sql`
      UPDATE telegram_results
      SET status = ${newStatus}, verified_qty = ${verifiedQty}, reviewed_by = ${reviewer}, reviewed_at = NOW()
      WHERE id = ${resultId} AND status = 'PENDING'
      RETURNING id
    `;
    if (!updated) {
      await callTg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Sudah diproses admin lain.' });
      return c.json({ ok: true });
    }

    const badge = isAcc ? '✅ VERIFIED' : '❌ REJECTED';
    const qtyText = isAcc ? `(+${fmtNum(verifiedQty)})` : `(klaim ${fmtNum(row.claimed_qty)} ditolak)`;
    const labelTarget = row.phone_target ? ` (${escapeHtml(String(row.phone_target))})` : '';
    const msgText =
      `${badge} #${row.id} ${qtyText}${labelTarget}\n` +
      `Dari: ${escapeHtml(String(row.tg_username))} • ACC/Review: ${escapeHtml(reviewer)}`;

    if (row.status_message_id) {
      await callTg('editMessageText', {
        chat_id: row.chat_id,
        message_id: Number(row.status_message_id),
        text: msgText,
        parse_mode: 'HTML',
      });
    }
    await callTg('answerCallbackQuery', { callback_query_id: cb.id, text: `Tercatat ${badge}` });
    return c.json({ ok: true });
  }

  const msg = update?.message;
  if (msg?.migrate_to_chat_id && msg?.chat?.id) {
    await handleChatMigration(msg.chat.id, msg.migrate_to_chat_id);
    return c.json({ ok: true });
  }

  if (!msg || !msg.chat?.id) {
    return c.json({ ok: true });
  }

  // Handle video result submissions: caption "<phone>//<qty>" or "//<qty>"
  if (msg.video) {
    const caption = String(msg.caption || '').trim();
    const parsed = parseVideoCaption(caption);
    if (!parsed) return c.json({ ok: true });

    const chatId = Number(msg.chat.id);
    const chatTitle = String(msg.chat.title || 'Grup');
    const tgUserId = Number(msg.from?.id || 0);
    const tgUsername = msg.from?.username
      ? `@${msg.from.username}`
      : String(msg.from?.first_name || 'User');
    const reportDate = getWibDate(0);

    const [boundRoom] = await sql`SELECT id FROM rooms WHERE telegram_chat_id = ${chatId} LIMIT 1`;

    const [inserted] = await sql`
      INSERT INTO telegram_results
        (room_id, chat_id, chat_title, message_id, tg_user_id, tg_username, phone_target, claimed_qty, status, report_date)
      VALUES
        (${boundRoom?.id || null}, ${chatId}, ${chatTitle}, ${Number(msg.message_id)}, ${tgUserId}, ${tgUsername}, ${parsed.phone}, ${parsed.qty}, 'PENDING', ${reportDate}::date)
      RETURNING id
    `;

    const labelTarget = parsed.phone ? ` (${escapeHtml(parsed.phone)})` : '';
    const reply: any = await sendTgMessage(
      chatId,
      `⏳ #${inserted.id} | PENDING (+${fmtNum(parsed.qty)})${labelTarget}\nDari: ${escapeHtml(tgUsername)} • Menunggu ACC admin`,
      'HTML',
      {
        replyToMessageId: Number(msg.message_id),
        replyMarkup: {
          inline_keyboard: [[
            { text: '✅ ACC', callback_data: `acc:${inserted.id}` },
            { text: '❌ Tolak', callback_data: `rej:${inserted.id}` },
          ]],
        },
      }
    );

    if (reply?.ok && reply?.result?.message_id) {
      await sql`
        UPDATE telegram_results SET status_message_id = ${Number(reply.result.message_id)}
        WHERE id = ${inserted.id}
      `;
    }

    runTelegramResultCleanup().catch(() => {});
    return c.json({ ok: true });
  }

  if (!msg.text) {
    return c.json({ ok: true });
  }

  const chatId = Number(msg.chat.id);
  const chatTitle = String(msg.chat.title || 'Grup');
  const rawText = String(msg.text).trim();
  const [cmdRaw, ...args] = rawText.split(/\s+/);
  const cmd = cmdRaw.split('@')[0].toLowerCase();

  const bindMatch = cmd.match(/^\/bind(\d+)$/);
  if (cmd === '/bind' || bindMatch) {
    const roomId = Number(String(args[0] || bindMatch?.[1] || '').replace(/^#/, ''));
    if (!roomId) {
      await sendTgMessage(chatId, 'Format: <code>/bind &lt;room_id&gt;</code>');
      return c.json({ ok: true });
    }
    const [room] = await sql`SELECT * FROM rooms WHERE id = ${roomId} LIMIT 1`;
    if (!room) {
      await sendTgMessage(chatId, `Ruangan #${roomId} tidak ditemukan.`);
      return c.json({ ok: true });
    }
    await sql`
      UPDATE rooms
      SET telegram_chat_id = ${chatId}, telegram_group_title = ${chatTitle}
      WHERE id = ${roomId}
    `;
    await sendTgMessage(chatId, `Grup ini terikat ke Ruangan <b>#${room.id} (${room.name})</b>.`);
    return c.json({ ok: true });
  }

  if (cmd === '/unbind') {
    await sql`
      UPDATE rooms SET telegram_chat_id = NULL, telegram_group_title = NULL
      WHERE telegram_chat_id = ${chatId}
    `;
    await sendTgMessage(chatId, 'Ikatan ruangan dengan grup ini telah dilepas.');
    return c.json({ ok: true });
  }

  if (cmd === '/start') {
    const [room] = await sql`SELECT * FROM rooms WHERE telegram_chat_id = ${chatId} LIMIT 1`;
    if (!room) {
      await sendTgMessage(chatId, 'Grup belum terikat ke ruangan. Gunakan <code>/bind &lt;room_id&gt;</code>.');
      return c.json({ ok: true });
    }
    await sql`UPDATE rooms SET status = 'open', shift_started_at = NOW(), closed_at = NULL WHERE id = ${room.id}`;
    await setGroupChatOpen(chatId, true);
    await sendTgMessage(
      chatId,
      `<b>Shift Dimulai</b>\nRuangan: <b>${room.name}</b> (#${room.id})\nIzin kirim pesan grup dibuka.`
    );
    return c.json({ ok: true });
  }

  if (cmd === '/finish') {
    const [room] = await sql`SELECT * FROM rooms WHERE telegram_chat_id = ${chatId} LIMIT 1`;
    if (!room) {
      await sendTgMessage(chatId, 'Grup belum terikat ke ruangan.');
      return c.json({ ok: true });
    }
    const closed = await closeRoomAndResetQueue(room.id);
    await setGroupChatOpen(chatId, false);
    if (closed) {
      await sendTgMessage(
        chatId,
        `<b>Shift Selesai: ${closed.room.name}</b>\n` +
          `Sent: <b>${closed.stats.sent}</b> | Non-WA: <b>${closed.stats.non_wa}</b> | Gagal: <b>${closed.stats.failed}</b>\n` +
          `Sisa Ready: <b>${closed.stats.ready}</b>\nIzin kirim grup dikunci.`
      );
    }
    return c.json({ ok: true });
  }

  if (cmd === '/rekap') {
    const allowed = await isTgGroupAdmin(chatId, msg.from?.id, msg.sender_chat?.id);
    if (!allowed) {
      await sendTgMessage(chatId, 'Perintah <code>/rekap</code> khusus admin grup.', 'HTML', {
        replyToMessageId: Number(msg.message_id),
      });
      return c.json({ ok: true });
    }

    const scope = (args[0] || '').toLowerCase();
    const [boundRoom] = await sql`SELECT * FROM rooms WHERE telegram_chat_id = ${chatId} LIMIT 1`;

    let dateLabel = `${getWibDate(0)} (WIB)`;
    let startDate = getWibDate(0);
    let endDate = getWibDate(0);

    if (scope === 'kemarin') {
      startDate = getWibDate(-1);
      endDate = getWibDate(-1);
      dateLabel = `${startDate} (Kemarin WIB)`;
    } else if (scope === '7hari' || scope === 'minggu') {
      startDate = getWibDate(-6);
      endDate = getWibDate(0);
      dateLabel = `${startDate} s/d ${endDate} (7 Hari)`;
    } else if (scope === 'semua' || scope === 'all') {
      startDate = '2020-01-01';
      endDate = getWibDate(1);
      dateLabel = 'Semua Data Aktif';
    }

    const [summary] = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'VERIFIED' THEN verified_qty ELSE 0 END), 0)::bigint AS verified_total,
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN claimed_qty ELSE 0 END), 0)::bigint AS pending_total,
        COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN claimed_qty ELSE 0 END), 0)::bigint AS rejected_total
      FROM telegram_results
      WHERE chat_id = ${chatId}
        AND report_date >= ${startDate}::date
        AND report_date <= ${endDate}::date
    `;

    const perUser = await sql`
      SELECT
        tg_username,
        COALESCE(SUM(CASE WHEN status = 'VERIFIED' THEN verified_qty ELSE 0 END), 0)::bigint AS v_qty,
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN claimed_qty ELSE 0 END), 0)::bigint AS p_qty,
        COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN claimed_qty ELSE 0 END), 0)::bigint AS r_qty
      FROM telegram_results
      WHERE chat_id = ${chatId}
        AND report_date >= ${startDate}::date
        AND report_date <= ${endDate}::date
      GROUP BY tg_user_id, tg_username
      ORDER BY v_qty DESC, p_qty DESC
    `;

    const userLines = perUser.map(
      (u) =>
        `• <b>${escapeHtml(String(u.tg_username))}</b> → ✅ Verif: <b>${fmtNum(u.v_qty)}</b> | ⏳ Pending: <b>${fmtNum(u.p_qty)}</b> | ❌ Reject: <b>${fmtNum(u.r_qty)}</b>`
    );

    let text =
      `📊 <b>REKAP RESULT — ${dateLabel}</b>\n\n` +
      `✅ Verified : <b>${fmtNum(summary.verified_total)}</b> db\n` +
      `⏳ Pending  : <b>${fmtNum(summary.pending_total)}</b> db\n` +
      `❌ Reject   : <b>${fmtNum(summary.rejected_total)}</b> db\n\n` +
      (userLines.length ? `<b>Per User:</b>\n${userLines.join('\n')}` : 'Belum ada setoran result video.');

    if (boundRoom) {
      const [qRow] = await sql`
        SELECT
          COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
          COUNT(*) FILTER (WHERE status = 'non_wa')::int AS non_wa,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
          COUNT(*) FILTER (WHERE status = 'ready')::int AS ready
        FROM queue
        WHERE room_id = ${boundRoom.id}
      `;
      text +=
        `\n\n📌 <b>Antrean Web #${boundRoom.id} (${escapeHtml(String(boundRoom.name))}):</b>\n` +
        `Sent: <b>${fmtNum(qRow.sent)}</b> | Non-WA: <b>${fmtNum(qRow.non_wa)}</b> | Gagal: <b>${fmtNum(qRow.failed)}</b> | Ready: <b>${fmtNum(qRow.ready)}</b>`;
    }

    await sendTgMessage(chatId, text, 'HTML', { replyToMessageId: Number(msg.message_id) });
    return c.json({ ok: true });
  }

  if (cmd === '/nomor') {
    const allowed = await isTgGroupAdmin(chatId, msg.from?.id, msg.sender_chat?.id);
    if (!allowed) {
      await sendTgMessage(chatId, 'Perintah <code>/nomor</code> khusus admin grup.', 'HTML', {
        replyToMessageId: Number(msg.message_id),
      });
      return c.json({ ok: true });
    }

    const argSet = new Set(args.map((a) => a.toLowerCase()));
    const includePending = argSet.has('all') || argSet.has('pending');

    let dateLabel = `${getWibDate(0)} (WIB)`;
    let startDate = getWibDate(0);
    let endDate = getWibDate(0);

    if (argSet.has('kemarin')) {
      startDate = getWibDate(-1);
      endDate = getWibDate(-1);
      dateLabel = `${startDate} (Kemarin WIB)`;
    } else if (argSet.has('7hari') || argSet.has('minggu')) {
      startDate = getWibDate(-6);
      endDate = getWibDate(0);
      dateLabel = `${startDate} s/d ${endDate} (7 Hari)`;
    } else if (argSet.has('semua')) {
      startDate = '2020-01-01';
      endDate = getWibDate(1);
      dateLabel = 'Semua Data Aktif';
    }

    const rows = includePending
      ? await sql`
          SELECT phone_target, tg_username, claimed_qty, verified_qty, status
          FROM telegram_results
          WHERE chat_id = ${chatId}
            AND phone_target IS NOT NULL AND phone_target <> ''
            AND status IN ('VERIFIED', 'PENDING')
            AND report_date >= ${startDate}::date
            AND report_date <= ${endDate}::date
          ORDER BY id DESC
          LIMIT 2000
        `
      : await sql`
          SELECT phone_target, tg_username, claimed_qty, verified_qty, status
          FROM telegram_results
          WHERE chat_id = ${chatId}
            AND phone_target IS NOT NULL AND phone_target <> ''
            AND status = 'VERIFIED'
            AND report_date >= ${startDate}::date
            AND report_date <= ${endDate}::date
          ORDER BY id DESC
          LIMIT 2000
        `;

    if (rows.length === 0) {
      await sendTgMessage(
        chatId,
        `Belum ada nomor pelaporan ${includePending ? '(VERIFIED/PENDING)' : '(VERIFIED)'} untuk ${dateLabel}.`,
        'HTML',
        { replyToMessageId: Number(msg.message_id) }
      );
      return c.json({ ok: true });
    }

    const lines = rows
      .map((r) => {
        const qty = r.status === 'VERIFIED' ? r.verified_qty : r.claimed_qty;
        return `${r.phone_target} | ${r.tg_username} | ${qty} | ${r.status}`;
      })
      .join('\n');

    if (lines.length > 3500) {
      await sendTgTextFile(
        chatId,
        `nomor_telegram_${Date.now()}.txt`,
        lines,
        `Daftar nomor pelaporan — ${dateLabel} (Total ${rows.length})`
      );
    } else {
      await sendTgMessage(
        chatId,
        `📋 <b>Daftar Nomor Pelaporan — ${dateLabel}</b>\n<pre>${escapeHtml(lines)}</pre>`,
        'HTML',
        { replyToMessageId: Number(msg.message_id) }
      );
    }
    return c.json({ ok: true });
  }

  if (cmd === '/nomorweb') {
    const allowed = await isTgGroupAdmin(chatId, msg.from?.id, msg.sender_chat?.id);
    if (!allowed) {
      await sendTgMessage(chatId, 'Perintah <code>/nomorweb</code> khusus admin grup.', 'HTML', {
        replyToMessageId: Number(msg.message_id),
      });
      return c.json({ ok: true });
    }

    const [boundRoom] = await sql`SELECT * FROM rooms WHERE telegram_chat_id = ${chatId} LIMIT 1`;
    const rows = boundRoom
      ? await sql`
          SELECT phone, status FROM queue
          WHERE room_id = ${boundRoom.id} AND status IN ('sent', 'non_wa', 'failed')
          ORDER BY reported_at DESC LIMIT 2000
        `
      : await sql`
          SELECT phone, status FROM queue
          WHERE reported_at >= NOW() - INTERVAL '24 hours' AND status IN ('sent', 'non_wa', 'failed')
          ORDER BY reported_at DESC LIMIT 2000
        `;

    if (rows.length === 0) {
      await sendTgMessage(chatId, 'Belum ada data nomor terlapor di antrean web.');
      return c.json({ ok: true });
    }

    const lines = rows.map((r) => `${r.phone}\t${r.status}`).join('\n');
    if (lines.length > 3800) {
      await sendTgTextFile(chatId, `nomor_web_${Date.now()}.txt`, lines, `Total ${rows.length} nomor (DB Web)`);
    } else {
      await sendTgMessage(chatId, `<pre>${lines}</pre>`);
    }
    return c.json({ ok: true });
  }

  return c.json({ ok: true });
});
