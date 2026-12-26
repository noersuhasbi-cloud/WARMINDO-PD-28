import { useRef, useState } from 'react';
import {
  Database,
  RefreshCw,
  Wifi,
  WifiOff,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Trash2,
  LogIn,
  LogOut,
} from 'lucide-react';
import { useWarkop } from '../../store/useWarkopStore';
import { downloadTextFile, formatDateTime, formatRp, getTodayKey } from '../../utils/format';

export function SettingsSyncTab() {
  const {
    isOnline,
    isSyncing,
    syncQueue,
    connectionConfig,
    lastHealth,
    currentUser,
    updateConnectionConfig,
    testCloudSqlConnection,
    syncNow,
    retryQueueItem,
    removeQueueItem,
    exportEmergencyBackup,
    importEmergencyBackup,
    handleGoogleSignIn,
    handleSignOut,
    pushToast,
  } = useWarkop();

  const [apiUrl, setApiUrl] = useState(connectionConfig.apiBaseUrl);
  const [apiKey, setApiKey] = useState(connectionConfig.apiKey);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateConnectionConfig({
      ...connectionConfig,
      apiBaseUrl: apiUrl.trim(),
      apiKey: apiKey.trim(),
    });
  };

  const handleTest = async () => {
    // Save current inputs before testing so user sees immediate effect
    updateConnectionConfig({
      ...connectionConfig,
      apiBaseUrl: apiUrl.trim(),
      apiKey: apiKey.trim(),
    });
    setTesting(true);
    try {
      await testCloudSqlConnection();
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

  return (
    <div className="space-y-5 min-w-0 overflow-x-hidden">
      {/* Cloud SQL Connection Form */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-hairline">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-crimson" />
            <h2 className="text-base font-bold text-espresso">Koneksi Backend Cloud SQL</h2>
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
              <label htmlFor="cfg-url" className="block text-xs font-semibold text-espresso mb-1">
                API Base URL (Opsional / Cloud Run)
              </label>
              <input
                id="cfg-url"
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="Kosongkan untuk server bawaan (atau https://...run.app)"
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm font-mono text-espresso focus:border-crimson"
              />
            </div>
            <div>
              <label htmlFor="cfg-key" className="block text-xs font-semibold text-espresso mb-1">
                API Key (<span className="font-mono">x-api-key</span>)
              </label>
              <input
                id="cfg-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Fallback otomatis ke VITE_POS_API_KEY"
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm font-mono text-espresso focus:border-crimson"
              />
            </div>
          </div>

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
              <span>{testing ? 'Menguji...' : 'Test Koneksi Cloud SQL'}</span>
            </button>

            {currentUser ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[42px] px-3.5 rounded-xl border border-hairline bg-white text-xs font-semibold text-espresso-muted hover:text-espresso inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="truncate max-w-[160px]">{currentUser.email || 'Keluar'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[42px] px-3.5 rounded-xl border border-hairline bg-white text-xs font-semibold text-espresso hover:bg-cream inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Masuk Google (Server Bawaan)</span>
              </button>
            )}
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
              <span className="font-semibold truncate">{lastHealth.message}</span>
            </div>
            <span className="font-mono font-bold tabular-nums shrink-0">
              {lastHealth.latencyMs} ms
            </span>
          </div>
        )}
      </section>

      {/* Sync Monitor & Queue */}
      <section className="rounded-2xl border border-hairline bg-white overflow-hidden">
        <div className="p-5 border-b border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-espresso">
              Monitor Sinkronisasi Offline ({syncQueue.length} Antrean)
            </h2>
            <p className="text-xs text-espresso-muted mt-0.5">
              Mutasi diproses satu per satu secara berurutan (Strict FIFO) agar relasi shift &amp; order di PostgreSQL selalu valid.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-espresso mr-1 cursor-pointer">
              <input
                type="checkbox"
                checked={connectionConfig.autoSync}
                onChange={(e) =>
                  updateConnectionConfig({ ...connectionConfig, autoSync: e.target.checked })
                }
                className="w-4 h-4 accent-crimson"
              />
              <span>Auto-Sync</span>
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

        {syncQueue.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-espresso-muted">
            Semua perubahan sudah tersinkronisasi · Antrean offline kosong.
          </div>
        ) : (
          <>
            {/* Mobile Vertical Card List */}
            <div className="md:hidden divide-y divide-hairline">
              {syncQueue.map((q) => (
                <div key={q.queueId} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-espresso break-words">{q.label}</p>
                      <p className="text-[11px] font-mono text-espresso-muted mt-0.5 break-all">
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
                    <div className="text-[11px] text-espresso-muted font-mono tabular-nums min-w-0">
                      <span>{q.amount > 0 ? formatRp(q.amount) : '-'}</span>
                      <span className="mx-1.5">·</span>
                      <span>{formatDateTime(q.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void retryQueueItem(q.queueId)}
                        className="min-h-[40px] px-3 rounded-xl border border-hairline bg-white text-espresso text-xs font-semibold hover:bg-cream cursor-pointer"
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQueueItem(q.queueId)}
                        aria-label="Hapus dari antrean"
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream border-b border-hairline text-espresso-muted">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Jenis Aksi</th>
                    <th className="py-2.5 px-4 font-semibold">Label / Meja</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Nominal</th>
                    <th className="py-2.5 px-4 font-semibold">Waktu WIB</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {syncQueue.map((q) => (
                    <tr key={q.queueId} className="hover:bg-cream/40">
                      <td className="py-3 px-4 font-mono font-semibold text-espresso whitespace-nowrap">
                        {q.action}
                        {q.isDemo && <span className="ml-1.5 text-amber-brand">(DEMO)</span>}
                      </td>
                      <td className="py-3 px-4 text-espresso">
                        <p className="font-semibold">{q.label}</p>
                        {q.errorMessage && (
                          <p className="text-[11px] text-crimson mt-0.5">{q.errorMessage}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {q.amount > 0 ? formatRp(q.amount) : '-'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-espresso-muted whitespace-nowrap">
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => void retryQueueItem(q.queueId)}
                            className="px-2.5 py-1 rounded-lg border border-hairline bg-white text-espresso font-semibold hover:bg-cream cursor-pointer"
                          >
                            Retry
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQueueItem(q.queueId)}
                            aria-label="Hapus dari antrean"
                            className="p-1.5 rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}
