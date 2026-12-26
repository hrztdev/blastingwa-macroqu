import React from 'react';

export const AndroidAppsPanel: React.FC = () => {
  return (
    <div className="space-y-5">
      {/* MacroQu */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0] mb-4">
          <div className="flex items-center gap-3">
            <img
              src="/mq-icon.png"
              alt="MacroQu"
              className="w-11 h-11 rounded-lg border border-[#CBD5E1] object-cover"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#1C2434]">MacroQu</h2>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-sm bg-[#DCFCE7] text-[#15803D]">
                  v1.0.2 Terbaru
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Package: <code className="bg-slate-100 px-1">id.my.macroqu.app</code> • File:{' '}
                <code className="bg-slate-100 px-1">MacroQu.apk</code> • Support HP Non-Root &amp; Auto-Detect Root
              </p>
            </div>
          </div>
          <a
            href="/MacroQu.apk?v=3"
            download="MacroQu-v1.0.2.apk"
            className="px-4 py-2 bg-[#3C50E0] hover:bg-[#3244C8] text-white text-xs font-medium rounded-sm"
          >
            Download MacroQu.apk
          </a>
        </div>

        <div className="text-xs font-semibold text-[#334155] mb-2">Riwayat Perubahan (Changelog)</div>
        <div className="space-y-2.5">
          <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-[#1C2434]">v1.0.2 (MacroQu)</span>
              <span className="text-[11px] text-[#64748B]">26 Des 2026</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[#475569]">
              <li>
                <strong>Rebrand &amp; Keamanan:</strong> Ganti nama ke <em>MacroQu</em>, icon baru MQ, package ID
                netral <code className="bg-slate-200 px-1">id.my.macroqu.app</code>, dan label Accessibility{' '}
                <em>MacroQu Asisten</em>.
              </li>
              <li>
                <strong>Add Fitur Cek Akun WA:</strong> Stop looping otomatis jika muncul{' '}
                <em>"Akun sedang ditinjau"</em>, <em>"Akun ini tidak bisa menggunakan WhatsApp"</em>, atau{' '}
                <em>"Akun Anda dibatasi"</em>.
              </li>
              <li>
                <strong>Add Fitur Auto-Klik Pop-up:</strong> Klik <em>"Oke"</em> pada pesan sementara &amp; klik{' '}
                <em>"Lanjutkan obrolan"</em> pada konfirmasi percaya sebelum kirim.
              </li>
              <li>
                <strong>Update Pilihan Delay:</strong> Cepat (3 detik), Standar (3–7 detik acak), Stabil di (custom
                fiks), dan Custom Speed (random min s.d. max).
              </li>
            </ul>
          </div>

          <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-[#1C2434]">v1.0.1-beta (Bulk Blaster)</span>
              <span className="text-[11px] text-[#64748B]">25 Des 2026</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[#475569]">
              <li>
                <strong>Fix Bug Perpindahan Layar:</strong> Auto-minimize APK saat Start &amp; cukup Back 1x agar tetap
                di layar WhatsApp tanpa bolak-balik layar APK.
              </li>
            </ul>
          </div>

          <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-[#1C2434]">v1.0-beta (Bulk Blaster)</span>
              <span className="text-[11px] text-[#64748B]">25 Des 2026</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[#475569]">
              <li>
                <strong>Rilis Awal:</strong> Mesin Hybrid Non-Root/Root, pilihan WA Personal &amp; WA Bisnis, Floating
                Stop, Remote Config, dan auto-sync token dari Web Console.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* MacroQu WebView */}
      <div className="bg-white border border-[#E2E8F0] rounded-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0] mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#1C2434] text-white flex items-center justify-center font-bold text-sm">
              MQ
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#1C2434]">MacroQu WebView</h2>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-sm bg-[#DCFCE7] text-[#15803D]">
                  v1.0
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Package: <code className="bg-slate-100 px-1">id.my.blastingwa.app</code> • File:{' '}
                <code className="bg-slate-100 px-1">BulkConsole.apk</code> • Khusus Akses Web Ringan / Kirim Manual
              </p>
            </div>
          </div>
          <a
            href="/BulkConsole.apk"
            download="BulkConsole.apk"
            className="px-4 py-2 bg-[#1C2434] hover:bg-slate-800 text-white text-xs font-medium rounded-sm"
          >
            Download BulkConsole.apk
          </a>
        </div>

        <div className="text-xs font-semibold text-[#334155] mb-2">Riwayat Perubahan (Changelog)</div>
        <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-sm text-xs">
          <div className="flex items-center justify-between mb-1">
            <span className="font-semibold text-[#1C2434]">v1.0</span>
            <span className="text-[11px] text-[#64748B]">25 Des 2026</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[#475569]">
            <li>
              <strong>Rilis Awal:</strong> Tampilan WebView layar penuh{' '}
              <code className="bg-slate-200 px-1">blastingwa.my.id</code> tanpa bar browser, mendukung{' '}
              <em>Buka Link WA</em>, link Telegram, upload DB, dan download Excel/CSV.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};
