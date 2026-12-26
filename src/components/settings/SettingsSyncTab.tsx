import { useEffect, useRef, useState } from 'react';
import {
  Database,
  RefreshCw,
  Wifi,
  WifiOff,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Clock,
  X,
} from 'lucide-react';
import { getEnvSupabaseCredentials } from '../../lib/supabaseClient';
import { useWarkop } from '../../store/useWarkopStore';
import type { OfflineQueueItem } from '../../types';
import { downloadTextFile, formatDateTime, formatRp, getTodayKey } from '../../utils/format';
import { ModalPortal } from '../ModalPortal';

function formatWibTimeSeconds(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Belum pernah';
    const time = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(d)
      .replace(/\./g, ':');
    return `${time} WIB`;
  } catch {
    return 'Belum pernah';
  }
}

function formatCountdown(nextSyncAt: number | null, nowMs: number, autoSync: boolean): string {
  if (!autoSync) return 'Nonaktif';
  if (!nextSyncAt) return '02:00';
  const diffSec = Math.max(0, Math.ceil((nextSyncAt - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SettingsSyncTab() {
  const {
    isOnline,
    isSyncing,
    syncQueue,
    connectionConfig,
    lastHealth,
    lastSyncedAt,
    nextSyncAt,
    updateConnectionConfig,
    testDatabaseConnection,
    syncNow,
    retryQueueItem,
    exportEmergencyBackup,
    importEmergencyBackup,
    pushToast,
  } = useWarkop();

  const { envUrl, envKey } = getEnvSupabaseCredentials();

  const [supabaseUrl, setSupabaseUrl] = useState(
    connectionConfig.supabaseUrl || envUrl
  );
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(
    connectionConfig.supabaseAnonKey || envKey
  );
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailItem, setDetailItem] = useState<OfflineQueueItem | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Live 1-second countdown ticker for Auto-Sync (Setiap 2 Menit)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateConnectionConfig({
      ...connectionConfig,
      supabaseUrl: supabaseUrl.trim().replace(/\/$/, ''),
      supabaseAnonKey: supabaseAnonKey.trim(),
    });
  };

  const handleTest = async () => {
    // Save current inputs silently before testing so test uses latest credentials
    updateConnectionConfig(
      {
        ...connectionConfig,
        supabaseUrl: supabaseUrl.trim().replace(/\/$/, ''),
        supabaseAnonKey: supabaseAnonKey.trim(),
      },
      { silent: true }
    );
    setTesting(true);
    try {
      await testDatabaseConnection();
    } finally {
      setTesting(false);
    }
  };

  const handleExportJson = () => {
    const json = exportEmergencyBackup();
    downloadTextFile(
      `warkop-pd28-backup-${getTodayKey()}.json`,
      json,
      'application/json;charset=utf-8'
    );
    pushToast('Backup darurat JSON diunduh', 'success');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      importEmergencyBackup(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const countdownText = formatCountdown(nextSyncAt, nowMs, connectionConfig.autoSync);

  return (
    <div className="space-y-5 min-w-0 overflow-x-hidden">
      {/* Supabase PostgreSQL Direct Connection Form */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-hairline">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-crimson" />
            <h2 className="text-base font-bold text-espresso">
              Koneksi Database Supabase (PostgreSQL)
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              isOnline ? 'text-emerald-brand' : 'text-amber-brand'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? 'Jaringan Online' : 'Jaringan Offline'}</span>
          </span>
        </div>

        <form onSubmit={handleSaveConfig} className="space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="cfg-supabase-url" className="block text-xs font-semibold text-espresso">
                  Supabase Project URL
                </label>
                {envUrl && (
                  <span className="text-[10.5px] font-semibold text-emerald-brand">
                    Otomatis dari Env
                  </span>
                )}
              </div>
              <input
                id="cfg-supabase-url"
                type="url"
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                placeholder="https://xxxx.supabase.co"
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm tabular-nums text-espresso focus:border-crimson"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="cfg-supabase-key" className="block text-xs font-semibold text-espresso">
                  Supabase Anon Public Key
                </label>
                {envKey && (
                  <span className="text-[10.5px] font-semibold text-emerald-brand">
                    Otomatis dari Env
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="cfg-supabase-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={supabaseAnonKey}
                  onChange={(e) => setSupabaseAnonKey(e.target.value)}
                  placeholder="Fallback otomatis ke VITE_SUPABASE_ANON_KEY"
                  className="w-full min-h-[44px] rounded-xl border border-hairline pl-3.5 pr-11 text-sm tabular-nums text-espresso focus:border-crimson"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Sembunyikan key' : 'Tampilkan key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-espresso-muted hover:text-espresso hover:bg-cream cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-espresso-muted leading-relaxed">
            Koneksi langsung ke PostgreSQL Supabase tanpa server perantara. Jika variabel{' '}
            <span className="font-semibold text-espresso">VITE_SUPABASE_URL</span> &amp;{' '}
            <span className="font-semibold text-espresso">VITE_SUPABASE_ANON_KEY</span>{' '}
            terpasang di Vercel, kredensial produksi akan digunakan otomatis sebagai prioritas utama.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl border border-hairline bg-cream hover:bg-cream-dark text-espresso text-xs font-bold cursor-pointer"
            >
              Simpan Konfigurasi
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="btn-warmindo min-h-[42px] px-4 rounded-xl disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{testing ? 'Menguji...' : 'Test Koneksi Database'}</span>
            </button>
          </div>
        </form>

        {lastHealth && (
          <div
            className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs ${
              lastHealth.connected
                ? 'border-emerald-brand/30 bg-emerald-brand/5 text-emerald-brand'
                : 'border-amber-brand/30 bg-gold-soft text-espresso'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {lastHealth.connected ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-brand shrink-0" />
              )}
              <span className="font-semibold break-words">{lastHealth.message}</span>
            </div>
            {lastHealth.latencyMs > 0 && (
              <span className="font-bold tabular-nums shrink-0">
                {lastHealth.latencyMs} ms
              </span>
            )}
          </div>
        )}
      </section>

      {/* Sync Monitor & Zero-Delete Queue */}
      <section className="rounded-2xl border border-hairline bg-white overflow-hidden">
        <div className="p-5 border-b border-hairline space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-espresso">
                Monitor Sinkronisasi Offline ({syncQueue.length} Antrean)
              </h2>
              <p className="text-xs text-espresso-muted mt-0.5">
                Mutasi diproses berurutan (Strict FIFO) &amp; sinkron dua arah otomatis setiap 2 menit ke PostgreSQL Cloud.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-espresso cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={connectionConfig.autoSync}
                  onChange={(e) =>
                    updateConnectionConfig({ ...connectionConfig, autoSync: e.target.checked })
                  }
                  className="w-4 h-4 accent-crimson"
                />
                <span>Auto-Sync (Setiap 2 Menit)</span>
              </label>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void syncNow()}
                className="btn-warmindo min-h-[40px] px-4 rounded-xl disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
              </button>
            </div>
          </div>

          {/* Live Sync Timestamp & 2-Minute Countdown */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream/70 border border-hairline px-3.5 py-2 text-[11.5px] text-espresso-muted tabular-nums">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Clock className="w-3.5 h-3.5 text-crimson shrink-0" />
              <span>
                Sinkron terakhir:{' '}
                <strong className="text-espresso font-semibold">
                  {formatWibTimeSeconds(lastSyncedAt)}
                </strong>
              </span>
              <span aria-hidden="true">•</span>
              <span>
                Berikutnya dalam:{' '}
                <strong className="text-espresso font-semibold">{countdownText}</strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-espresso-muted">
              <Lock className="w-3 h-3 text-amber-brand shrink-0" />
              <span>Antrean Zero-Delete Aktif</span>
            </span>
          </div>
        </div>

        {syncQueue.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-espresso-muted">
            Semua perubahan sudah tersinkronisasi · Antrean offline kosong.
          </div>
        ) : (
          <>
            <div className="px-5 py-2.5 bg-gold-soft/60 border-b border-hairline flex items-center gap-2 text-[11px] text-espresso">
              <Lock className="w-3.5 h-3.5 text-amber-brand shrink-0" />
              <span>
                Item antrean tidak dapat dihapus manual agar tidak ada transaksi yang hilang. Item otomatis hilang setelah terkonfirmasi tersimpan di PostgreSQL Cloud.
              </span>
            </div>

            {/* Mobile Vertical Card List (Zero-Delete: Retry + Detail only) */}
            <div className="md:hidden divide-y divide-hairline">
              {syncQueue.map((q) => (
                <div key={q.queueId} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-espresso break-words">{q.label}</p>
                      <p className="text-[11px] tabular-nums text-espresso-muted mt-0.5 break-all">
                        {q.action}
                        {q.isDemo && <span className="ml-1.5 text-amber-brand font-bold">(DEMO)</span>}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        q.status === 'failed'
                          ? 'bg-crimson-soft text-crimson'
                          : 'bg-gold-soft text-amber-brand'
                      }`}
                    >
                      {q.status === 'failed' ? 'Gagal' : 'Pending'}
                    </span>
                  </div>

                  {q.errorMessage && (
                    <p className="text-[11px] text-crimson bg-crimson-soft/60 rounded-lg px-2.5 py-1.5 break-words">
                      {q.errorMessage}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-espresso-muted tabular-nums min-w-0">
                      <span>{q.amount > 0 ? formatRp(q.amount) : '-'}</span>
                      <span className="mx-1.5">·</span>
                      <span>{formatDateTime(q.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDetailItem(q)}
                        className="min-h-[38px] px-3 rounded-xl border border-hairline bg-cream text-espresso text-xs font-semibold hover:bg-cream-dark cursor-pointer"
                      >
                        Detail
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void retryQueueItem(q.queueId)}
                        className="min-h-[38px] px-3 rounded-xl border border-crimson/30 bg-white text-crimson text-xs font-bold hover:bg-crimson-soft disabled:opacity-50 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table — Full padding & horizontal scroll container so left column never clips */}
            <div className="hidden md:block w-full overflow-x-auto px-1">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="bg-cream border-b border-hairline text-espresso-muted">
                  <tr>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Jenis Aksi</th>
                    <th className="py-3 px-4 font-semibold">Label / Meja</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Nominal</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Waktu WIB</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {syncQueue.map((q) => (
                    <tr key={q.queueId} className="hover:bg-cream/40 align-top">
                      <td className="py-3 px-4 tabular-nums font-semibold text-espresso whitespace-nowrap">
                        {q.action}
                        {q.isDemo && <span className="ml-1.5 text-amber-brand font-bold">(DEMO)</span>}
                      </td>
                      <td className="py-3 px-4 text-espresso min-w-[200px]">
                        <p className="font-semibold break-words">{q.label}</p>
                        {q.errorMessage && (
                          <p className="text-[11px] text-crimson mt-0.5 break-words">{q.errorMessage}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                        {q.amount > 0 ? formatRp(q.amount) : '-'}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-espresso-muted whitespace-nowrap">
                        {formatDateTime(q.createdAt)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            q.status === 'failed' ? 'text-crimson' : 'text-amber-brand'
                          }`}
                        >
                          {q.status === 'failed' ? 'Gagal' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => void retryQueueItem(q.queueId)}
                            className="px-2.5 py-1.5 rounded-lg border border-crimson/30 bg-white text-crimson font-bold hover:bg-crimson-soft disabled:opacity-50 cursor-pointer"
                          >
                            Retry
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailItem(q)}
                            className="px-2.5 py-1.5 rounded-lg border border-hairline bg-cream text-espresso font-semibold hover:bg-cream-dark cursor-pointer"
                          >
                            Detail
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Emergency JSON Backup / Restore */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-3.5">
        <h3 className="text-base font-bold text-espresso">Backup Darurat Lokal (JSON)</h3>
        <p className="text-xs text-espresso-muted leading-relaxed">
          Simpan cadangan darurat seluruh data produksi, data demo, dan antrean offline ke file JSON, atau pulihkan kembali saat berpindah perangkat.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[42px] px-4 rounded-xl border border-hairline bg-cream hover:bg-cream-dark text-espresso text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Backup JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl border border-hairline bg-white hover:bg-cream text-espresso text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import Backup JSON</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </section>

      {/* Read-Only Queue Detail Modal */}
      {detailItem && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/60 p-0 md:p-4 animate-fade-in"
            onClick={() => setDetailItem(null)}
          >
            <div
              className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />
              <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-hairline">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-espresso truncate">Detail Item Antrean</h3>
                  <p className="text-[11px] text-espresso-muted tabular-nums mt-0.5 truncate">
                    {detailItem.action} · {detailItem.isDemo ? 'Mode Demo' : 'Mode Produksi'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  aria-label="Tutup detail"
                  className="p-2 rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-hairline bg-cream/50 p-3.5">
                  <div>
                    <p className="text-[11px] text-espresso-muted">Label</p>
                    <p className="font-bold text-espresso mt-0.5 break-words">{detailItem.label}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-espresso-muted">Nominal</p>
                    <p className="font-bold text-espresso tabular-nums mt-0.5">
                      {detailItem.amount > 0 ? formatRp(detailItem.amount) : '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-espresso-muted">Waktu Dibuat (WIB)</p>
                    <p className="font-semibold text-espresso tabular-nums mt-0.5">
                      {formatDateTime(detailItem.createdAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-espresso-muted">Percobaan Kirim</p>
                    <p className="font-semibold text-espresso tabular-nums mt-0.5">
                      {detailItem.attempts} kali ·{' '}
                      <span
                        className={
                          detailItem.status === 'failed' ? 'text-crimson font-bold' : 'text-amber-brand font-bold'
                        }
                      >
                        {detailItem.status === 'failed' ? 'Gagal' : 'Pending'}
                      </span>
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[11px] text-espresso-muted">ID Entitas</p>
                    <p className="font-medium text-espresso tabular-nums break-all mt-0.5">
                      {detailItem.entityId}
                    </p>
                  </div>
                </div>

                {detailItem.errorMessage && (
                  <div className="rounded-xl border border-crimson/25 bg-crimson-soft/60 p-3.5 space-y-1">
                    <p className="font-bold text-crimson">Pesan Error Terakhir</p>
                    <p className="text-crimson break-words leading-relaxed">
                      {detailItem.errorMessage}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="font-bold text-espresso">Payload Data (Read-Only)</p>
                  <pre className="font-sans tabular-nums text-[11px] leading-relaxed bg-cream rounded-xl border border-hairline p-3.5 overflow-x-auto max-h-56 text-espresso whitespace-pre-wrap break-words">
                    {JSON.stringify(detailItem.payload, null, 2)}
                  </pre>
                </div>
              </div>

              <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-hairline bg-cream text-espresso text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    const targetId = detailItem.queueId;
                    setDetailItem(null);
                    void retryQueueItem(targetId);
                  }}
                  className="btn-warmindo flex-1 min-h-[44px] rounded-xl disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Retry Kirim Sekarang</span>
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
