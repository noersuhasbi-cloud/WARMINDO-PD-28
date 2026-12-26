import { useMemo, useState } from 'react';
import { ModalPortal } from './ModalPortal';
import {
  FileBarChart2,
  X,
  Loader2,
  Calendar,
  CloudOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { CashEntry, MenuItem, ShiftRecord, StoreSettings, Transaction } from '../types';
import {
  computeExecutiveAnalysis,
  getExecutivePdfFilename,
  resolveExecutivePeriodBounds,
  type ExecutivePeriodType,
} from '../utils/executiveAnalytics';
import { formatRp, getTodayKey } from '../utils/format';
import { generateExecutivePdf } from '../services/executivePdfExport';

interface ExecutivePdfModalProps {
  transactions: Transaction[];
  cashEntries: CashEntry[];
  shifts: ShiftRecord[];
  menus: MenuItem[];
  settings: StoreSettings;
  isDemoMode: boolean;
  pendingSyncCount: number;
  activeStartKey: string;
  activeEndKey: string;
  onClose: () => void;
  onSuccessToast: (message: string) => void;
  onErrorToast: (message: string) => void;
}

const PERIOD_OPTIONS: { key: ExecutivePeriodType; label: string }[] = [
  { key: 'daily', label: 'Harian' },
  { key: 'weekly', label: 'Mingguan' },
  { key: 'monthly', label: 'Bulanan' },
  { key: 'yearly', label: 'Tahunan' },
  { key: 'active_filter', label: 'Sesuai Filter Aktif' },
];

export function ExecutivePdfModal({
  transactions,
  cashEntries,
  shifts,
  menus,
  settings,
  isDemoMode,
  pendingSyncCount,
  activeStartKey,
  activeEndKey,
  onClose,
  onSuccessToast,
  onErrorToast,
}: ExecutivePdfModalProps) {
  const today = getTodayKey();
  const currentYear = Number(today.slice(0, 4));

  const [periodType, setPeriodType] = useState<ExecutivePeriodType>('monthly');
  const [dailyDate, setDailyDate] = useState(today);
  const [weeklyEndDate, setWeeklyEndDate] = useState(today);
  const [monthlyValue, setMonthlyValue] = useState(today.slice(0, 7));
  const [yearlyValue, setYearlyValue] = useState(String(currentYear));
  const [generating, setGenerating] = useState(false);
  const [progressText, setProgressText] = useState('');

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, currentYear - 2]);
    for (const tx of transactions) {
      const y = Number(tx.createdAt.slice(0, 4));
      if (Number.isFinite(y) && y >= 2020 && y <= currentYear + 1) {
        years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [transactions, currentYear]);

  const bounds = useMemo(
    () =>
      resolveExecutivePeriodBounds({
        type: periodType,
        dailyDate,
        weeklyEndDate,
        monthlyValue,
        yearlyValue,
        activeStartKey,
        activeEndKey,
      }),
    [periodType, dailyDate, weeklyEndDate, monthlyValue, yearlyValue, activeStartKey, activeEndKey]
  );

  const previewAnalysis = useMemo(
    () =>
      computeExecutiveAnalysis({
        bounds,
        transactions,
        cashEntries,
        shifts,
        menus,
        isDemoMode,
        pendingSyncCount,
      }),
    [bounds, transactions, cashEntries, shifts, menus, isDemoMode, pendingSyncCount]
  );

  const filenamePreview = useMemo(() => getExecutivePdfFilename(bounds), [bounds]);

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setProgressText('Menyiapkan data laporan...');
    try {
      const savedName = await generateExecutivePdf(previewAnalysis, settings, (step) =>
        setProgressText(step)
      );
      onSuccessToast(`PDF Eksekutif diunduh: ${savedName}`);
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal membuat file PDF eksekutif.';
      onErrorToast(message);
    } finally {
      setGenerating(false);
      setProgressText('');
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-espresso/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => {
          if (!generating) onClose();
        }}
      >
        <div
          className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-hairline overflow-hidden max-h-[90dvh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="shrink-0 bg-crimson-deep px-5 py-4 flex items-start justify-between gap-3 border-b-2 border-amber-brand">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-brand/20 border border-amber-brand/40 flex items-center justify-center shrink-0">
                <FileBarChart2 className="w-5 h-5 text-gold-bright" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white leading-tight">
                  Export PDF Eksekutif
                </h2>
                <p className="text-[11px] text-rose-100/90 mt-0.5">
                  Laporan 3 halaman A4 siap rapat (Laba Rugi, Grafik, Audit & Saran)
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={generating}
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 p-5 space-y-4 overflow-y-auto overscroll-contain">
          {/* Period Type Pills */}
          <div>
            <label className="block text-xs font-bold text-espresso mb-2">
              Pilih Jenis Periode Laporan
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PERIOD_OPTIONS.map((opt) => {
                const active = periodType === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={generating}
                    onClick={() => setPeriodType(opt.key)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-crimson text-white border-crimson shadow-sm'
                        : 'bg-cream hover:bg-cream-dark text-espresso border-hairline'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Date Input */}
          <div className="rounded-xl bg-cream border border-hairline p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-espresso">
              <Calendar className="w-3.5 h-3.5 text-crimson" />
              <span>
                {periodType === 'daily' && 'Pilih Tanggal Laporan (WIB)'}
                {periodType === 'weekly' && 'Tanggal Akhir Rentang 7 Hari (WIB)'}
                {periodType === 'monthly' && 'Pilih Bulan & Tahun'}
                {periodType === 'yearly' && 'Pilih Tahun Laporan'}
                {periodType === 'active_filter' && 'Mengikuti Filter Halaman Keuangan'}
              </span>
            </div>

            {periodType === 'daily' && (
              <input
                type="date"
                value={dailyDate}
                disabled={generating}
                onChange={(e) => setDailyDate(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-hairline bg-white text-sm text-espresso focus:outline-none focus:ring-2 focus:ring-crimson/30"
              />
            )}

            {periodType === 'weekly' && (
              <div className="space-y-1.5">
                <input
                  type="date"
                  value={weeklyEndDate}
                  disabled={generating}
                  onChange={(e) => setWeeklyEndDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-hairline bg-white text-sm text-espresso focus:outline-none focus:ring-2 focus:ring-crimson/30"
                />
                <p className="text-[11px] text-espresso-muted">
                  Rentang dihitung 7 hari: <span className="font-semibold text-espresso">{bounds.label}</span>
                </p>
              </div>
            )}

            {periodType === 'monthly' && (
              <input
                type="month"
                value={monthlyValue}
                disabled={generating}
                onChange={(e) => setMonthlyValue(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-hairline bg-white text-sm text-espresso focus:outline-none focus:ring-2 focus:ring-crimson/30"
              />
            )}

            {periodType === 'yearly' && (
              <select
                value={yearlyValue}
                disabled={generating}
                onChange={(e) => setYearlyValue(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-hairline bg-white text-sm text-espresso focus:outline-none focus:ring-2 focus:ring-crimson/30"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    Tahun {y}
                  </option>
                ))}
              </select>
            )}

            {periodType === 'active_filter' && (
              <p className="text-xs font-semibold text-espresso">
                {bounds.label} (WIB)
              </p>
            )}
          </div>

          {/* 1-Line Live Preview */}
          <div className="rounded-xl border border-hairline bg-cream-dark/50 px-3.5 py-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-espresso">
                {previewAnalysis.txCount > 0 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-brand shrink-0" />
                )}
                <span>
                  {previewAnalysis.txCount} transaksi · Omzet{' '}
                  <span className="font-medium">{formatRp(previewAnalysis.omzetBersih)}</span>
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                  isDemoMode
                    ? 'bg-amber-brand/20 text-amber-900'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {isDemoMode ? 'Mode Demo' : 'Mode Produksi'}
              </span>
            </div>

            {pendingSyncCount > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
                <CloudOff className="w-3.5 h-3.5 text-amber-brand shrink-0" />
                <span>Termasuk +{pendingSyncCount} data offline pending</span>
              </div>
            )}

            <p className="text-[10.5px] text-espresso-muted truncate" title={filenamePreview}>
              File: <span className="font-medium">{filenamePreview}</span>
            </p>
          </div>
        </div>

          {/* Footer Actions */}
          <div className="shrink-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-hairline bg-white flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl border border-hairline bg-white hover:bg-cream-dark text-espresso text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="min-h-[42px] px-4 rounded-xl bg-amber-brand hover:bg-amber-600 text-espresso text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-75"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{progressText || 'Menyusun PDF...'}</span>
                </>
              ) : (
                <>
                  <FileBarChart2 className="w-4 h-4" />
                  <span>Generate & Unduh PDF Eksekutif</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
