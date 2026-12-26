import { sql } from '../db';

export interface TelegramConfig {
  token: string;
  secret: string;
  ownerChatId: string;
  botUsername: string;
  resultRetentionDays: number;
  notifyFlags: {
    room_shift: boolean;
    new_register: boolean;
    finance_requests: boolean;
  };
}

export async function getTelegramConfig(): Promise<TelegramConfig> {
  const rows = await sql`
    SELECT key, value FROM settings
    WHERE key IN (
      'telegram_bot_token',
      'telegram_webhook_secret',
      'telegram_owner_chat_id',
      'telegram_bot_username',
      'telegram_notify_flags',
      'telegram_result_retention_days'
    )
  `;
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.key, r.value);

  let notifyFlags = { room_shift: true, new_register: true, finance_requests: true };
  try {
    const parsed = JSON.parse(map.get('telegram_notify_flags') || '{}');
    notifyFlags = {
      room_shift: parsed.room_shift ?? true,
      new_register: parsed.new_register ?? true,
      finance_requests: parsed.finance_requests ?? true,
    };
  } catch {
    // default flags
  }

  const rawRetention = Number(map.get('telegram_result_retention_days'));
  const resultRetentionDays = Number.isFinite(rawRetention) && rawRetention >= 0 ? rawRetention : 7;

  return {
    token: map.get('telegram_bot_token') || process.env.TELEGRAM_BOT_TOKEN || '',
    secret: map.get('telegram_webhook_secret') || process.env.TELEGRAM_WEBHOOK_SECRET || '',
    ownerChatId: map.get('telegram_owner_chat_id') || '',
    botUsername: map.get('telegram_bot_username') || '',
    resultRetentionDays,
    notifyFlags,
  };
}

export function getWibDate(offsetDays = 0): string {
  const now = new Date(Date.now() + 7 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return now.toISOString().slice(0, 10);
}

let lastCleanupAt = 0;

export async function runTelegramResultCleanup(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastCleanupAt < 30 * 60 * 1000) return 0;
  lastCleanupAt = now;

  const cfg = await getTelegramConfig();
  if (!cfg.resultRetentionDays || cfg.resultRetentionDays <= 0) return 0;

  const cutoffDate = getWibDate(-cfg.resultRetentionDays);
  const deleted = await sql`
    DELETE FROM telegram_results
    WHERE report_date < ${cutoffDate}::date
    RETURNING id
  `;
  return deleted.length;
}

export async function isTgGroupAdmin(
  chatId: number | string,
  userId?: number | string | null,
  senderChatId?: number | string | null
): Promise<boolean> {
  if (senderChatId && String(senderChatId) === String(chatId)) return true;
  if (!userId) return false;
  const res: any = await callTg('getChatMember', { chat_id: chatId, user_id: userId });
  if (!res?.ok) return false;
  return res.result?.status === 'creator' || res.result?.status === 'administrator';
}

export async function callTg(method: string, payload: Record<string, unknown>, tokenOverride?: string) {
  const token = tokenOverride || (await getTelegramConfig()).token;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err) {
    console.error(`Telegram API error (${method}):`, err);
    return null;
  }
}

export async function handleChatMigration(oldChatId: number | string, newChatId: number | string) {
  const oldStr = String(oldChatId).trim();
  const newStr = String(newChatId).trim();
  if (!oldStr || !newStr || oldStr === newStr) return;

  await sql`
    UPDATE settings
    SET value = ${newStr}
    WHERE key = 'telegram_owner_chat_id' AND value = ${oldStr}
  `;

  const oldNum = Number(oldStr);
  const newNum = Number(newStr);
  if (Number.isFinite(oldNum) && Number.isFinite(newNum)) {
    await sql`
      UPDATE rooms
      SET telegram_chat_id = ${newNum}
      WHERE telegram_chat_id = ${oldNum}
    `;
  }
}

export async function sendTgMessage(
  chatId: number | string,
  text: string,
  parseMode: 'HTML' | 'Markdown' = 'HTML',
  opts?: { replyToMessageId?: number; replyMarkup?: unknown }
) {
  const buildPayload = (targetChatId: number | string) => {
    const p: Record<string, unknown> = {
      chat_id: targetChatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: true,
    };
    if (opts?.replyToMessageId) p.reply_to_message_id = opts.replyToMessageId;
    if (opts?.replyMarkup) p.reply_markup = opts.replyMarkup;
    return p;
  };
  const res: any = await callTg('sendMessage', buildPayload(chatId));
  if (!res?.ok && res?.parameters?.migrate_to_chat_id) {
    const newChatId = res.parameters.migrate_to_chat_id;
    await handleChatMigration(chatId, newChatId);
    return callTg('sendMessage', buildPayload(newChatId));
  }
  return res;
}

export async function sendTgTextFile(chatId: number | string, filename: string, content: string, caption?: string) {
  const { token } = await getTelegramConfig();
  if (!token) return null;
  const upload = async (targetChatId: number | string) => {
    const form = new FormData();
    form.append('chat_id', String(targetChatId));
    if (caption) form.append('caption', caption);
    form.append('document', new Blob([content], { type: 'text/plain;charset=utf-8' }), filename);
    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: 'POST',
      body: form,
    });
    return await res.json();
  };
  try {
    const res: any = await upload(chatId);
    if (!res?.ok && res?.parameters?.migrate_to_chat_id) {
      const newChatId = res.parameters.migrate_to_chat_id;
      await handleChatMigration(chatId, newChatId);
      return await upload(newChatId);
    }
    return res;
  } catch (err) {
    console.error('Telegram sendDocument error:', err);
    return null;
  }
}

export async function setGroupChatOpen(chatId: number | string, open: boolean) {
  const payload = (targetChatId: number | string) => ({
    chat_id: targetChatId,
    permissions: {
      can_send_messages: open,
      can_send_audios: open,
      can_send_documents: open,
      can_send_photos: open,
      can_send_videos: open,
      can_send_other_messages: open,
      can_add_web_page_previews: open,
    },
  });
  const res: any = await callTg('setChatPermissions', payload(chatId));
  if (!res?.ok && res?.parameters?.migrate_to_chat_id) {
    const newChatId = res.parameters.migrate_to_chat_id;
    await handleChatMigration(chatId, newChatId);
    return callTg('setChatPermissions', payload(newChatId));
  }
  return res;
}

export async function notifyRoomClosedToTelegram(
  chatId: number | string | null,
  roomName: string,
  stats: { sent: number; non_wa: number; failed: number; ready: number }
) {
  if (!chatId) return;
  const cfg = await getTelegramConfig();
  if (!cfg.token) return;
  await setGroupChatOpen(chatId, false);
  const text =
    `<b>Sesi Ruangan Ditutup: ${roomName}</b>\n` +
    `Terkirim (Sent): <b>${stats.sent}</b>\n` +
    `Non-WA: <b>${stats.non_wa}</b>\n` +
    `Gagal: <b>${stats.failed}</b>\n` +
    `Sisa Ready: <b>${stats.ready}</b>\n\n` +
    `Izin kirim pesan grup telah dikunci otomatis.`;
  await sendTgMessage(chatId, text);
}
