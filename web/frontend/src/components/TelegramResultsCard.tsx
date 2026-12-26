import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Props {
  isOwner?: boolean;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const TelegramResultsCard: React.FC<Props> = ({ isOwner = false, onNotify }) => {
  const [range, setRange] = useState<'today' | 'yesterday' | '7d' | 'all'>('7d');
  const [roomId, setRoomId] = useState<string>('0');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  async function loadResults(targetRange = range, targetRoom = roomId) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range: targetRange, room_id: targetRoom });
      const res = await apiFetch(`/telegram-results?${qs.toString()}`);
      setData(res);
    } catch (err: any) {
      onNotify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadResults(range, roomId);
  }, [range, roomId]);

  async function handleReset(mode: 'expired' | 'all') {
    const label =
      mode === 'all'
        ? 'Hapus SEMUA data result Telegram sekarang? Pastikan sudah diekspor jika masih dibutuhkan.'
        : 'Jalankan pembersihan data yang melewati batas hari Auto-Reset sekarang?';
    if (!confirm(label)) return;
    try {
      const res = await apiFetch('/owner/telegram-results/reset', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      onNotify(`Berhasil menghapus ${res.deleted || 0} data result Telegram`);
      await loadResults();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  function handleExportCsv() {
    const rows: any[] = data?.per_user || [];
    if (rows.length === 0) {
      onNotify('Tidak ada data untuk diekspor', true);
      return;
    }
    const header = ['User Telegram', 'Ruangan', 'Rate', 'Verif (ACC)', 'Pending', 'Reject', 'Estimasi Payment'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${String(r.tg_username || '').replace(/"/g, '""')}"`,
          `"${String(r.room_name || '').replace(/"/g, '""')}"`,
          r.rate_per_msg,
          r.verified_db,
          r.pending_db,
          r.rejected_db,
          r.estimated_pay,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-telegram-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const retentionDays = data?.retention_days ?? 7;
  const totals = data?.totals || { verified_db: 0, pending_db: 0, rejected_db: 0, estimated_pay: 0 };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#1C2434]">
            Rekap Result Telegram (Acuan Payment Admin)
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Setoran video dari grup Telegram yang sudah di-ACC, Pending, atau Reject. Tidak mengubah saldo MacroDroid web.
          </p>
        </div>
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-sm bg-[#F1F5F9] text-[#475569]">
          {retentionDays > 0 ? `Auto-Reset: ${retentionDays} Hari` : 'Auto-Reset: Nonaktif (Manual)'}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as any)}
            className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
          >
            <option value="today">Hari Ini (WIB)</option>
            <option value="yesterday">Kemarin (WIB)</option>
            <option value="7d">7 Hari Terakhir</option>
            <option value="all">Semua Data Aktif</option>
          </select>

          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
          >
            <option value="0">Semua Ruangan</option>
            {(data?.rooms || []).map((r: any) => (
              <option key={r.id} value={String(r.id)}>
                #{r.id} {r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadResults()}
            disabled={loading}
            className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm hover:bg-[#F7F9FC] text-[#1C2434]"
          >
            {loading ? 'Memuat...' : 'Muat Ulang'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm hover:bg-[#F7F9FC] text-[#1C2434]"
          >
            {showLogs ? 'Sembunyikan Log Video' : 'Lihat Log Video'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 text-xs bg-[#1C2434] text-white rounded-sm hover:opacity-90"
          >
            Ekspor CSV
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => handleReset('all')}
              className="px-3 py-1.5 text-xs border border-[#DC2626] text-[#DC2626] rounded-sm hover:bg-[#FEE2E2]/40"
            >
              Reset Semua
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="border border-[#E2E8F0] rounded-sm p-3 bg-[#F7F9FC]">
          <div className="text-[11px] text-[#64748B] uppercase">Total Verified (ACC)</div>
          <div className="text-base font-bold text-[#10B981] mt-0.5">
            {Number(totals.verified_db).toLocaleString('id-ID')} db
          </div>
        </div>
        <div className="border border-[#E2E8F0] rounded-sm p-3 bg-[#F7F9FC]">
          <div className="text-[11px] text-[#64748B] uppercase">Total Pending</div>
          <div className="text-base font-bold text-[#D97706] mt-0.5">
            {Number(totals.pending_db).toLocaleString('id-ID')} db
          </div>
        </div>
        <div className="border border-[#E2E8F0] rounded-sm p-3 bg-[#F7F9FC]">
          <div className="text-[11px] text-[#64748B] uppercase">Total Reject</div>
          <div className="text-base font-bold text-[#DC2626] mt-0.5">
            {Number(totals.rejected_db).toLocaleString('id-ID')} db
          </div>
        </div>
        <div className="border border-[#E2E8F0] rounded-sm p-3 bg-[#F7F9FC]">
          <div className="text-[11px] text-[#64748B] uppercase">Estimasi Payment (Verif × Rate)</div>
          <div className="text-base font-bold text-[#3C50E0] mt-0.5">
            Rp {Number(totals.estimated_pay).toLocaleString('id-ID')}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
              <th className="py-2 px-3">User Telegram</th>
              <th className="py-2 px-3">Ruangan / Grup</th>
              <th className="py-2 px-3 text-right">Rate/DB</th>
              <th className="py-2 px-3 text-right">Verif (ACC)</th>
              <th className="py-2 px-3 text-right">Pending</th>
              <th className="py-2 px-3 text-right">Reject</th>
              <th className="py-2 px-3 text-right">Estimasi Payment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(data?.per_user || []).map((u: any, idx: number) => (
              <tr key={`${u.tg_user_id}-${u.room_id || 'x'}-${idx}`}>
                <td className="py-2 px-3 font-medium text-[#1C2434]">{u.tg_username}</td>
                <td className="py-2 px-3 text-[#475569]">{u.room_name}</td>
                <td className="py-2 px-3 text-right text-[#64748B]">
                  Rp {Number(u.rate_per_msg || 0).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-3 text-right font-semibold text-[#10B981]">
                  {Number(u.verified_db).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-3 text-right font-semibold text-[#D97706]">
                  {Number(u.pending_db).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-3 text-right font-semibold text-[#DC2626]">
                  {Number(u.rejected_db).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-3 text-right font-bold text-[#1C2434]">
                  Rp {Number(u.estimated_pay || 0).toLocaleString('id-ID')}
                </td>
              </tr>
            ))}
            {(!data?.per_user || data.per_user.length === 0) && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-[#64748B]">
                  Belum ada setoran result video Telegram pada periode ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showLogs && (
        <div className="pt-2 border-t border-[#E2E8F0]">
          <h4 className="text-xs font-semibold text-[#1C2434] mb-2">
            Log Setoran Video Terbaru (Maks 100)
          </h4>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                  <th className="py-1.5 px-2.5">#ID</th>
                  <th className="py-1.5 px-2.5">Tanggal</th>
                  <th className="py-1.5 px-2.5">User</th>
                  <th className="py-1.5 px-2.5">Ruangan</th>
                  <th className="py-1.5 px-2.5">Target</th>
                  <th className="py-1.5 px-2.5 text-right">Klaim DB</th>
                  <th className="py-1.5 px-2.5">Status</th>
                  <th className="py-1.5 px-2.5">ACC / Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(data?.logs || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="py-1.5 px-2.5 font-mono">#{l.id}</td>
                    <td className="py-1.5 px-2.5 text-[#64748B]">{l.report_date}</td>
                    <td className="py-1.5 px-2.5 font-medium">{l.tg_username}</td>
                    <td className="py-1.5 px-2.5 text-[#475569]">{l.room_name}</td>
                    <td className="py-1.5 px-2.5 font-mono text-[#64748B]">{l.phone_target || '-'}</td>
                    <td className="py-1.5 px-2.5 text-right font-semibold">
                      {Number(l.claimed_qty).toLocaleString('id-ID')}
                    </td>
                    <td className="py-1.5 px-2.5">
                      <span
                        className={`px-1.5 py-0.5 rounded-sm text-[10px] font-semibold ${
                          l.status === 'VERIFIED'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : l.status === 'REJECTED'
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 text-[#475569]">{l.reviewed_by || '-'}</td>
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
