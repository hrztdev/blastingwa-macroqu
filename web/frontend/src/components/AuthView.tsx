import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';

interface Props {
  onSuccess: () => void;
}

export const AuthView: React.FC<Props> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [roomName, setRoomName] = useState('');
  const [roomNotes, setRoomNotes] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        setStoredToken(res.token);
        onSuccess();
      } else {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            username,
            full_name: fullName,
            password,
            role,
            room_name: role === 'admin' ? roomName : undefined,
            room_notes: role === 'admin' ? roomNotes : undefined,
          }),
        });
        if (res.token) {
          setStoredToken(res.token);
          onSuccess();
        } else {
          setInfo(res.message || 'Registrasi berhasil, menunggu persetujuan Owner.');
          setMode('login');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Terjadi kesalahan');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F1F5F9] px-4 py-8">
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-sm shadow-sm p-8">
        <div className="mb-5 border-b border-[#E2E8F0] pb-4">
          <h1 className="text-xl font-semibold text-[#1C2434]">Bulk Console</h1>
          <p className="text-xs text-[#64748B] mt-1">
            {mode === 'login' ? 'Masuk ke panel operasional' : 'Pendaftaran akun operator baru'}
          </p>
        </div>

        {/* 2-Tab Switcher: LOGIN | DAFTAR AKUN */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-sm mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setInfo('');
            }}
            className={`py-2 text-xs font-semibold rounded-sm transition-colors ${
              mode === 'login'
                ? 'bg-[#3C50E0] text-white'
                : 'bg-transparent text-[#64748B] hover:text-[#1C2434]'
            }`}
          >
            LOGIN
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setInfo('');
            }}
            className={`py-2 text-xs font-semibold rounded-sm transition-colors ${
              mode === 'register'
                ? 'bg-[#3C50E0] text-white'
                : 'bg-transparent text-[#64748B] hover:text-[#1C2434]'
            }`}
          >
            DAFTAR AKUN
          </button>
        </div>

        {error && (
          <div className="mb-4 px-3 py-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded-sm">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 px-3 py-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-sm">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#1C2434] mb-1.5">Daftar Sebagai</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'user' | 'admin')}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-sm bg-white focus:outline-none focus:border-[#3C50E0]"
                >
                  <option value="user">User / Operator HP (Butuh ACC Owner)</option>
                  <option value="admin">Admin Ruangan (Butuh ACC Owner)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C2434] mb-1.5">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
                  placeholder="Contoh: sumanto"
                />
              </div>

              {role === 'admin' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#1C2434] mb-1.5">
                      Nama Ruangan / Tim Admin
                    </label>
                    <input
                      type="text"
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
                      placeholder="Contoh: Ruangan Promo Kudus"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1C2434] mb-1.5">
                      Keterangan / Aturan Ruangan (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      value={roomNotes}
                      onChange={(e) => setRoomNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
                      placeholder="Contoh: Wajib upload foto/video hasil blast ke grup WA/Telegram..."
                    />
                  </div>
                </>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#1C2434] mb-1.5">
              {mode === 'login' ? 'Username' : 'Username (min 4 karakter, tanpa spasi)'}
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
              placeholder={mode === 'login' ? 'Masukkan username...' : 'Contoh: sumanto_123'}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C2434] mb-1.5">
              {mode === 'login' ? 'Password' : 'Password (min 5 karakter)'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-3 pr-10 py-2 text-sm border border-[#E2E8F0] rounded-sm focus:outline-none focus:border-[#3C50E0]"
                placeholder={mode === 'login' ? 'Masukkan password...' : 'Buat password...'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-[#64748B] hover:text-[#1C2434]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-sm font-medium rounded-sm transition-colors disabled:opacity-60"
          >
            {loading ? 'Memproses...' : mode === 'login' ? 'MASUK SISTEM' : 'DAFTAR SEKARANG'}
          </button>
        </form>

        <div className="mt-4 text-center">
          <a
            href="/MacroQu.apk?v=3"
            download="MacroQu-v1.0.2.apk"
            className="inline-block w-full py-2 px-4 border border-[#E2E8F0] hover:bg-[#F7F9FC] text-[#1C2434] text-xs font-medium rounded-sm transition-colors"
          >
            Download MacroQu.apk (v1.0.2)
          </a>
        </div>

        <div className="mt-4 pt-4 border-t border-[#E2E8F0] text-center text-xs text-[#64748B]">
          2026 ©hrztdev | akubapakmu@icloud.com
        </div>
      </div>
    </div>
  );
};
