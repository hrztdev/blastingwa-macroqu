import React, { useEffect, useState } from 'react';
import { apiFetch, formatRp } from '../lib/api';

interface Props {
  depositRate: number;
  onRefreshDashboard: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const OwnerPanel: React.FC<Props> = ({
  depositRate,
  onRefreshDashboard,
  onNotify,
}) => {
  const [data, setData] = useState<any>(null);
  const [rateInput, setRateInput] = useState(String(depositRate));
  const [bankForm, setBankForm] = useState({
    account_type: 'bank',
    bank_name: '',
    account_number: '',
    account_name: '',
    note: '',
  });
  const [badgeMap, setBadgeMap] = useState<Record<number, string>>({});
  const [resetPassMap, setResetPassMap] = useState<Record<number, string>>({});
  const [renameMap, setRenameMap] = useState<Record<number, string>>({});
  const [newUserForm, setNewUserForm] = useState({
    username: '',
    full_name: '',
    password: '',
    role: 'user',
    room_name: '',
  });

  async function loadOwnerData() {
    try {
      const res = await apiFetch('/owner/overview');
      setData(res);
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  useEffect(() => {
    loadOwnerData();
  }, []);

  async function act(path: string, body: Record<string, unknown>, msg: string) {
    try {
      await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      onNotify(msg);
      await loadOwnerData();
      onRefreshDashboard();
    } catch (err: any) {
      onNotify(err.message, true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Rate Deposit & Payment Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
          <h3 className="text-sm font-semibold text-[#1C2434] mb-3">Rate Deposit Wajib per DB (Rp / DB)</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act('/owner/settings', { deposit_rate_per_db: Number(rateInput) }, 'Rate deposit diperbarui');
            }}
            className="flex gap-2"
          >
            <input
              type="number"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="flex-1 px-3 py-1.5 text-sm border border-[#E2E8F0] rounded-sm tabular-nums"
            />
            <button type="submit" className="px-4 py-1.5 bg-[#3C50E0] text-white text-xs font-medium rounded-sm">
              Simpan Rate
            </button>
          </form>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#1C2434]">Rekening / E-Wallet Tujuan Deposit</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act('/owner/payment-accounts', bankForm, 'Rekening tujuan ditambahkan');
              setBankForm({ account_type: 'bank', bank_name: '', account_number: '', account_name: '', note: '' });
            }}
            className="grid grid-cols-2 gap-2"
          >
            <select
              value={bankForm.account_type}
              onChange={(e) => setBankForm({ ...bankForm, account_type: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
            >
              <option value="bank">Rekening Bank</option>
              <option value="ewallet">E-Wallet</option>
            </select>
            <input
              placeholder="BCA / DANA / GoPay"
              value={bankForm.bank_name}
              onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
              required
            />
            <input
              placeholder="Nomor Rekening / HP"
              value={bankForm.account_number}
              onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm font-mono"
              required
            />
            <input
              placeholder="Atas Nama"
              value={bankForm.account_name}
              onChange={(e) => setBankForm({ ...bankForm, account_name: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
              required
            />
            <input
              placeholder="Catatan / Instruksi Transfer (Opsional)"
              value={bankForm.note}
              onChange={(e) => setBankForm({ ...bankForm, note: e.target.value })}
              className="col-span-2 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
            />
            <button type="submit" className="col-span-2 py-1.5 bg-[#1C2434] text-white text-xs font-medium rounded-sm">
              + Tambah Rekening Tujuan
            </button>
          </form>

          <div className="space-y-1.5">
            {data?.allPaymentAccounts?.map((acc: any) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm"
              >
                <div>
                  <b>{acc.bank_name}</b> ({acc.account_type}) — <span className="font-mono">{acc.account_number}</span>{' '}
                  a.n {acc.account_name}
                  {!acc.is_active && <span className="ml-2 text-red-600 font-semibold">[NONAKTIF]</span>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => act('/owner/payment-accounts', { toggle_id: acc.id }, 'Status rekening diubah')}
                    className="text-[#3C50E0] hover:underline"
                  >
                    {acc.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => act('/owner/payment-accounts', { delete_id: acc.id }, 'Rekening dihapus')}
                    className="text-red-600 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Approvals Grid */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
            <h3 className="text-sm font-semibold text-[#1C2434] mb-3">
              Pendaftar Menunggu ACC Owner ({data.pendingAdmins?.length || 0})
            </h3>
            <div className="space-y-2">
              {data.pendingAdmins?.map((a: any) => (
                <div key={a.id} className="flex items-center justify-between text-xs p-2.5 border border-[#E2E8F0] rounded-sm">
                  <span className="font-medium">
                    {a.username} ({a.full_name || '-'}) —{' '}
                    <span className="uppercase text-[#3C50E0] font-semibold">{a.role}</span>
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-admin', { user_id: a.id, approve: true }, 'Akun disetujui (ACC)')}
                      className="px-2.5 py-1 bg-emerald-600 text-white rounded-sm"
                    >
                      ACC
                    </button>
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-admin', { user_id: a.id, approve: false }, 'Akun ditolak')}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-sm"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
              {(!data.pendingAdmins || data.pendingAdmins.length === 0) && (
                <p className="text-xs text-[#64748B]">Tidak ada antrean ACC akun baru.</p>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
            <h3 className="text-sm font-semibold text-[#1C2434] mb-3">
              Pengajuan Top-Up Deposit Admin ({data.pendingDeposits?.length || 0})
            </h3>
            <div className="space-y-2">
              {data.pendingDeposits?.map((d: any) => (
                <div key={d.id} className="flex items-center justify-between text-xs p-2.5 border border-[#E2E8F0] rounded-sm">
                  <div>
                    <div className="font-medium">
                      {d.admin_username} — <span className="tabular-nums">{formatRp(d.amount)}</span>
                    </div>
                    {d.proof_note && <div className="text-[#64748B]">{d.proof_note}</div>}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-deposit', { id: d.id, approve: true }, 'Deposit disetujui')}
                      className="px-2.5 py-1 bg-emerald-600 text-white rounded-sm"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-deposit', { id: d.id, approve: false }, 'Deposit ditolak')}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-sm"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
              {(!data.pendingDeposits || data.pendingDeposits.length === 0) && (
                <p className="text-xs text-[#64748B]">Tidak ada pengajuan deposit.</p>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
            <h3 className="text-sm font-semibold text-[#1C2434] mb-3">
              Pengajuan Tarik Gaji Worker ({data.pendingWithdraws?.length || 0})
            </h3>
            <div className="space-y-2">
              {data.pendingWithdraws?.map((w: any) => (
                <div key={w.id} className="flex items-center justify-between text-xs p-2.5 border border-[#E2E8F0] rounded-sm">
                  <div>
                    <div className="font-medium">
                      {w.username} — <span className="tabular-nums">{formatRp(w.amount)}</span>
                    </div>
                    <div className="text-[#64748B] font-mono">{w.bank_snapshot}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-withdraw', { id: w.id, approve: true }, 'Withdraw disetujui')}
                      className="px-2.5 py-1 bg-emerald-600 text-white rounded-sm"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-withdraw', { id: w.id, approve: false }, 'Withdraw ditolak & direfund')}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-sm"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
              {(!data.pendingWithdraws || data.pendingWithdraws.length === 0) && (
                <p className="text-xs text-[#64748B]">Tidak ada pengajuan tarik gaji.</p>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
            <h3 className="text-sm font-semibold text-[#1C2434] mb-3">
              Permintaan Reset Rekening ({data.pendingBankResets?.length || 0})
            </h3>
            <div className="space-y-2">
              {data.pendingBankResets?.map((b: any) => (
                <div key={b.id} className="flex items-center justify-between text-xs p-2.5 border border-[#E2E8F0] rounded-sm">
                  <div>
                    <div className="font-medium">{b.username}</div>
                    <div className="text-[#64748B]">{b.reason || 'Tanpa alasan'}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-bank-reset', { id: b.id, approve: true }, 'Rekening direset')}
                      className="px-2.5 py-1 bg-emerald-600 text-white rounded-sm"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => act('/owner/approve-bank-reset', { id: b.id, approve: false }, 'Ditolak')}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-sm"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
              {(!data.pendingBankResets || data.pendingBankResets.length === 0) && (
                <p className="text-xs text-[#64748B]">Tidak ada permintaan reset rekening.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin Badges & Ratings */}
      {data?.admins && (
        <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
          <h3 className="text-sm font-semibold text-[#1C2434] mb-3">Daftar Admin, Rating &amp; Lencana Khusus</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                  <th className="py-2 px-3">Admin</th>
                  <th className="py-2 px-3">Rating</th>
                  <th className="py-2 px-3 text-right">Saldo Deposit</th>
                  <th className="py-2 px-3 text-right">Sisa DB</th>
                  <th className="py-2 px-3">Lencana</th>
                  <th className="py-2 px-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.admins.map((a: any) => (
                  <tr key={a.id}>
                    <td className="py-2 px-3 font-medium">
                      {a.username} ({a.status})
                    </td>
                    <td className="py-2 px-3">{a.avg_rating ? `${a.avg_rating} / 5` : 'Belum ada'}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatRp(a.deposit_balance)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{a.total_ready_db}</td>
                    <td className="py-2 px-3">
                      <div className="flex gap-1.5">
                        <input
                          placeholder={a.admin_badge || 'Terpercaya / Waspada'}
                          value={badgeMap[a.id] ?? ''}
                          onChange={(e) => setBadgeMap({ ...badgeMap, [a.id]: e.target.value })}
                          className="w-36 px-2 py-1 border border-[#E2E8F0] rounded-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            act('/owner/set-badge', { user_id: a.id, badge: badgeMap[a.id] || null }, 'Lencana disimpan')
                          }
                          className="px-2 py-1 bg-[#1C2434] text-white rounded-sm"
                        >
                          Set
                        </button>
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() =>
                          act(
                            '/owner/suspend-user',
                            { user_id: a.id, suspend: a.status === 'active' },
                            a.status === 'active' ? 'Admin disuspend' : 'Admin diaktifkan'
                          )
                        }
                        className="px-2 py-1 border border-red-200 text-red-700 rounded-sm"
                      >
                        {a.status === 'active' ? 'Suspend' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* All Users Table */}
      {data?.allUsers && (
        <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#1C2434]">Kelola User (Tambah User, Ganti Username &amp; Reset)</h3>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await act('/owner/create-user', newUserForm, `User ${newUserForm.username} berhasil ditambahkan`);
              setNewUserForm({ username: '', full_name: '', password: '', role: 'user', room_name: '' });
            }}
            className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm"
          >
            <input
              placeholder="Username baru"
              value={newUserForm.username}
              onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] bg-white rounded-sm"
              required
            />
            <input
              placeholder="Nama Lengkap"
              value={newUserForm.full_name}
              onChange={(e) => setNewUserForm({ ...newUserForm, full_name: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] bg-white rounded-sm"
            />
            <input
              type="password"
              placeholder="Password (min 5)"
              value={newUserForm.password}
              onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] bg-white rounded-sm"
              required
            />
            <select
              value={newUserForm.role}
              onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] bg-white rounded-sm"
            >
              <option value="user">Role: User / Worker</option>
              <option value="admin">Role: Admin Ruangan</option>
            </select>
            <button type="submit" className="px-3 py-1.5 bg-[#3C50E0] text-white text-xs font-medium rounded-sm">
              + Tambah User
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                  <th className="py-2 px-3">Username</th>
                  <th className="py-2 px-3">Ganti Username</th>
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3">Ruangan Diikuti</th>
                  <th className="py-2 px-3">Rekening</th>
                  <th className="py-2 px-3 text-right">Saldo</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Reset Pass / Suspend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.allUsers.map((u: any) => (
                  <tr key={u.id}>
                    <td className="py-2 px-3 font-medium">
                      {u.username}
                      {u.full_name && <div className="text-[11px] text-[#64748B]">{u.full_name}</div>}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex gap-1">
                        <input
                          type="text"
                          placeholder="Username baru"
                          value={renameMap[u.id] || ''}
                          onChange={(e) => setRenameMap({ ...renameMap, [u.id]: e.target.value })}
                          className="w-28 px-2 py-1 border border-[#E2E8F0] rounded-sm"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextName = renameMap[u.id];
                            if (!nextName) return;
                            act(
                              '/owner/update-username',
                              { user_id: u.id, new_username: nextName },
                              `Username diubah ke ${nextName}`
                            );
                            setRenameMap({ ...renameMap, [u.id]: '' });
                          }}
                          className="px-2 py-1 bg-[#3C50E0] text-white rounded-sm"
                        >
                          Ubah
                        </button>
                      </div>
                    </td>
                    <td className="py-2 px-3 uppercase">{u.role}</td>
                    <td className="py-2 px-3">{u.followed_room || '-'}</td>
                    <td className="py-2 px-3 font-mono">
                      {u.bank_account_number ? `${u.bank_name} - ${u.bank_account_number}` : '-'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatRp(u.balance)}</td>
                    <td className="py-2 px-3 uppercase">{u.status}</td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          type="password"
                          placeholder="Password baru"
                          value={resetPassMap[u.id] || ''}
                          onChange={(e) => setResetPassMap({ ...resetPassMap, [u.id]: e.target.value })}
                          className="w-24 px-2 py-1 border border-[#E2E8F0] rounded-sm"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const pw = resetPassMap[u.id];
                            if (!pw) return;
                            act('/owner/reset-password', { user_id: u.id, new_password: pw }, `Password ${u.username} direset`);
                            setResetPassMap({ ...resetPassMap, [u.id]: '' });
                          }}
                          className="px-2 py-1 bg-[#1C2434] text-white rounded-sm"
                        >
                          Reset
                        </button>
                        {u.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() =>
                              act(
                                '/owner/suspend-user',
                                { user_id: u.id, suspend: u.status === 'active' },
                                'Status user diubah'
                              )
                            }
                            className="px-2 py-1 border border-red-200 text-red-700 rounded-sm"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Aktifkan'}
                          </button>
                        )}
                      </div>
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
