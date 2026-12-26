import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { TelegramResultsCard } from './TelegramResultsCard';

interface Props {
  onNotify: (msg: string, isError?: boolean) => void;
}

export const TelegramPanel: React.FC<Props> = ({ onNotify }) => {
  const [cfg, setCfg] = useState<any>(null);
  const [botToken, setBotToken] = useState('');
  const [ownerChatId, setOwnerChatId] = useState('');
  const [retentionDays, setRetentionDays] = useState('7');
  const [flags, setFlags] = useState({
    room_shift: true,
    new_register: true,
    finance_requests: true,
  });
  const [saving, setSaving] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  async function loadConfig() {
    try {
      const res = await apiFetch('/owner/telegram-config');
      setCfg(res);
      setOwnerChatId(res.owner_chat_id || '');
      setRetentionDays(String(res.result_retention_days ?? 7));
      if (res.notify_flags) setFlags(res.notify_flags);
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch('/owner/telegram-config', {
        method: 'POST',
        body: JSON.stringify({
          bot_token: botToken.trim() || undefined,
          owner_chat_id: ownerChatId.trim(),
          result_retention_days: Number(retentionDays),
          notify_flags: flags,
        }),
      });
      setBotToken('');
      onNotify(
        res.connected
          ? `Bot Telegram tersambung (@${res.bot_username})`
          : 'Pengaturan Bot Telegram disimpan (status: Belum Aktif)'
      );
      await loadConfig();
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    try {
      const res = await apiFetch('/owner/telegram-test', { method: 'POST' });
      if (res?.migrated_chat_id) {
        await loadConfig();
        onNotify(`Grup diperbarui ke Supergroup (${res.migrated_chat_id}) & pesan tes terkirim`);
      } else {
        onNotify('Pesan tes berhasil dikirim ke Telegram');
      }
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function handleDisconnect() {
    if (!confirm('Putuskan sambungan Bot Telegram dari sistem?')) return;
    try {
      await apiFetch('/owner/telegram-disconnect', { method: 'POST' });
      onNotify('Bot Telegram diputuskan');
      await loadConfig();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function unbindRoom(roomId: number) {
    try {
      await apiFetch('/owner/telegram-unbind-room', {
        method: 'POST',
        body: JSON.stringify({ room_id: roomId }),
      });
      onNotify(`Ikatan grup Telegram pada ruangan #${roomId} dilepas`);
      await loadConfig();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  const isConnected = Boolean(cfg?.connected);

  return (
    <div className="space-y-6">
      {/* Configuration Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1C2434]">Pengaturan Bot Telegram</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Hubungkan bot dari @BotFather untuk kontrol buka/tutup shift grup dan laporan otomatis.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm border ${
              isConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {isConnected ? `TERHUBUNG (@${cfg.bot_username || 'bot'})` : 'BELUM AKTIF / PERSIAPAN'}
          </span>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C2434] mb-1">
                Bot Token (dari @BotFather)
              </label>
              <input
                type="password"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder={
                  isConnected
                    ? `Token tersimpan (${cfg.masked_token}) — kosongkan jika tidak diubah`
                    : 'Contoh: 7123456789:AAF...'
                }
                className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C2434] mb-1">
                Chat ID Owner / Grup Laporan Pusat (Opsional)
              </label>
              <input
                type="text"
                value={ownerChatId}
                onChange={(e) => setOwnerChatId(e.target.value)}
                placeholder="Contoh: -1001234567890 atau ID Telegram Owner"
                className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1C2434] mb-1">
                Auto-Reset Data Result Telegram (Agar Database Ringan)
              </label>
              <select
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-sm bg-white focus:outline-none focus:border-[#3C50E0]"
              >
                <option value="3">Hapus Otomatis Setiap 3 Hari</option>
                <option value="7">Hapus Otomatis Setiap 7 Hari (Rekomendasi)</option>
                <option value="14">Hapus Otomatis Setiap 14 Hari</option>
                <option value="30">Hapus Otomatis Setiap 30 Hari</option>
                <option value="0">Nonaktif (Hapus Manual Saja)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-medium text-[#1C2434]">Notifikasi Otomatis ke Telegram Owner</div>
            <div className="flex flex-wrap gap-4 text-xs text-[#475569]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flags.room_shift}
                  onChange={(e) => setFlags({ ...flags, room_shift: e.target.checked })}
                />
                <span>Rekap saat ruangan dibuka / ditutup</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flags.new_register}
                  onChange={(e) => setFlags({ ...flags, new_register: e.target.checked })}
                />
                <span>Notifikasi pendaftar akun baru (butuh ACC)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flags.finance_requests}
                  onChange={(e) => setFlags({ ...flags, finance_requests: e.target.checked })}
                />
                <span>Notifikasi pengajuan Deposit Admin &amp; Tarik Gaji</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-xs font-medium rounded-sm disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan & Sambungkan Bot'}
            </button>
            <button
              type="button"
              disabled={!isConnected || !ownerChatId}
              onClick={handleTest}
              className="px-3.5 py-2 border border-[#E2E8F0] hover:bg-slate-50 text-xs font-medium rounded-sm disabled:opacity-50"
            >
              Tes Kirim Pesan
            </button>
            {isConnected && (
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-3.5 py-2 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded-sm"
              >
                Putuskan Bot
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Room Binding Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
        <h3 className="text-sm font-semibold text-[#1C2434] mb-3">Daftar Status Ruangan &amp; Grup Terikat</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                <th className="py-2 px-3">ID Room</th>
                <th className="py-2 px-3">Nama Ruangan</th>
                <th className="py-2 px-3">Grup Telegram Terikat</th>
                <th className="py-2 px-3">Status Room</th>
                <th className="py-2 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {cfg?.rooms?.map((r: any) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-mono">#{r.id}</td>
                  <td className="py-2 px-3 font-medium">{r.name}</td>
                  <td className="py-2 px-3">
                    {r.telegram_chat_id ? (
                      <span>
                        {r.telegram_group_title || 'Grup'}{' '}
                        <span className="font-mono text-[#64748B]">({r.telegram_chat_id})</span>
                      </span>
                    ) : (
                      <span className="text-[#64748B]">Belum Terikat</span>
                    )}
                  </td>
                  <td className="py-2 px-3 uppercase">{r.status}</td>
                  <td className="py-2 px-3 text-right">
                    {r.telegram_chat_id ? (
                      <button
                        type="button"
                        onClick={() => unbindRoom(r.id)}
                        className="px-2.5 py-1 border border-red-200 text-red-700 hover:bg-red-50 rounded-sm"
                      >
                        Lepas Ikatan
                      </button>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <TelegramResultsCard isOwner={true} onNotify={onNotify} />

      {/* Panduan Button at the very bottom */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C2434]">Pusat Bantuan &amp; Penjelasan Fitur</h3>
            <p className="text-xs text-[#64748B]">
              Klik tombol Panduan untuk melihat penjelasan lengkap fungsi setiap tombol dan urutan pemasangan bot.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="px-4 py-2 bg-[#1C2434] hover:bg-slate-800 text-white text-xs font-medium rounded-sm"
          >
            {showGuide ? 'Tutup Panduan' : 'Panduan'}
          </button>
        </div>

        {showGuide && (
          <div className="pt-4 border-t border-[#E2E8F0] space-y-5 text-xs text-[#334155]">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-[#1C2434]">
                1. Penjelasan Kolom Pengaturan Bot
              </h4>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Bot Token (dari @BotFather):</strong> Kode rahasia bot yang didapat setelah membuat bot baru
                  di <code>@BotFather</code> (perintah <code>/newbot</code>).
                </li>
                <li>
                  <strong>Chat ID Owner / Grup Laporan Pusat (Opsional):</strong> Alamat ID akun Telegram pribadi Owner
                  atau ID grup pusat untuk menerima laporan otomatis. Boleh dikosongkan jika bot hanya dipakai di
                  grup masing-masing ruangan. Cara cek ID pribadi: chat <code>@userinfobot</code>. Cara cek ID grup:
                  masukkan <code>@RawDataBot</code> ke grup (angka diawali tanda minus, misal <code>-1001234567890</code>).
                </li>
                <li>
                  <strong>Notifikasi Otomatis ke Telegram Owner:</strong> Pilihan laporan otomatis yang dikirim bot ke
                  Chat ID Owner (rekap saat ruangan dibuka/ditutup, notifikasi pendaftar akun baru butuh ACC, serta
                  notifikasi pengajuan Deposit Admin &amp; Tarik Gaji).
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-[#1C2434]">
                2. Penjelasan Fungsi Setiap Tombol di Menu Bot Telegram
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse border border-[#E2E8F0]">
                  <thead>
                    <tr className="bg-[#F7F9FC] text-[#64748B] uppercase">
                      <th className="py-2 px-3 border border-[#E2E8F0]">Nama Tombol</th>
                      <th className="py-2 px-3 border border-[#E2E8F0]">Fungsi Saat Diklik</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-2 px-3 border border-[#E2E8F0] font-semibold">Simpan &amp; Sambungkan Bot</td>
                      <td className="py-2 px-3 border border-[#E2E8F0]">
                        Memeriksa keaslian Bot Token ke server Telegram, mendaftarkan webhook otomatis ke website, dan
                        mengubah status menjadi <strong>TERHUBUNG</strong>. Jika hanya mengubah Chat ID / checklist,
                        token lama tetap tersimpan aman.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 border border-[#E2E8F0] font-semibold">Tes Kirim Pesan</td>
                      <td className="py-2 px-3 border border-[#E2E8F0]">
                        Mengirim 1 pesan percobaan ke kolom <em>Chat ID Owner / Grup Laporan Pusat</em> untuk
                        memastikan bot sudah aktif dan bisa mengirim pesan.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 border border-[#E2E8F0] font-semibold">Putuskan Bot</td>
                      <td className="py-2 px-3 border border-[#E2E8F0]">
                        Memutus sambungan webhook dan menghapus token bot dari sistem (status kembali menjadi{' '}
                        <strong>BELUM AKTIF</strong>). Data ruangan dan antrean tidak ikut terhapus.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 border border-[#E2E8F0] font-semibold">Lepas Ikatan</td>
                      <td className="py-2 px-3 border border-[#E2E8F0]">
                        Memutus hubungan antara sebuah grup Telegram dengan ruangan tertentu di tabel{' '}
                        <em>Daftar Status Ruangan &amp; Grup Terikat</em>.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-[#1C2434]">
                3. Urutan Pemasangan &amp; Perintah Bot di Grup
              </h4>
              <ol className="list-decimal pl-5 space-y-1.5">
                <li>
                  Buat bot di <code>@BotFather</code> (ketik <code>/newbot</code>), salin Token, lalu tempel di menu ini
                  dan klik <strong>Simpan &amp; Sambungkan Bot</strong>.
                </li>
                <li>
                  Masukkan bot ke grup Telegram ruangan (aturan: 1 ruangan = 1 grup) dan jadikan bot sebagai{' '}
                  <strong>Admin Grup</strong> agar bisa membuka/mengunci chat anggota.
                </li>
                <li>
                  Di dalam grup, ketik <code>/bind &lt;id_ruangan&gt;</code> (contoh: <code>/bind 3</code>) untuk
                  mengikat grup ke ruangan.
                </li>
                <li>
                  Perintah harian di grup: <code>/start</code> (buka ruangan &amp; buka izin chat grup),{' '}
                  <code>/finish</code> (tutup ruangan, kunci izin chat grup &amp; kirim rekap),{' '}
                  <code>/rekap</code> atau <code>/rekap 24h</code> (cek angka pengiriman tanpa mengubah saldo),{' '}
                  <code>/nomor</code> (daftar nomor terkirim, otomatis jadi file <code>.txt</code> jika panjang), dan{' '}
                  <code>/unbind</code> (lepas ikatan grup).
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
