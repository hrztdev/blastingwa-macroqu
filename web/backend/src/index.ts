import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { runMigrations } from './db/migrate';
import { authRoutes } from './routes/auth';
import { workerRoutes } from './routes/worker';
import { roomRoutes } from './routes/rooms';
import { financeRoutes } from './routes/finance';
import { telegramRoutes } from './routes/telegram';
import { runTelegramResultCleanup } from './services/telegram';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Api-Token', 'X-Device-Code'],
  })
);

app.get('/health', (c) => c.json({ ok: true, service: 'bulk-wa-backend', runtime: 'bun' }));

app.get('/api/apk/version', (c) =>
  c.json({
    ok: true,
    version_code: 3,
    version_name: '1.0.2',
    apk_url: 'https://blastingwa.my.id/MacroQu.apk?v=3',
    changelog: 'Rebrand ke MacroQu, auto-stop akun ditinjau/dibatasi, auto-klik Oke & Lanjutkan obrolan, serta 4 pilihan delay baru.',
  })
);

app.get('/api/apk/config', (c) =>
  c.json({
    ok: true,
    wa_load_timeout_ms: 15000,
    post_send_wait_ms: 1400,
    send_res_ids: ['com.whatsapp:id/send', 'com.whatsapp.w4b:id/send'],
    ok_res_ids: ['android:id/button1', 'android:id/button2', 'com.whatsapp:id/ok_button', 'com.whatsapp.w4b:id/ok_button'],
    keywords: {
      id: {
        send_texts: ['kirim', 'send'],
        ok_texts: ['ok', 'oke', 'batal', 'tutup'],
        non_wa_texts: [
          'tidak ada di whatsapp',
          'tidak terdaftar di whatsapp',
          'bukan pengguna whatsapp',
          'nomor telepon tidak valid',
          'tidak memiliki akun whatsapp',
          'tidak ditemukan di whatsapp',
        ],
        account_issue_texts: [
          'akun sedang ditinjau',
          'akun sedang di tinjau',
          'akun ini tidak bisa menggunakan whatsapp',
          'akun anda dibatasi',
          'saat ini, anda tidak bisa memulai chat baru',
          'akun ini tidak diizinkan',
          'akun ini tidak lagi diizinkan',
          'diblokir',
          'verifikasi nomor',
          'masukkan nomor telepon anda',
          'sesi anda telah berakhir',
        ],
        temp_msg_texts: ['pesan sementara dinyalakan di chat ini', 'pesan sementara dinyalakan'],
        temp_msg_btn_texts: ['oke', 'ok', 'mengerti'],
        trust_prompt_texts: ['apakah anda percaya orang ini', 'apakah anda memercayai'],
        trust_btn_texts: ['lanjutkan obrolan', 'lanjutkan', 'lanjut'],
      },
      en: {
        send_texts: ['send', 'kirim'],
        ok_texts: ['ok', 'cancel', 'close'],
        non_wa_texts: [
          "isn't on whatsapp",
          'is not on whatsapp',
          'not registered on whatsapp',
          'phone number shared via url is invalid',
          'does not have a whatsapp account',
        ],
        account_issue_texts: [
          'your account is under review',
          'account is under review',
          'this account cannot use whatsapp',
          'this account can no longer use whatsapp',
          'your account is restricted',
          "you can't start new chats",
          'this account is not allowed',
          'banned',
          'verify your phone number',
          'enter your phone number',
        ],
        temp_msg_texts: ['disappearing messages', 'turned on disappearing messages'],
        temp_msg_btn_texts: ['ok', 'got it'],
        trust_prompt_texts: ['do you trust this person', 'trust this contact'],
        trust_btn_texts: ['continue to chat', 'continue'],
      },
    },
  })
);

app.route('/api/auth', authRoutes);
app.route('/api/telegram', telegramRoutes);
app.route('/api', authRoutes); // exposes /api/profile/*
app.route('/api', workerRoutes); // exposes /api/worker/*, /api/next, /api/report, /api/apk/*
app.route('/api', roomRoutes); // exposes /api/dashboard, /api/rooms/*
app.route('/api', financeRoutes); // exposes /api/deposit-request, /api/withdraw, /api/owner/*

const port = Number(process.env.PORT || 3100);

runMigrations()
  .then(() => {
    Bun.serve({
      port,
      hostname: '127.0.0.1',
      fetch: app.fetch,
    });
    console.log(`Bulk WA Backend listening on http://127.0.0.1:${port}`);
    setInterval(() => {
      runTelegramResultCleanup().catch(() => {});
    }, 6 * 60 * 60 * 1000);
  })
  .catch((err) => {
    console.error('Failed to start backend:', err);
    process.exit(1);
  });
