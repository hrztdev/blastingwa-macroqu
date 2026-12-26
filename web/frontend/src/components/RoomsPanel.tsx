import React, { useEffect, useState } from 'react';
import { apiFetch, formatRp, getStoredToken } from '../lib/api';

interface Props {
  rooms: any[];
  allRoomsForOwner?: any[];
  selectedRoom: any;
  activeRoomQueue: any[];
  activeRoomSent: any[];
  activeRoomFailed: any[];
  depositRate: number;
  userRole: string;
  onSelectRoom: (roomId: number) => void;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const RoomsPanel: React.FC<Props> = ({
  rooms,
  allRoomsForOwner = [],
  selectedRoom,
  activeRoomQueue,
  activeRoomSent,
  activeRoomFailed,
  depositRate,
  userRole,
  onSelectRoom,
  onRefresh,
  onNotify,
}) => {
  const [newRoom, setNewRoom] = useState({
    name: '',
    rate_per_msg: '750',
    delay_seconds: '3',
    rules_note: '',
  });
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [tplTitle, setTplTitle] = useState('Promo Utama');
  const [tplText, setTplText] = useState('');
  const [templates, setTemplates] = useState<any[]>([]);
  const [settingsForm, setSettingsForm] = useState({
    name: '',
    rate_per_msg: '',
    delay_seconds: '',
    max_followers: '',
    rules_note: '',
    watch_enabled: false,
    watch_phone: '',
    watch_message: '',
    watch_mode: 'idle',
    watch_interval_val: '15',
    watch_interval_unit: 'minutes' as 'minutes' | 'hours',
  });

  useEffect(() => {
    if (!selectedRoom) return;
    const mins = Number(selectedRoom.watch_interval_minutes || 15);
    const useHours = mins >= 60 && mins % 60 === 0;
    setSettingsForm({
      name: selectedRoom.name || '',
      rate_per_msg: String(selectedRoom.rate_per_msg ?? 750),
      delay_seconds: String(selectedRoom.delay_seconds ?? 3),
      max_followers: String(selectedRoom.max_followers ?? 20),
      rules_note: selectedRoom.rules_note || '',
      watch_enabled: Boolean(selectedRoom.watch_enabled),
      watch_phone: selectedRoom.watch_phone || '',
      watch_message: selectedRoom.watch_message || '',
      watch_mode: selectedRoom.watch_mode === 'periodic' ? 'periodic' : 'idle',
      watch_interval_val: String(useHours ? mins / 60 : mins),
      watch_interval_unit: useHours ? 'hours' : 'minutes',
    });
    apiFetch(`/rooms/${selectedRoom.id}/templates`)
      .then((res) => setTemplates(res.templates || []))
      .catch(() => setTemplates([]));
  }, [selectedRoom?.id]);

  async function createRoom(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: newRoom.name,
          rate_per_msg: Number(newRoom.rate_per_msg),
          delay_seconds: Number(newRoom.delay_seconds),
          rules_note: newRoom.rules_note,
        }),
      });
      setNewRoom({ name: '', rate_per_msg: '750', delay_seconds: '3', rules_note: '' });
      onNotify('Ruangan berhasil dibuat');
      onRefresh();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function toggleRoom(room: any) {
    try {
      await apiFetch(`/rooms/${room.id}/${room.status === 'open' ? 'close' : 'open'}`, { method: 'POST' });
      onNotify(room.status === 'open' ? 'Ruangan ditutup & proses dikembalikan ke ready' : 'Ruangan dibuka');
      onRefresh();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    try {
      const rawInterval = Math.max(1, Number(settingsForm.watch_interval_val || 15));
      const intervalMinutes = settingsForm.watch_interval_unit === 'hours' ? rawInterval * 60 : rawInterval;
      await apiFetch(`/rooms/${selectedRoom.id}/settings`, {
        method: 'POST',
        body: JSON.stringify({
          name: settingsForm.name,
          rate_per_msg: Number(settingsForm.rate_per_msg),
          delay_seconds: Number(settingsForm.delay_seconds),
          max_followers: Number(settingsForm.max_followers),
          rules_note: settingsForm.rules_note,
          watch_enabled: settingsForm.watch_enabled,
          watch_phone: settingsForm.watch_phone || null,
          watch_message: settingsForm.watch_message,
          watch_mode: settingsForm.watch_mode,
          watch_interval_minutes: intervalMinutes,
        }),
      });
      onNotify('Pengaturan ruangan & pantau disimpan');
      onRefresh();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    setImportMsg(null);
    try {
      const res = await apiFetch(`/rooms/${selectedRoom.id}/import-db`, {
        method: 'POST',
        body: JSON.stringify({ numbers: importText }),
      });
      setImportText('');
      const okMsg = `Berhasil import ${res.inserted} nomor (biaya: ${formatRp(res.cost)})`;
      setImportMsg({ text: okMsg, isError: false });
      onNotify(okMsg);
      onRefresh();
    } catch (err: any) {
      const errMsg = err.message || 'Gagal upload DB';
      setImportMsg({ text: errMsg, isError: true });
      onNotify(errMsg, true);
    }
  }

  async function addTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    try {
      await apiFetch(`/rooms/${selectedRoom.id}/templates`, {
        method: 'POST',
        body: JSON.stringify({ title: tplTitle || 'Template', content: tplText }),
      });
      setTplText('');
      const res = await apiFetch(`/rooms/${selectedRoom.id}/templates`);
      setTemplates(res.templates || []);
      onNotify('Template disimpan');
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function queueAction(action: string) {
    if (!selectedRoom) return;
    try {
      await apiFetch(`/rooms/${selectedRoom.id}/queue/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      onNotify(`Aksi antrean (${action}) selesai`);
      onRefresh();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  async function downloadExcel() {
    if (!selectedRoom) return;
    try {
      const token = getStoredToken();
      const res = await fetch(`/api/rooms/${selectedRoom.id}/export-excel`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Gagal unduh Excel (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan_blastwa_room_${selectedRoom.id}.xls`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onNotify(err.message || 'Gagal mengunduh Excel', true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Create & List My Rooms (Max 5) */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1C2434]">
              Manajemen Ruangan Saya ({rooms.length} / 5 Ruangan)
            </h2>
            <p className="text-xs text-[#64748B]">
              Tarif import DB: {userRole === 'owner' ? 'Gratis (Owner)' : `${formatRp(depositRate)} / DB`}
            </p>
          </div>
        </div>

        <form onSubmit={createRoom} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-[#F8FAFC] p-3 border border-[#E2E8F0] rounded-sm">
          <input
            type="text"
            placeholder="Nama Ruangan Baru"
            value={newRoom.name}
            onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })}
            className="px-3 py-1.5 text-sm border border-[#E2E8F0] bg-white rounded-sm"
            required
          />
          <input
            type="number"
            placeholder="Rate Gaji (Rp)"
            value={newRoom.rate_per_msg}
            onChange={(e) => setNewRoom({ ...newRoom, rate_per_msg: e.target.value })}
            className="px-3 py-1.5 text-sm border border-[#E2E8F0] bg-white rounded-sm tabular-nums"
          />
          <input
            type="number"
            placeholder="Jeda Detik"
            value={newRoom.delay_seconds}
            onChange={(e) => setNewRoom({ ...newRoom, delay_seconds: e.target.value })}
            className="px-3 py-1.5 text-sm border border-[#E2E8F0] bg-white rounded-sm tabular-nums"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-xs font-medium rounded-sm"
          >
            + Buat Ruangan Baru
          </button>
          <input
            type="text"
            placeholder="Aturan / Keterangan Ruangan (Opsional)"
            value={newRoom.rules_note}
            onChange={(e) => setNewRoom({ ...newRoom, rules_note: e.target.value })}
            className="sm:col-span-4 px-3 py-1.5 text-xs border border-[#E2E8F0] bg-white rounded-sm"
          />
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-xs font-semibold text-[#64748B] uppercase">
                <th className="py-2.5 px-3">Nama Ruangan</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Rate / Jeda</th>
                <th className="py-2.5 px-3 text-right">Sisa DB</th>
                <th className="py-2.5 px-3 text-right">Follower</th>
                <th className="py-2.5 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {rooms.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onSelectRoom(r.id)}
                  className={`cursor-pointer hover:bg-[#F8FAFC] ${
                    selectedRoom?.id === r.id ? 'bg-blue-50/50' : ''
                  }`}
                >
                  <td className="py-2.5 px-3 font-medium">
                    <span className="font-mono text-xs text-[#64748B] mr-1.5">#{r.id}</span>
                    {r.name}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded-sm ${
                        r.status === 'open'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {r.status === 'open' ? 'BUKA' : 'TUTUP'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-xs">
                    {formatRp(r.rate_per_msg)} • {r.delay_seconds}d
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-medium">{r.ready_count ?? 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {r.follower_count ?? 0} / {r.max_followers ?? 20}
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onSelectRoom(r.id)}
                      className="px-2.5 py-1 text-xs border border-[#E2E8F0] hover:bg-slate-50 rounded-sm"
                    >
                      Kelola
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRoom(r)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm border ${
                        r.status === 'open'
                          ? 'border-red-200 text-red-700 bg-red-50'
                          : 'border-emerald-200 text-emerald-700 bg-emerald-50'
                      }`}
                    >
                      {r.status === 'open' ? 'Tutup' : 'Buka'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Room Monitor + DB & Template + Settings */}
      {selectedRoom && (
        <>
          <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#1C2434]">
                  Monitor Ruangan Aktif: #{selectedRoom.id} {selectedRoom.name} ({selectedRoom.status.toUpperCase()})
                </h3>
                <p className="text-xs text-[#64748B] tabular-nums mt-0.5">
                  Ready: {selectedRoom.ready_count ?? 0} • Proses: {selectedRoom.processing_count ?? 0} • Terkirim:{' '}
                  {selectedRoom.sent_count ?? 0} • Gagal: {selectedRoom.failed_count ?? 0} • Non-WA:{' '}
                  {selectedRoom.non_wa_count ?? 0}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => queueAction('reset_processing')}
                  className="px-2.5 py-1 text-xs border border-[#E2E8F0] hover:bg-slate-50 rounded-sm"
                >
                  Reset Proses Macet
                </button>
                <button
                  type="button"
                  onClick={() => queueAction('retry_all_failed')}
                  className="px-2.5 py-1 text-xs border border-[#E2E8F0] hover:bg-slate-50 rounded-sm"
                >
                  Jadikan Semua Gagal ke Ready
                </button>
                <button
                  type="button"
                  onClick={downloadExcel}
                  className="px-2.5 py-1 text-xs bg-emerald-600 text-white hover:bg-emerald-700 rounded-sm font-medium"
                >
                  Download Excel (.XLS)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="border border-[#E2E8F0] rounded-sm p-3">
                <h4 className="text-xs font-semibold text-[#1C2434] mb-2">Antrean Aktif (Ready &amp; Processing)</h4>
                <div className="max-h-48 overflow-y-auto text-xs space-y-1">
                  {activeRoomQueue.map((q) => (
                    <div key={q.id} className="flex justify-between py-1 border-b border-slate-100">
                      <span className="font-mono">
                        {q.phone} {q.target_name ? `(${q.target_name})` : ''}
                      </span>
                      <span className="uppercase text-[10px] font-semibold text-[#64748B]">{q.status}</span>
                    </div>
                  ))}
                  {activeRoomQueue.length === 0 && <p className="text-[#64748B]">Tidak ada antrean aktif.</p>}
                </div>
              </div>

              <div className="border border-[#E2E8F0] rounded-sm p-3">
                <h4 className="text-xs font-semibold text-[#1C2434] mb-2">Riwayat Terkirim SENT (Maks. 25)</h4>
                <div className="max-h-48 overflow-y-auto text-xs space-y-1">
                  {activeRoomSent.map((q) => (
                    <div key={q.id} className="flex justify-between py-1 border-b border-slate-100">
                      <span className="font-mono">{q.phone}</span>
                      <span className="text-[#64748B]">{q.worker_username || '-'}</span>
                    </div>
                  ))}
                  {activeRoomSent.length === 0 && <p className="text-[#64748B]">Belum ada nomor SENT.</p>}
                </div>
              </div>

              <div className="border border-[#E2E8F0] rounded-sm p-3">
                <h4 className="text-xs font-semibold text-[#1C2434] mb-2">Gagal &amp; Non-WA</h4>
                <div className="max-h-48 overflow-y-auto text-xs space-y-1">
                  {activeRoomFailed.map((q) => (
                    <div key={q.id} className="flex justify-between py-1 border-b border-slate-100">
                      <span className="font-mono">{q.phone}</span>
                      <span className="uppercase text-[10px] text-red-600">{q.status}</span>
                    </div>
                  ))}
                  {activeRoomFailed.length === 0 && <p className="text-[#64748B]">Tidak ada nomor gagal/non-WA.</p>}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* DB & Template */}
            <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-5">
              <form onSubmit={handleImport} className="space-y-2">
                <label className="block text-sm font-semibold text-[#1C2434]">
                  Upload DB Target (Format 11 Kolom: Nomor | Var1/Nama | Var2 | ... | Var10)
                </label>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={'081234567890|Budi|331901...|Laki-laki|PT Maju|Alamat|...|Var10\n628987654321|Siti|332001...'}
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-sm"
                  required
                />
                {importMsg && (
                  <div
                    className={`px-3 py-2 text-xs rounded-sm border ${
                      importMsg.isError
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {importMsg.text}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-xs font-medium rounded-sm"
                  >
                    + Upload ke Ruangan
                  </button>
                  <button
                    type="button"
                    onClick={() => queueAction('clear_done')}
                    className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                  >
                    Bersihkan Selesai
                  </button>
                  <button
                    type="button"
                    onClick={() => queueAction('clear_all')}
                    className="px-2.5 py-1.5 text-xs border border-red-200 text-red-700 rounded-sm"
                  >
                    Hapus Semua DB
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                <form onSubmit={addTemplate} className="space-y-2">
                  <label className="block text-sm font-semibold text-[#1C2434]">
                    Template Pesan — #{selectedRoom.id} {selectedRoom.name} ({'{var1}'} / {'{nama}'} s.d. {'{var10}'},{' '}
                    {'{Halo|Hai}'})
                  </label>
                  <input
                    type="text"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="Judul Template"
                    className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                  />
                  <textarea
                    rows={3}
                    value={tplText}
                    onChange={(e) => setTplText(e.target.value)}
                    placeholder="{Halo|Hai} Kak {nama}, info promo spesial untuk wilayah {var1}..."
                    className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-sm"
                    required
                  />
                  <button type="submit" className="px-3 py-1.5 bg-[#1C2434] text-white text-xs font-medium rounded-sm">
                    + Simpan Template
                  </button>
                </form>

                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {templates.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-start justify-between gap-2 p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs"
                    >
                      <div>
                        <div className="font-semibold">{t.title}</div>
                        <div className="text-[#1C2434] whitespace-pre-wrap">{t.content}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/rooms/${selectedRoom.id}/templates`, {
                            method: 'POST',
                            body: JSON.stringify({ delete_id: t.id }),
                          });
                          const res = await apiFetch(`/rooms/${selectedRoom.id}/templates`);
                          setTemplates(res.templates || []);
                        }}
                        className="text-red-600 hover:underline shrink-0"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Settings & Watch Phone */}
            <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
              <form onSubmit={saveSettings} className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                  <h3 className="text-sm font-semibold text-[#1C2434]">Nomor Wajib Awal Blast (Pantau)</h3>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.watch_enabled}
                      onChange={(e) => setSettingsForm({ ...settingsForm, watch_enabled: e.target.checked })}
                    />
                    <span>{settingsForm.watch_enabled ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Nomor WA Pantau</label>
                    <input
                      type="text"
                      placeholder="089512345678"
                      value={settingsForm.watch_phone}
                      onChange={(e) => setSettingsForm({ ...settingsForm, watch_phone: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Pesan Wajib ({'{hp}'} &amp; {'{waktu}'})</label>
                    <input
                      type="text"
                      placeholder="Tes pantau dari {hp} jam {waktu}"
                      value={settingsForm.watch_message}
                      onChange={(e) => setSettingsForm({ ...settingsForm, watch_message: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Mode Jeda Ulang</label>
                    <select
                      value={settingsForm.watch_mode}
                      onChange={(e) => setSettingsForm({ ...settingsForm, watch_mode: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                    >
                      <option value="idle">Saat Idle / Sesi Baru (Rekomendasi)</option>
                      <option value="periodic">Berkala Setiap X Waktu</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Jeda Ulang Wajib Pantau</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        value={settingsForm.watch_interval_val}
                        onChange={(e) => setSettingsForm({ ...settingsForm, watch_interval_val: e.target.value })}
                        className="w-24 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm tabular-nums"
                      />
                      <select
                        value={settingsForm.watch_interval_unit}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, watch_interval_unit: e.target.value as 'minutes' | 'hours' })
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                      >
                        <option value="minutes">Menit</option>
                        <option value="hours">Jam</option>
                      </select>
                    </div>
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-[#1C2434] pt-2 border-t border-[#E2E8F0]">
                  Pengaturan &amp; Aturan Ruangan
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Nama Ruangan</label>
                    <input
                      type="text"
                      value={settingsForm.name}
                      onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Maksimal Follower</label>
                    <input
                      type="number"
                      min="1"
                      value={settingsForm.max_followers}
                      onChange={(e) => setSettingsForm({ ...settingsForm, max_followers: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#E2E8F0] rounded-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Rate Gaji Worker (Rp)</label>
                    <input
                      type="number"
                      value={settingsForm.rate_per_msg}
                      onChange={(e) => setSettingsForm({ ...settingsForm, rate_per_msg: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Kecepatan Jeda (Detik)</label>
                    <input
                      type="number"
                      value={settingsForm.delay_seconds}
                      onChange={(e) => setSettingsForm({ ...settingsForm, delay_seconds: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs text-[#64748B] mb-1">Keterangan / Aturan Wajib untuk Worker</label>
                    <textarea
                      rows={2}
                      value={settingsForm.rules_note}
                      onChange={(e) => setSettingsForm({ ...settingsForm, rules_note: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1C2434] hover:bg-slate-800 text-white text-xs font-medium rounded-sm"
                >
                  SIMPAN PENGATURAN
                </button>
              </form>
            </div>
          </div>
        </>
      )}

      {/* Owner view: All Rooms across System */}
      {userRole === 'owner' && allRoomsForOwner.length > 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
          <h3 className="text-sm font-semibold text-[#1C2434] mb-3">Semua Ruangan di Sistem (Owner &amp; Admin)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                  <th className="py-2 px-3">Ruangan</th>
                  <th className="py-2 px-3">Pembuat</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Sisa DB</th>
                  <th className="py-2 px-3 text-right">Follower</th>
                  <th className="py-2 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {allRoomsForOwner.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 font-medium">#{r.id} {r.name}</td>
                    <td className="py-2 px-3">{r.creator_name}</td>
                    <td className="py-2 px-3 uppercase">{r.status}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{r.ready_count}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{r.follower_count}</td>
                    <td className="py-2 px-3 text-right">
                      {r.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => toggleRoom(r)}
                          className="px-2 py-0.5 border border-red-200 text-red-700 bg-red-50 rounded-sm"
                        >
                          Tutup Ruangan
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
