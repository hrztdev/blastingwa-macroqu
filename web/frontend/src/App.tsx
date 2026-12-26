import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Layers,
  Smartphone,
  Send,
  Wallet,
  UserCog,
  ShieldCheck,
  Bot,
  LogOut,
  Menu,
  X,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { apiFetch, formatRp, getStoredToken, setStoredToken } from './lib/api';
import { AuthView } from './components/AuthView';
import { RoomsPanel } from './components/RoomsPanel';
import { OwnerPanel } from './components/OwnerPanel';
import { TelegramPanel } from './components/TelegramPanel';
import { TelegramResultsCard } from './components/TelegramResultsCard';
import { AndroidAppsPanel } from './components/AndroidAppsPanel';

type Tab = 'overview' | 'rooms' | 'devices' | 'manual' | 'finance' | 'account' | 'owner' | 'telegram' | 'android_apps';

const BANK_OPTIONS = ['BCA', 'BNI', 'BRI', 'Mandiri', 'CIMB Niaga', 'Permata', 'Danamon', 'BSI', 'SeaBank'];
const EWALLET_OPTIONS = ['DANA', 'OVO', 'GoPay', 'ShopeePay', 'LinkAja'];

function renderTextWithLinks(text: string) {
  const parts = String(text || '').split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#3C50E0] underline break-all hover:opacity-80"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getStoredToken()));
  const [tab, setTab] = useState<Tab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dash, setDash] = useState<any>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  // Forms
  const [ratingMap, setRatingMap] = useState<Record<number, number>>({});
  const [manualStatuses, setManualStatuses] = useState<Record<number, 'sent' | 'non_wa' | 'failed'>>({});
  const [expandedManualIds, setExpandedManualIds] = useState<Record<number, boolean>>({});
  const [wdAmount, setWdAmount] = useState('');
  const [roomPayForm, setRoomPayForm] = useState({ amount: '', note: '' });
  const [depForm, setDepForm] = useState({ amount: '', payment_account_id: '', proof_note: '' });
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    bank_method: 'bank',
    bank_name: '',
    bank_account_number: '',
    bank_account_name: '',
    new_password: '',
  });
  const [bankResetReason, setBankResetReason] = useState('');

  function notify(msg: string, isError = false) {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 4000);
  }

  async function loadDashboard(roomIdOverride?: number) {
    if (!getStoredToken()) return;
    setLoading(true);
    try {
      const rid = roomIdOverride ?? selectedRoomId;
      const res = await apiFetch(rid ? `/dashboard?room_id=${rid}` : '/dashboard');
      setDash(res);
      if (res.selectedRoom && !selectedRoomId) {
        setSelectedRoomId(res.selectedRoom.id);
      }
      if (res.user) {
        setProfileForm((prev) => ({
          ...prev,
          full_name: res.user.full_name || res.user.username || '',
          bank_method: res.user.bank_method || 'bank',
          bank_name: res.user.bank_name || '',
          bank_account_number: res.user.bank_account_number || '',
          bank_account_name: res.user.bank_account_name || '',
        }));
      }
    } catch (err: any) {
      if (err.message.includes('Token') || err.message.includes('401')) {
        setStoredToken(null);
        setAuthed(false);
      } else {
        notify(err.message, true);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authed) loadDashboard();
  }, [authed]);

  if (!authed) {
    return <AuthView onSuccess={() => setAuthed(true)} />;
  }

  const user = dash?.user;
  const isAdminOrOwner = user?.role === 'owner' || user?.role === 'admin';
  const isOwner = user?.role === 'owner';
  const followedRoom = dash?.openRooms?.find((r: any) => r.is_following) || null;
  const hasFollowedAny = Boolean(followedRoom);

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode; show: boolean; badge?: number }> = [
    { id: 'overview', label: 'Dashboard & Ruangan', icon: <LayoutDashboard className="w-4 h-4" />, show: true },
    { id: 'rooms', label: 'Kelola Ruangan & DB', icon: <Layers className="w-4 h-4" />, show: isAdminOrOwner },
    {
      id: 'devices',
      label: 'Perangkat HP',
      icon: <Smartphone className="w-4 h-4" />,
      show: true,
      badge: dash?.devices?.length || 0,
    },
    { id: 'manual', label: 'Kirim Manual', icon: <Send className="w-4 h-4" />, show: true },
    {
      id: 'finance',
      label: isAdminOrOwner ? 'Keuangan & Worker' : 'Tarik Gaji',
      icon: <Wallet className="w-4 h-4" />,
      show: true,
    },
    { id: 'account', label: 'Akun Saya', icon: <UserCog className="w-4 h-4" />, show: true },
    { id: 'owner', label: 'Kontrol Owner', icon: <ShieldCheck className="w-4 h-4" />, show: isOwner },
    { id: 'telegram', label: 'Bot Telegram', icon: <Bot className="w-4 h-4" />, show: isOwner },
    { id: 'android_apps', label: 'Aplikasi Android', icon: <Smartphone className="w-4 h-4" />, show: isOwner },
  ];

  async function followRoom(roomId: number, isFollowing: boolean) {
    try {
      await apiFetch(`/rooms/${roomId}/${isFollowing ? 'unfollow' : 'follow'}`, { method: 'POST' });
      notify(isFollowing ? 'Berhasil unfollow ruangan' : 'Berhasil follow ruangan');
      loadDashboard();
    } catch (err: any) {
      notify(err.message, true);
    }
  }

  async function sendRating(roomId: number) {
    const score = ratingMap[roomId] || 5;
    try {
      await apiFetch(`/rooms/${roomId}/rate-admin`, {
        method: 'POST',
        body: JSON.stringify({ score }),
      });
      notify(`Rating ${score} bintang dikirim`);
      loadDashboard();
    } catch (err: any) {
      notify(err.message, true);
    }
  }

  async function manualClaimBatch(roomId: number, count = 10) {
    try {
      const res = await apiFetch(`/rooms/${roomId}/manual-claim`, {
        method: 'POST',
        body: JSON.stringify({ count }),
      });
      notify(`Berhasil mengambil ${res.count} tugas manual`);
      loadDashboard();
    } catch (err: any) {
      notify(err.message, true);
    }
  }

  async function manualSubmitAll(roomId: number) {
    const items = (dash?.manualTasks || [])
      .filter((t: any) => manualStatuses[t.id])
      .map((t: any) => ({ queue_id: t.id, status: manualStatuses[t.id] }));

    if (items.length === 0) {
      notify('Pilih status (Sent / Non-WA / Failed) minimal 1 tugas terlebih dahulu', true);
      return;
    }

    try {
      const res = await apiFetch(`/rooms/${roomId}/manual-report`, {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setManualStatuses({});
      notify(`${res.count} laporan manual terkirim`);
      loadDashboard();
    } catch (err: any) {
      notify(err.message, true);
    }
  }

  async function manualReleaseAll(roomId: number) {
    try {
      await apiFetch(`/rooms/${roomId}/manual-release`, { method: 'POST', body: JSON.stringify({}) });
      setManualStatuses({});
      notify('Semua tugas manual dilepas kembali ke antrean');
      loadDashboard();
    } catch (err: any) {
      notify(err.message, true);
    }
  }

  const activeManualRoom = followedRoom || dash?.selectedRoom || dash?.openRooms?.[0] || null;
  const readyManualCount = (dash?.manualTasks || []).filter((t: any) => Boolean(manualStatuses[t.id])).length;

  return (
    <div className="h-[100dvh] overflow-hidden flex bg-[#F1F5F9]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 h-full bg-[#1C2434] text-[#DEE4EE] flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 shrink-0 px-6 flex items-center justify-between border-b border-slate-700/60">
          <button
            type="button"
            onClick={() => {
              setTab('overview');
              setSidebarOpen(false);
            }}
            className="text-left hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span className="text-base font-semibold text-white tracking-tight">Bulk Console</span>
            <span className="block text-[11px] text-slate-400">blastingwa.my.id</span>
          </button>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-5 space-y-1">
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Menu Utama</p>
          {navItems
            .filter((i) => i.show)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-sm transition-colors ${
                  tab === item.id ? 'bg-[#333A48] text-white' : 'text-[#DEE4EE] hover:bg-[#333A48]/60'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] bg-slate-700 text-white rounded-sm tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
        </nav>

        <div className="p-4 border-t border-slate-700/60">
          <button
            type="button"
            onClick={() => {
              setStoredToken(null);
              setAuthed(false);
              setDash(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-[#333A48] rounded-sm"
          >
            <LogOut className="w-4 h-4" />
            <span>LOGOUT</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-16 shrink-0 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 border border-[#E2E8F0] rounded-sm"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-sm font-semibold text-[#1C2434]">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => loadDashboard()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[#E2E8F0] hover:bg-slate-50 rounded-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {user && (
              <div className="text-right">
                <div className="text-xs font-semibold text-[#1C2434]">{user.full_name || user.username}</div>
                <div className="text-[11px] uppercase text-[#64748B]">{user.role}</div>
              </div>
            )}
          </div>
        </header>

        {toast && (
          <div className="fixed top-4 right-4 z-50 max-w-md shadow-lg">
            <div
              className={`px-4 py-3 text-xs font-medium rounded-sm border flex items-center justify-between gap-3 ${
                toast.isError
                  ? 'bg-red-50 border-red-300 text-red-800'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-800'
              }`}
            >
              <span>{toast.msg}</span>
              <button type="button" onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
          {tab === 'overview' && dash && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-sm p-4">
                  <div className="text-xs text-[#64748B]">
                    {isAdminOrOwner ? 'Saldo Deposit Saya' : 'Gaji Saat Ini (Ruangan Aktif)'}
                  </div>
                  <div className="text-xl font-semibold text-[#1C2434] mt-1 tabular-nums">
                    {isAdminOrOwner
                      ? formatRp(user.deposit_balance)
                      : followedRoom
                        ? `${formatRp(followedRoom.rate_per_msg)} / pesan`
                        : 'Belum Follow'}
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-sm p-4">
                  <div className="text-xs text-[#64748B]">Total Sisa DB Global</div>
                  <div className="text-xl font-semibold text-[#1C2434] mt-1 tabular-nums">
                    {dash.totalReadyGlobal} nomor
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-sm p-4">
                  <div className="text-xs text-[#64748B]">Saldo Gaji Saya</div>
                  <div className="text-xl font-semibold text-[#1C2434] mt-1 tabular-nums">
                    {formatRp(user.balance)}
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-sm p-4">
                  <div className="text-xs text-[#64748B]">Total Blast Sukses</div>
                  <div className="text-xl font-semibold text-[#1C2434] mt-1 tabular-nums">{user.total_sent}</div>
                </div>
              </div>

              {followedRoom?.rules_note && (
                <div className="bg-amber-50 border border-amber-200 rounded-sm p-4 text-xs text-amber-900">
                  <div className="font-semibold uppercase mb-1">
                    Keterangan / Aturan Ruangan Aktif ({followedRoom.name})
                  </div>
                  <div className="whitespace-pre-wrap">{renderTextWithLinks(followedRoom.rules_note)}</div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1C2434]">
                      Pilih Ruangan Aktif (Maksimal 1 Ruangan — Wajib Unfollow Sebelum Pindah)
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {dash.openRooms?.map((r: any) => {
                      const isFull =
                        !r.is_following && Number(r.max_followers || 0) > 0 && Number(r.follower_count || 0) >= Number(r.max_followers);
                      return (
                      <div
                        key={r.id}
                        className={`p-4 border rounded-sm space-y-3 ${
                          r.is_following ? 'border-[#3C50E0] bg-blue-50/30' : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sm text-[#1C2434]">
                              {r.name}
                              {r.creator_badge && (
                                <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-blue-50 text-blue-700 border border-blue-200 rounded-sm">
                                  {r.creator_badge}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              @{r.creator_name} • {r.creator_role} •{' '}
                              {r.avg_rating ? `Rating ${r.avg_rating}/5 (${r.rating_count})` : 'Belum ada rating'}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-[#64748B]">#{r.id}</span>
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-xs bg-[#F8FAFC] p-2 border border-[#E2E8F0] rounded-sm">
                          <div>
                            <div className="text-[10px] text-[#64748B]">Rate</div>
                            <div className="font-semibold tabular-nums">{formatRp(r.rate_per_msg)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#64748B]">Jeda</div>
                            <div className="font-semibold tabular-nums">{r.delay_seconds}d</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#64748B]">Sisa DB</div>
                            <div className="font-semibold tabular-nums">{r.ready_count}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#64748B]">Kuota</div>
                            <div className="font-semibold tabular-nums">
                              {r.follower_count}/{r.max_followers}
                            </div>
                          </div>
                        </div>

                        {r.rules_note && (
                          <div className="text-xs text-[#475569] bg-slate-50 p-2 border border-[#E2E8F0] rounded-sm whitespace-pre-wrap">
                            {renderTextWithLinks(r.rules_note)}
                          </div>
                        )}

                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={ratingMap[r.id] || r.my_rating || 5}
                            onChange={(e) => setRatingMap({ ...ratingMap, [r.id]: Number(e.target.value) })}
                            className="px-2 py-1 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                          >
                            <option value={5}>5 Bintang</option>
                            <option value={4}>4 Bintang</option>
                            <option value={3}>3 Bintang</option>
                            <option value={2}>2 Bintang</option>
                            <option value={1}>1 Bintang</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => sendRating(r.id)}
                            className="px-2.5 py-1 text-xs border border-[#E2E8F0] hover:bg-slate-50 rounded-sm"
                          >
                            Kirim Bintang
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={(!r.is_following && hasFollowedAny) || isFull}
                          onClick={() => followRoom(r.id, r.is_following)}
                          className={`w-full py-1.5 text-xs font-medium rounded-sm border transition-colors ${
                            r.is_following
                              ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                              : hasFollowedAny || isFull
                                ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'border-[#3C50E0] bg-[#3C50E0] text-white hover:bg-[#3244C8]'
                          }`}
                        >
                          {r.is_following ? 'UNFOLLOW RUANGAN' : isFull ? 'RUANGAN PENUH' : 'FOLLOW RUANGAN'}
                        </button>
                      </div>
                      );
                    })}
                    {(!dash.openRooms || dash.openRooms.length === 0) && (
                      <p className="text-xs text-[#64748B]">Belum ada ruangan terbuka saat ini.</p>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                  <h2 className="text-sm font-semibold text-[#1C2434] mb-3">Top 10 Worker Teraktif Global</h2>
                  <div className="space-y-2">
                    {dash.topWorkers?.map((w: any, idx: number) => (
                      <div
                        key={w.username}
                        className="flex items-center justify-between text-xs py-1.5 border-b border-[#E2E8F0] last:border-0"
                      >
                        <div>
                          <div className="font-medium">
                            <span className="text-[#64748B] mr-1.5 tabular-nums">#{idx + 1}</span>
                            {w.full_name || w.username}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            @{w.username} {w.active_room_name ? `• ${w.active_room_name}` : ''}
                          </div>
                        </div>
                        <span className="tabular-nums font-semibold">{w.total_sent} pesan</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'rooms' && isAdminOrOwner && dash && (
            <RoomsPanel
              rooms={dash.myRooms || []}
              allRoomsForOwner={dash.allRoomsForOwner || []}
              selectedRoom={dash.selectedRoom}
              activeRoomQueue={dash.activeRoomQueue || []}
              activeRoomSent={dash.activeRoomSent || []}
              activeRoomFailed={dash.activeRoomFailed || []}
              depositRate={dash.depositRate}
              userRole={user.role}
              onSelectRoom={(rid) => {
                setSelectedRoomId(rid);
                loadDashboard(rid);
              }}
              onRefresh={() => loadDashboard()}
              onNotify={notify}
            />
          )}

          {tab === 'devices' && dash && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-2">
                <h2 className="text-sm font-semibold text-[#1C2434]">
                  PERANGKAT HP SAYA ({dash.devices?.length || 0})
                </h2>
                <p className="text-xs text-[#475569]">
                  <strong>Sinkronisasi Otomatis dari HP:</strong> Tidak perlu input manual. Cukup isi variabel{' '}
                  <code className="bg-slate-100 px-1">api_token</code> dan{' '}
                  <code className="bg-slate-100 px-1">device_code</code> di MacroDroid / APK HP Anda—begitu HP
                  melakukan request ke server, ID HP langsung muncul di tabel bawah ini.
                </p>
                <div className="pt-1">
                  <a
                    href="/MacroQu.apk?v=3"
                    download="MacroQu-v1.0.2.apk"
                    className="inline-block px-3 py-1.5 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-xs font-medium rounded-sm"
                  >
                    Download MacroQu.apk (v1.0.2)
                  </a>
                </div>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                        <th className="py-2.5 px-3">Kode HP (Otomatis dari HP)</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Terkirim Hari Ini</th>
                        <th className="py-2.5 px-3 text-right">Terakhir Aktif (WIB)</th>
                        <th className="py-2.5 px-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {dash.devices?.map((d: any) => (
                        <tr key={d.id}>
                          <td className="py-2.5 px-3 font-mono font-semibold">{d.device_code}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-sm">
                              ONLINE
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{d.sent_today} pesan</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#64748B]">
                            {new Date(d.last_seen_at).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/devices/${d.id}`, { method: 'DELETE' });
                                notify(`Perangkat ${d.device_code} dihapus`);
                                loadDashboard();
                              }}
                              className="px-2.5 py-1 text-xs border border-red-200 text-red-700 hover:bg-red-50 rounded-sm"
                            >
                              Lepas / Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                      {(!dash.devices || dash.devices.length === 0) && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-[#64748B]">
                            Belum ada HP yang terhubung. Jalankan macro di HP dengan API Token Anda.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'manual' && dash && (
            <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#1C2434]">MODE KIRIM MANUAL (LINK WA)</h2>
                  <p className="text-xs text-[#64748B]">
                    {activeManualRoom
                      ? `Ruangan Aktif: ${activeManualRoom.name} • Rate: ${formatRp(activeManualRoom.rate_per_msg)}/pesan`
                      : 'Follow atau buka ruangan terlebih dahulu untuk mengambil tugas manual'}
                  </p>
                </div>
                {activeManualRoom && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => manualClaimBatch(activeManualRoom.id, 10)}
                      className="px-3 py-1.5 bg-[#3C50E0] text-white text-xs font-medium rounded-sm"
                    >
                      + Ambil 10 Tugas Manual
                    </button>
                    <button
                      type="button"
                      disabled={readyManualCount === 0}
                      onClick={() => manualSubmitAll(activeManualRoom.id)}
                      className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-sm disabled:opacity-50"
                    >
                      Kirim Semua Laporan ({readyManualCount})
                    </button>
                    <button
                      type="button"
                      disabled={(dash.manualTasks?.length || 0) === 0}
                      onClick={() => manualReleaseAll(activeManualRoom.id)}
                      className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-medium rounded-sm disabled:opacity-50"
                    >
                      Lepas Tugas
                    </button>
                  </div>
                )}
              </div>

              <div className="text-xs text-[#64748B]">
                Aktif: <b>{dash.manualTasks?.length || 0}</b> • Siap Lapor: <b>{readyManualCount}</b>
              </div>

              <div className="space-y-2">
                {dash.manualTasks?.map((t: any) => {
                  const isExpanded = Boolean(expandedManualIds[t.id]);
                  return (
                    <div key={t.id} className="p-2.5 sm:p-3 border border-[#E2E8F0] rounded-sm space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#1C2434]">
                          {t.phone} {t.target_name ? `(${t.target_name})` : ''}
                        </span>
                        <a
                          href={`https://wa.me/${t.phone}?text=${encodeURIComponent(t.rendered_message || '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 bg-[#3C50E0] text-white rounded-sm font-medium"
                        >
                          Buka Link WA
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedManualIds((prev) => ({ ...prev, [t.id]: !prev[t.id] }))
                        }
                        title={isExpanded ? 'Klik untuk ringkas' : 'Klik untuk lihat penuh'}
                        className="w-full text-left text-xs bg-[#F8FAFC] hover:bg-[#F1F5F9] sm:hover:bg-[#F8FAFC] p-2 border border-[#E2E8F0] rounded-sm cursor-pointer sm:cursor-auto transition-colors"
                      >
                        <div className={isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2 sm:line-clamp-none whitespace-pre-wrap'}>
                          {t.rendered_message}
                        </div>
                        <div className="sm:hidden text-[10px] text-[#3C50E0] mt-1 font-medium">
                          {isExpanded ? '▲ Ringkas pesan' : '▼ Ketuk untuk lihat pesan penuh'}
                        </div>
                      </button>
                      <div className="grid grid-cols-3 sm:flex gap-1.5 sm:gap-2 text-xs">
                        {(['sent', 'non_wa', 'failed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setManualStatuses({ ...manualStatuses, [t.id]: st })}
                            className={`px-2.5 py-1 rounded-sm border uppercase font-medium text-center ${
                              manualStatuses[t.id] === st
                                ? 'bg-[#1C2434] text-white border-[#1C2434]'
                                : 'bg-white border-[#E2E8F0]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {(!dash.manualTasks || dash.manualTasks.length === 0) && (
                  <p className="text-xs text-[#64748B]">
                    Belum ada tugas manual aktif di layar. Klik + Ambil 10 Tugas Manual untuk memulai.
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === 'finance' && dash && (
            <div className="space-y-6">
              {isAdminOrOwner ? (
                <>
                  <TelegramResultsCard isOwner={isOwner} onNotify={notify} />
                  <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                    <h2 className="text-sm font-semibold text-[#1C2434] mb-3">
                      Data Rekening Worker yang Follow Ruangan Anda ({dash.roomFollowers?.length || 0})
                    </h2>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F7F9FC] border-y border-[#E2E8F0] text-[#64748B] uppercase">
                            <th className="py-2 px-3">Worker / User</th>
                            <th className="py-2 px-3">Ruangan</th>
                            <th className="py-2 px-3">Rekening / E-Wallet</th>
                            <th className="py-2 px-3">Salin No. Rek</th>
                            <th className="py-2 px-3 text-right">Perangkat</th>
                            <th className="py-2 px-3 text-right">Total Terkirim</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {dash.roomFollowers?.map((f: any) => (
                            <tr key={`${f.id}-${f.room_name}`}>
                              <td className="py-2 px-3 font-medium">{f.username}</td>
                              <td className="py-2 px-3">{f.room_name}</td>
                              <td className="py-2 px-3">
                                {f.bank_account_number
                                  ? `${f.bank_name} - ${f.bank_account_number} (${f.bank_account_name})`
                                  : 'Belum diatur'}
                              </td>
                              <td className="py-2 px-3">
                                {f.bank_account_number && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(f.bank_account_number);
                                      notify('No. rekening disalin');
                                    }}
                                    className="px-2 py-0.5 border border-[#E2E8F0] rounded-sm"
                                  >
                                    Salin
                                  </button>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums">{f.device_count} HP</td>
                              <td className="py-2 px-3 text-right tabular-nums">{f.total_sent}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                      <h2 className="text-sm font-semibold text-[#1C2434] mb-3">
                        Permintaan Pembayaran dari User Follower
                      </h2>
                      <div className="space-y-2">
                        {dash.roomPaymentRequests?.map((rp: any) => (
                          <div key={rp.id} className="flex items-center justify-between text-xs p-2.5 border border-[#E2E8F0] rounded-sm">
                            <div>
                              <div className="font-medium">
                                {rp.username} ({rp.room_name}) — {formatRp(rp.amount)}
                              </div>
                              <div className="text-[#64748B] font-mono">{rp.bank_snapshot}</div>
                              <div className="text-[11px] uppercase font-semibold">{rp.status}</div>
                            </div>
                            {rp.status === 'pending' && (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch('/room-payment-approve', {
                                      method: 'POST',
                                      body: JSON.stringify({ id: rp.id, approve: true }),
                                    });
                                    notify('Permintaan bayar disetujui');
                                    loadDashboard();
                                  }}
                                  className="px-2 py-1 bg-emerald-600 text-white rounded-sm"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch('/room-payment-approve', {
                                      method: 'POST',
                                      body: JSON.stringify({ id: rp.id, approve: false }),
                                    });
                                    notify('Permintaan bayar ditolak');
                                    loadDashboard();
                                  }}
                                  className="px-2 py-1 bg-red-600 text-white rounded-sm"
                                >
                                  Tolak
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                        {(!dash.roomPaymentRequests || dash.roomPaymentRequests.length === 0) && (
                          <p className="text-xs text-[#64748B]">Belum ada permintaan pembayaran dari user follower.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-[#1C2434]">Ajukan Top-Up Deposit ke Owner</h2>
                      <div className="space-y-1.5">
                        {dash.paymentAccounts?.map((acc: any) => (
                          <div
                            key={acc.id}
                            className="flex items-center justify-between text-xs p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm"
                          >
                            <span>
                              <b>{acc.bank_name}</b> • <span className="font-mono">{acc.account_number}</span> a.n{' '}
                              {acc.account_name}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(acc.account_number);
                                notify('Nomor rekening tujuan disalin');
                              }}
                              className="px-2 py-0.5 border border-[#E2E8F0] bg-white rounded-sm"
                            >
                              Salin No.
                            </button>
                          </div>
                        ))}
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiFetch('/deposit-request', {
                              method: 'POST',
                              body: JSON.stringify({
                                amount: Number(depForm.amount),
                                payment_account_id: depForm.payment_account_id ? Number(depForm.payment_account_id) : null,
                                proof_note: depForm.proof_note,
                              }),
                            });
                            setDepForm({ amount: '', payment_account_id: '', proof_note: '' });
                            notify('Pengajuan deposit dikirim ke Owner');
                          } catch (err: any) {
                            notify(err.message, true);
                          }
                        }}
                        className="space-y-2"
                      >
                        <select
                          value={depForm.payment_account_id}
                          onChange={(e) => setDepForm({ ...depForm, payment_account_id: e.target.value })}
                          className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                        >
                          <option value="">-- Pilih Rekening Owner --</option>
                          {dash.paymentAccounts?.map((acc: any) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.bank_name} - {acc.account_number} ({acc.account_name})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          placeholder="Nominal Deposit (Rp)"
                          value={depForm.amount}
                          onChange={(e) => setDepForm({ ...depForm, amount: e.target.value })}
                          className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                          required
                        />
                        <input
                          placeholder="Catatan / Bukti Transfer"
                          value={depForm.proof_note}
                          onChange={(e) => setDepForm({ ...depForm, proof_note: e.target.value })}
                          className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                        />
                        <button type="submit" className="px-4 py-1.5 bg-[#3C50E0] text-white text-xs rounded-sm">
                          Ajukan Deposit
                        </button>
                      </form>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                      <div className="text-xs text-[#64748B]">Saldo Gaji Tersedia</div>
                      <div className="text-2xl font-semibold text-[#1C2434] mt-1 tabular-nums">
                        {formatRp(user.balance)}
                      </div>
                      <div className="text-xs text-[#64748B] mt-3">
                        Rekening:{' '}
                        {user.bank_account_number
                          ? `${user.bank_name} - ${user.bank_account_number}`
                          : 'Belum diatur (isi di menu Akun Saya)'}
                      </div>
                    </div>

                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-[#1C2434]">Tarik Gaji (Min. Rp 25.000)</h2>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiFetch('/withdraw', {
                              method: 'POST',
                              body: JSON.stringify({ amount: Number(wdAmount) }),
                            });
                            setWdAmount('');
                            notify('Pengajuan tarik gaji dikirim ke Owner');
                            loadDashboard();
                          } catch (err: any) {
                            notify(err.message, true);
                          }
                        }}
                        className="space-y-2"
                      >
                        <input
                          type="number"
                          placeholder="Minimal 25000"
                          value={wdAmount}
                          onChange={(e) => setWdAmount(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm border border-[#E2E8F0] rounded-sm tabular-nums"
                          required
                        />
                        <button type="submit" className="w-full py-1.5 bg-[#3C50E0] text-white text-xs font-medium rounded-sm">
                          AJUKAN TARIK GAJI
                        </button>
                      </form>
                    </div>

                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-[#1C2434]">
                        Minta Pembayaran ke Ruangan Aktif {followedRoom ? `(${followedRoom.name})` : ''}
                      </h2>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!followedRoom) {
                            notify('Follow ruangan terlebih dahulu', true);
                            return;
                          }
                          try {
                            await apiFetch('/room-payment-request', {
                              method: 'POST',
                              body: JSON.stringify({
                                room_id: followedRoom.id,
                                amount: Number(roomPayForm.amount),
                                note: roomPayForm.note,
                              }),
                            });
                            setRoomPayForm({ amount: '', note: '' });
                            notify('Permintaan bayar dikirim ke pemilik ruangan');
                            loadDashboard();
                          } catch (err: any) {
                            notify(err.message, true);
                          }
                        }}
                        className="space-y-2"
                      >
                        <input
                          type="number"
                          placeholder="Nominal (Rp)"
                          value={roomPayForm.amount}
                          onChange={(e) => setRoomPayForm({ ...roomPayForm, amount: e.target.value })}
                          className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm tabular-nums"
                          required
                        />
                        <input
                          placeholder="Catatan untuk Pemilik Ruangan (Opsional)"
                          value={roomPayForm.note}
                          onChange={(e) => setRoomPayForm({ ...roomPayForm, note: e.target.value })}
                          className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                        />
                        <button type="submit" className="w-full py-1.5 bg-[#1C2434] text-white text-xs font-medium rounded-sm">
                          KIRIM REKENING &amp; MINTA BAYAR
                        </button>
                      </form>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                      <h3 className="text-sm font-semibold text-[#1C2434] mb-3">
                        Riwayat Permintaan Pembayaran ke Ruangan
                      </h3>
                      <div className="space-y-2 text-xs">
                        {dash.myRoomPaymentRequests?.map((rp: any) => (
                          <div key={rp.id} className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                            <span>
                              {rp.room_name} — <span className="tabular-nums">{formatRp(rp.amount)}</span>
                            </span>
                            <span className="uppercase font-semibold">{rp.status}</span>
                          </div>
                        ))}
                        {(!dash.myRoomPaymentRequests || dash.myRoomPaymentRequests.length === 0) && (
                          <p className="text-[#64748B]">Belum ada permintaan pembayaran ke ruangan.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
                      <h3 className="text-sm font-semibold text-[#1C2434] mb-3">Riwayat Penarikan</h3>
                      <div className="space-y-2 text-xs">
                        {dash.myWithdrawals?.map((w: any) => (
                          <div key={w.id} className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                            <span>
                              {formatRp(w.amount)} ({w.bank_snapshot})
                            </span>
                            <span className="uppercase font-semibold">{w.status}</span>
                          </div>
                        ))}
                        {(!dash.myWithdrawals || dash.myWithdrawals.length === 0) && (
                          <p className="text-[#64748B]">Belum ada riwayat penarikan.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'account' && dash && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
                <h2 className="text-sm font-semibold text-[#1C2434]">
                  API Token APK (Salin ke Variabel api_token di HP — Berlaku Banyak HP)
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm">
                    {user.api_token}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(user.api_token);
                      notify('API Token disalin');
                    }}
                    className="flex items-center gap-1 px-3 py-2 text-xs border border-[#E2E8F0] rounded-sm"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/profile/regenerate-token', { method: 'POST' });
                      notify('API Token direset');
                      loadDashboard();
                    }}
                    className="px-3 py-2 text-xs bg-[#1C2434] text-white rounded-sm"
                  >
                    Reset
                  </button>
                </div>
                <div className="text-xs text-[#64748B] font-mono space-y-1 pt-2 border-t border-[#E2E8F0]">
                  <div>GET/POST https://blastingwa.my.id/api/worker/next?device_code=OCG-001</div>
                  <div>POST https://blastingwa.my.id/api/worker/report</div>
                </div>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-sm p-5 space-y-4">
                <h2 className="text-sm font-semibold text-[#1C2434]">Profil, Rekening Pencairan &amp; Password</h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch('/profile/update', {
                        method: 'POST',
                        body: JSON.stringify(profileForm),
                      });
                      setProfileForm((p) => ({ ...p, new_password: '' }));
                      notify('Perubahan akun disimpan');
                      loadDashboard();
                    } catch (err: any) {
                      notify(err.message, true);
                    }
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">Nama Lengkap</label>
                    <input
                      value={profileForm.full_name}
                      onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                    />
                  </div>

                  {!user.bank_locked ? (
                    <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-sm space-y-2.5">
                      <p className="text-[11px] text-amber-800">
                        Perhatian: Rekening hanya bisa dimasukkan 1 kali. Pastikan pilihan Bank/E-Wallet, nomor, dan
                        nama pemilik sudah benar sebelum menyimpan.
                      </p>
                      <select
                        value={profileForm.bank_method}
                        onChange={(e) => setProfileForm({ ...profileForm, bank_method: e.target.value, bank_name: '' })}
                        className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                      >
                        <option value="bank">Rekening Bank</option>
                        <option value="ewallet">Dompet Digital (E-Wallet)</option>
                      </select>
                      <select
                        value={profileForm.bank_name}
                        onChange={(e) => setProfileForm({ ...profileForm, bank_name: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                      >
                        <option value="">-- Pilih Bank / E-Wallet --</option>
                        {(profileForm.bank_method === 'ewallet' ? EWALLET_OPTIONS : BANK_OPTIONS).map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Nomor Rekening / Nomor HP"
                        value={profileForm.bank_account_number}
                        onChange={(e) => setProfileForm({ ...profileForm, bank_account_number: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs font-mono border border-[#E2E8F0] rounded-sm bg-white"
                      />
                      <input
                        placeholder="Atas Nama (Pemilik Rekening)"
                        value={profileForm.bank_account_name}
                        onChange={(e) => setProfileForm({ ...profileForm, bank_account_name: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm bg-white"
                      />
                    </div>
                  ) : (
                    <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs space-y-1">
                      <div>
                        Rekening Terkunci: <b>{user.bank_name}</b> —{' '}
                        <span className="font-mono">{user.bank_account_number}</span> ({user.bank_account_name})
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">
                      Password Baru (kosongkan jika tidak ingin mengganti)
                    </label>
                    <input
                      type="password"
                      placeholder="Minimal 5 karakter..."
                      value={profileForm.new_password}
                      onChange={(e) => setProfileForm({ ...profileForm, new_password: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                    />
                  </div>

                  <button type="submit" className="px-4 py-2 bg-[#3C50E0] text-white text-xs font-medium rounded-sm">
                    SIMPAN PERUBAHAN
                  </button>
                </form>

                {user.bank_locked && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/bank-reset-request', {
                        method: 'POST',
                        body: JSON.stringify({ reason: bankResetReason }),
                      });
                      setBankResetReason('');
                      notify('Permintaan reset rekening dikirim ke Owner');
                    }}
                    className="flex gap-2 pt-3 border-t border-[#E2E8F0]"
                  >
                    <input
                      placeholder="Alasan ubah rekening..."
                      value={bankResetReason}
                      onChange={(e) => setBankResetReason(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-sm"
                      required
                    />
                    <button type="submit" className="px-3 py-1.5 bg-[#1C2434] text-white text-xs rounded-sm">
                      Ajukan Reset Rekening
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'owner' && isOwner && dash && (
            <OwnerPanel
              depositRate={dash.depositRate}
              onRefreshDashboard={() => loadDashboard()}
              onNotify={notify}
            />
          )}

          {tab === 'telegram' && isOwner && (
            <TelegramPanel onNotify={notify} />
          )}

          {tab === 'android_apps' && isOwner && (
            <AndroidAppsPanel />
          )}
        </main>

        <footer className="shrink-0 px-4 lg:px-6 py-2.5 border-t border-[#E2E8F0] bg-white text-center text-xs text-[#64748B]">
          2026 ©hrztdev | akubapakmu@icloud.com
        </footer>
      </div>
    </div>
  );
}
