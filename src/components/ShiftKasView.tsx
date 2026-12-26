import { useEffect, useMemo, useState } from 'react';
import { ModalPortal } from './ModalPortal';
import {
  Clock,
  Wallet,
  BookOpen,
  ArrowDownCircle,
  ArrowUpCircle,
  Trash2,
  X,
} from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../data/seed';
import { useWarkop } from '../store/useWarkopStore';
import { BauhausPatternSvg } from './BauhausPattern';
import type { ExpenseCategory, ShiftType, Transaction } from '../types';
import { formatDateTime, formatRp } from '../utils/format';

export function ShiftKasView() {
  const {
    state,
    activeShift,
    activeShiftSummary,
    isSubmitting,
    openShift,
    closeShift,
    addCashEntry,
    deleteCashEntry,
    payKasbon,
    getShiftSummary,
  } = useWarkop();

  const [subTab, setSubTab] = useState<'shift' | 'cash' | 'kasbon'>('shift');

  // Open shift form
  const [cashierName, setCashierName] = useState('');
  const [shiftType, setShiftType] = useState<ShiftType>(state.settings.defaultShiftType ?? 'Pagi');
  const [openingCash, setOpeningCash] = useState(String(state.settings.defaultOpeningCash ?? 200000));
  const [openingCashDirty, setOpeningCashDirty] = useState(false);

  useEffect(() => {
    if (!activeShift && !openingCashDirty) {
      setOpeningCash(String(state.settings.defaultOpeningCash ?? 200000));
      setShiftType(state.settings.defaultShiftType ?? 'Pagi');
    }
  }, [activeShift, openingCashDirty, state.settings.defaultOpeningCash, state.settings.defaultShiftType]);

  // Close shift modal
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  // Expense / cash-in form
  const [entryType, setEntryType] = useState<'expense' | 'cash_in'>('expense');
  const [entryCategory, setEntryCategory] = useState<ExpenseCategory | 'Tambahan Modal' | 'Lainnya'>('Bahan Baku');
  const [entryDesc, setEntryDesc] = useState('');
  const [entryAmount, setEntryAmount] = useState('');
  const [entrySource, setEntrySource] = useState<'tunai' | 'transfer'>('tunai');

  // Kasbon repayment modal
  const [payingKasbonTx, setPayingKasbonTx] = useState<Transaction | null>(null);
  const [kasbonPayAmount, setKasbonPayAmount] = useState('');
  const [kasbonPayMethod, setKasbonPayMethod] = useState<'tunai' | 'qris'>('tunai');
  const [kasbonPayNote, setKasbonPayNote] = useState('');

  const kasbonList = useMemo(
    () => state.transactions.filter((t) => t.paymentMethod === 'kasbon'),
    [state.transactions]
  );

  const unpaidKasbonTotal = useMemo(
    () =>
      kasbonList.reduce((sum, t) => sum + Math.max(0, t.total - t.paidAmount), 0),
    [kasbonList]
  );

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const ok = await openShift(
      cashierName,
      Number(openingCash.replace(/\D/g, '')) || 0,
      shiftType
    );
    if (ok) {
      setCashierName('');
      setOpeningCashDirty(false);
    }
  };

  const handleCloseShift = async () => {
    if (isSubmitting) return;
    const val = Number(actualCash.replace(/\D/g, '')) || 0;
    const closed = await closeShift(val, closeNotes);
    if (closed) {
      setShowCloseModal(false);
      setActualCash('');
      setCloseNotes('');
    }
  };

  const handleAddCashEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amount = Number(entryAmount.replace(/\D/g, '')) || 0;
    if (amount <= 0) return;
    const ok = await addCashEntry({
      type: entryType,
      category: entryType === 'cash_in' ? 'Tambahan Modal' : entryCategory,
      description: entryDesc,
      amount,
      paymentSource: entrySource,
    });
    if (ok) {
      setEntryDesc('');
      setEntryAmount('');
    }
  };

  const handleConfirmKasbonPay = async () => {
    if (!payingKasbonTx || isSubmitting) return;
    const amt = Number(kasbonPayAmount.replace(/\D/g, '')) || 0;
    if (amt <= 0) return;
    const ok = await payKasbon({
      transactionId: payingKasbonTx.id,
      amount: amt,
      method: kasbonPayMethod,
      note: kasbonPayNote,
    });
    if (ok) {
      setPayingKasbonTx(null);
      setKasbonPayAmount('');
      setKasbonPayNote('');
    }
  };

  const closedShifts = useMemo(
    () => state.shifts.filter((s) => s.closedAt !== null),
    [state.shifts]
  );

  const unpaidCount = kasbonList.filter((t) => t.kasbonStatus !== 'paid').length;

  return (
    <div className="min-h-screen px-4 md:px-6 lg:px-8 pt-4 md:pt-6 pb-24 md:pb-8 max-w-6xl mx-auto space-y-5 overflow-x-hidden">
      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-warmindo-banner/85 p-4 md:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <BauhausPatternSvg opacityClass="opacity-[0.18]" className="absolute inset-0 w-full h-full" />
        <div className="relative z-10 min-w-0">
          <h1 className="text-xl md:text-2xl font-extrabold text-espresso tracking-tight">
            Kas, Shift &amp; Kasbon
          </h1>
          <p className="text-xs md:text-sm text-espresso/80 font-medium mt-0.5">
            {activeShift
              ? `Shift berjalan: ${activeShift.cashierName} · Piutang aktif ${formatRp(unpaidKasbonTotal)}`
              : `Tidak ada shift aktif · Piutang aktif ${formatRp(unpaidKasbonTotal)}`}
          </p>
        </div>

        <div className="relative z-10 inline-flex p-1 bg-white/85 backdrop-blur-xs border border-hairline rounded-xl self-start overflow-x-auto no-scrollbar max-w-full shadow-xs">
          {(
            [
              { k: 'shift', label: 'Shift Kasir', icon: Clock },
              { k: 'cash', label: 'Kas & Biaya', icon: Wallet },
              { k: 'kasbon', label: `Kasbon (${unpaidCount})`, icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.k}
                type="button"
                onClick={() => setSubTab(t.k)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                  subTab === t.k
                    ? 'bg-white text-crimson shadow-sm'
                    : 'text-espresso-muted hover:text-espresso'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SHIFT TAB */}
      {subTab === 'shift' && (
        <div className="space-y-5">
          {!activeShift ? (
            <form
              onSubmit={(e) => void handleOpenShift(e)}
              className="rounded-2xl border border-hairline bg-white p-5 md:p-6 max-w-xl space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-espresso">Buka Shift Baru</h2>
                <p className="text-xs text-espresso-muted mt-0.5">
                  Catat nama kasir dan modal awal uang tunai di laci sebelum berjualan.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="shift-cashier" className="block text-xs font-semibold text-espresso mb-1">
                    Nama Kasir / Penjaga
                  </label>
                  <input
                    id="shift-cashier"
                    type="text"
                    required
                    value={cashierName}
                    onChange={(e) => setCashierName(e.target.value)}
                    placeholder="Contoh: Dika"
                    className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/50 px-3.5 text-sm text-espresso focus:border-crimson focus:bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="shift-opening" className="block text-xs font-semibold text-espresso mb-1">
                    Modal Awal Laci (Rp)
                  </label>
                  <input
                    id="shift-opening"
                    type="text"
                    inputMode="numeric"
                    value={openingCash}
                    onChange={(e) => {
                      setOpeningCashDirty(true);
                      setOpeningCash(e.target.value.replace(/\D/g, ''));
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/50 px-3.5 font-mono text-sm font-bold tabular-nums text-espresso focus:border-crimson focus:bg-white"
                  />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-espresso mb-1.5">Jenis Shift</p>
                <div className="grid grid-cols-2 gap-2 max-w-xs">
                  {(['Pagi', 'Malam'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setShiftType(t)}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        shiftType === t
                          ? 'bg-crimson border-crimson text-white'
                          : 'bg-cream/50 border-hairline text-espresso-muted hover:text-espresso'
                      }`}
                    >
                      Shift {t}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[46px] px-6 rounded-xl btn-warmindo text-white text-sm font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer shadow-sm"
              >
                {isSubmitting ? 'Menyimpan...' : 'Mulai Shift Sekarang'}
              </button>
            </form>
          ) : (
            activeShiftSummary && (
              <div className="rounded-2xl border border-hairline bg-white p-5 md:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-hairline">
                  <div>
                    <h2 className="text-lg font-bold text-espresso">
                      Shift Aktif · {activeShift.cashierName}
                      {activeShift.shiftType ? ` (${activeShift.shiftType})` : ''}
                    </h2>
                    <p className="text-xs text-espresso-muted mt-0.5 font-mono tabular-nums">
                      Dibuka {formatDateTime(activeShift.openedAt)} · {activeShiftSummary.transactionCount} transaksi
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActualCash(String(activeShiftSummary.expectedClosingCash));
                      setShowCloseModal(true);
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-crimson hover:bg-crimson-deep text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    Tutup Shift &amp; Hitung Laci
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-cream p-3.5 border border-hairline">
                    <p className="text-xs text-espresso-muted">Modal Awal Laci</p>
                    <p className="font-mono text-base md:text-lg font-bold tabular-nums text-espresso mt-1">
                      {formatRp(activeShiftSummary.openingCash)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-cream p-3.5 border border-hairline">
                    <p className="text-xs text-espresso-muted">Penjualan Tunai</p>
                    <p className="font-mono text-base md:text-lg font-bold tabular-nums text-emerald-brand mt-1">
                      {formatRp(activeShiftSummary.cashSales)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-cream p-3.5 border border-hairline">
                    <p className="text-xs text-espresso-muted">Penjualan QRIS</p>
                    <p className="font-mono text-base md:text-lg font-bold tabular-nums text-blue-brand mt-1">
                      {formatRp(activeShiftSummary.qrisSales)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-cream p-3.5 border border-hairline">
                    <p className="text-xs text-espresso-muted">Penjualan Kasbon</p>
                    <p className="font-mono text-base md:text-lg font-bold tabular-nums text-amber-brand mt-1">
                      {formatRp(activeShiftSummary.kasbonSales)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-2 text-sm border-t border-hairline pt-3">
                    <div className="flex justify-between">
                      <span className="text-espresso-muted">Pelunasan Kasbon (Tunai)</span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-brand">
                        +{formatRp(activeShiftSummary.kasbonPaidCash)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-espresso-muted">Kas Masuk Lain (Tunai)</span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-brand">
                        +{formatRp(activeShiftSummary.cashIn)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-espresso-muted">Pengeluaran dari Laci (Tunai)</span>
                      <span className="font-mono font-semibold tabular-nums text-crimson">
                        -{formatRp(activeShiftSummary.cashExpense)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-espresso-muted pt-1">
                      <span>Pelunasan Kasbon QRIS (non-laci)</span>
                      <span className="font-mono tabular-nums">
                        {formatRp(activeShiftSummary.kasbonPaidQris)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-crimson-soft border border-crimson/20 p-4 flex flex-col justify-center">
                    <p className="text-xs font-semibold text-crimson-deep">
                      Ekspektasi Uang Tunai di Laci
                    </p>
                    <p className="font-mono text-2xl font-extrabold tabular-nums text-crimson mt-1">
                      {formatRp(activeShiftSummary.expectedClosingCash)}
                    </p>
                    <p className="text-[11px] text-espresso-muted mt-1">
                      Modal Awal + Tunai + Kasbon Tunai + Kas Masuk − Biaya Tunai
                    </p>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Shift History */}
          <div className="rounded-2xl border border-hairline bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-hairline">
              <h3 className="text-sm font-bold text-espresso">Riwayat Shift Sebelumnya</h3>
            </div>
            {closedShifts.length === 0 ? (
              <p className="px-5 py-8 text-sm text-espresso-muted text-center">
                Belum ada riwayat shift yang ditutup.
              </p>
            ) : (
              <>
                {/* MOBILE (< 768px): Shift History Cards */}
                <div className="md:hidden divide-y divide-hairline">
                  {closedShifts.map((s) => {
                    const summary = getShiftSummary(s);
                    const diff = s.difference ?? 0;
                    return (
                      <div key={s.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-espresso truncate">
                              {s.cashierName}
                              {s.shiftType ? ` · Shift ${s.shiftType}` : ''}
                            </p>
                            <p className="text-[11px] text-espresso-muted font-mono tabular-nums mt-0.5">
                              {formatDateTime(s.openedAt)} · {summary.transactionCount} trx
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg font-mono text-xs font-bold tabular-nums shrink-0 ${
                              diff === 0
                                ? 'bg-emerald-brand/10 text-emerald-brand'
                                : diff > 0
                                  ? 'bg-blue-brand/10 text-blue-brand'
                                  : 'bg-crimson-soft text-crimson'
                            }`}
                          >
                            {diff === 0 ? 'Pas' : diff > 0 ? `+${formatRp(diff)}` : formatRp(diff)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs bg-cream rounded-xl p-2.5 border border-hairline/70">
                          <div>
                            <p className="text-espresso-muted">Ekspektasi</p>
                            <p className="font-mono font-semibold tabular-nums text-espresso">
                              {formatRp(s.expectedClosingCash)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-espresso-muted">Aktual Fisik</p>
                            <p className="font-mono font-bold tabular-nums text-espresso">
                              {formatRp(s.actualClosingCash ?? 0)}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* DESKTOP (>= 768px): Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-cream-dark/70 border-b border-hairline text-xs text-espresso-muted">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Kasir · Waktu</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Ekspektasi</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Aktual Fisik</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {closedShifts.map((s) => {
                      const summary = getShiftSummary(s);
                      const diff = s.difference ?? 0;
                      return (
                        <tr key={s.id} className="hover:bg-cream/50">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-espresso">
                              {s.cashierName}
                              {s.shiftType ? ` · Shift ${s.shiftType}` : ''}
                            </p>
                            <p className="text-xs text-espresso-muted font-mono tabular-nums">
                              {formatDateTime(s.openedAt)} · {summary.transactionCount} trx
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {formatRp(s.expectedClosingCash)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                            {formatRp(s.actualClosingCash ?? 0)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                              diff === 0
                                ? 'text-emerald-brand'
                                : diff > 0
                                  ? 'text-blue-brand'
                                  : 'text-crimson'
                            }`}
                          >
                            {diff === 0 ? 'Pas' : diff > 0 ? `+${formatRp(diff)}` : formatRp(diff)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* CASH & EXPENSES TAB */}
      {subTab === 'cash' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <form
            onSubmit={(e) => void handleAddCashEntry(e)}
            className="lg:col-span-2 rounded-2xl border border-hairline bg-white p-5 space-y-4 self-start"
          >
            <h2 className="text-base font-bold text-espresso">Catat Arus Kas</h2>

            <div className="grid grid-cols-2 gap-1 p-1 bg-cream-dark rounded-xl">
              <button
                type="button"
                onClick={() => setEntryType('expense')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  entryType === 'expense'
                    ? 'bg-white text-crimson shadow-sm'
                    : 'text-espresso-muted'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" />
                <span>Pengeluaran</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryType('cash_in')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  entryType === 'cash_in'
                    ? 'bg-white text-emerald-brand shadow-sm'
                    : 'text-espresso-muted'
                }`}
              >
                <ArrowDownCircle className="w-4 h-4" />
                <span>Kas Masuk</span>
              </button>
            </div>

            {entryType === 'expense' && (
              <div>
                <label htmlFor="entry-cat" className="block text-xs font-semibold text-espresso mb-1">
                  Kategori Pengeluaran
                </label>
                <select
                  id="entry-cat"
                  value={entryCategory}
                  onChange={(e) => setEntryCategory(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3 text-sm text-espresso focus:border-crimson focus:bg-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="entry-desc" className="block text-xs font-semibold text-espresso mb-1">
                Keterangan
              </label>
              <input
                id="entry-desc"
                type="text"
                required
                value={entryDesc}
                onChange={(e) => setEntryDesc(e.target.value)}
                placeholder={
                  entryType === 'expense'
                    ? 'Misal: Beli gas 3kg / galon / telur 1 tray'
                    : 'Misal: Tambahan uang kembalian laci'
                }
                className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3.5 text-sm text-espresso focus:border-crimson focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="entry-amt" className="block text-xs font-semibold text-espresso mb-1">
                  Nominal (Rp)
                </label>
                <input
                  id="entry-amt"
                  type="text"
                  inputMode="numeric"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value.replace(/\D/g, ''))}
                  placeholder="25000"
                  className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3 font-mono text-sm font-bold tabular-nums text-espresso focus:border-crimson focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="entry-src" className="block text-xs font-semibold text-espresso mb-1">
                  Sumber Dana
                </label>
                <select
                  id="entry-src"
                  value={entrySource}
                  onChange={(e) => setEntrySource(e.target.value as 'tunai' | 'transfer')}
                  className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3 text-sm text-espresso focus:border-crimson focus:bg-white"
                >
                  <option value="tunai">Laci Tunai</option>
                  <option value="transfer">Transfer / Non-Laci</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full min-h-[46px] rounded-xl text-white text-sm font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                entryType === 'expense'
                  ? 'bg-crimson hover:bg-crimson-deep'
                  : 'bg-emerald-brand hover:bg-emerald-brand/90'
              }`}
            >
              {isSubmitting
                ? 'Menyimpan...'
                : entryType === 'expense'
                  ? 'Simpan Pengeluaran'
                  : 'Simpan Kas Masuk'}
            </button>
          </form>

          <div className="lg:col-span-3 rounded-2xl border border-hairline bg-white overflow-hidden self-start">
            <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between">
              <h3 className="text-sm font-bold text-espresso">Daftar Kas &amp; Pengeluaran</h3>
              <span className="text-xs font-mono tabular-nums text-espresso-muted">
                {state.cashEntries.length} catatan
              </span>
            </div>
            {state.cashEntries.length === 0 ? (
              <p className="px-5 py-12 text-sm text-espresso-muted text-center">
                Belum ada pengeluaran operasional atau kas masuk yang dicatat.
              </p>
            ) : (
              <div className="divide-y divide-hairline max-h-[520px] overflow-y-auto scrollbar-subtle">
                {state.cashEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-cream/40"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-espresso truncate">
                        {entry.description}
                      </p>
                      <p className="text-xs text-espresso-muted mt-0.5">
                        {entry.category} · {entry.paymentSource === 'tunai' ? 'Tunai Laci' : 'Transfer'} ·{' '}
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-sm font-bold tabular-nums ${
                          entry.type === 'expense' ? 'text-crimson' : 'text-emerald-brand'
                        }`}
                      >
                        {entry.type === 'expense' ? '-' : '+'}
                        {formatRp(entry.amount)}
                      </span>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => void deleteCashEntry(entry.id)}
                        aria-label={`Hapus ${entry.description}`}
                        className="p-2 rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* KASBON TAB */}
      {subTab === 'kasbon' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-hairline bg-white p-4 md:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-espresso-muted">Total Piutang Kasbon Belum Lunas</p>
              <p className="font-mono text-2xl font-extrabold tabular-nums text-amber-brand mt-0.5">
                {formatRp(unpaidKasbonTotal)}
              </p>
            </div>
            <p className="text-xs text-espresso-muted max-w-sm">
              Pelunasan kasbon otomatis tercatat sebagai kas masuk pada shift aktif (Tunai masuk laci, QRIS tercatat non-laci).
            </p>
          </div>

          {kasbonList.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-white px-6 py-12 text-center">
              <BookOpen className="w-8 h-8 text-espresso-muted mx-auto mb-2.5" />
              <p className="text-base font-bold text-espresso">Buku kasbon bersih</p>
              <p className="text-sm text-espresso-muted mt-1">
                Transaksi dengan metode pembayaran Kasbon akan otomatis tampil di sini.
              </p>
            </div>
          ) : (
            <>
              {/* MOBILE (< 768px): Kasbon Cards */}
              <div className="md:hidden space-y-2.5">
                {kasbonList.map((tx) => {
                  const remaining = Math.max(0, tx.total - tx.paidAmount);
                  const isPaid = remaining === 0;
                  return (
                    <article key={tx.id} className="warm-card rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-sm text-espresso truncate">
                            {tx.customerOrTable}
                          </p>
                          <p className="text-[11px] text-espresso-muted font-mono tabular-nums mt-0.5 truncate">
                            {tx.invoiceNo} · {formatDateTime(tx.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                            isPaid
                              ? 'bg-emerald-brand/10 text-emerald-brand'
                              : tx.kasbonStatus === 'partial'
                                ? 'bg-blue-brand/10 text-blue-brand'
                                : 'bg-gold-soft text-amber-brand'
                          }`}
                        >
                          {isPaid ? 'Lunas' : tx.kasbonStatus === 'partial' ? 'Sebagian' : 'Belum Lunas'}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-hairline/80 flex items-center justify-between gap-2">
                        <div className="text-xs">
                          <p className="text-espresso-muted">
                            Total {formatRp(tx.total)}
                          </p>
                          <p className={`font-mono font-extrabold tabular-nums ${isPaid ? 'text-emerald-brand' : 'text-crimson'}`}>
                            Sisa {formatRp(remaining)}
                          </p>
                        </div>
                        {!isPaid ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPayingKasbonTx(tx);
                              setKasbonPayAmount(String(remaining));
                              setKasbonPayMethod('tunai');
                            }}
                            className="min-h-[40px] px-4 rounded-xl btn-warmindo text-white text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs"
                          >
                            Bayar
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-espresso-muted">Selesai</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* DESKTOP (>= 768px): Table */}
              <div className="hidden md:block warm-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-cream-dark/70 border-b border-hairline text-xs text-espresso-muted">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Pelanggan · Struk</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Total</th>
                      <th className="py-3 px-4 font-semibold text-right">Sisa Utang</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {kasbonList.map((tx) => {
                      const remaining = Math.max(0, tx.total - tx.paidAmount);
                      const isPaid = remaining === 0;
                      return (
                        <tr key={tx.id} className="hover:bg-cream/50">
                          <td className="py-3 px-4">
                            <p className="font-bold text-espresso">{tx.customerOrTable}</p>
                            <p className="text-xs text-espresso-muted font-mono tabular-nums">
                              {tx.invoiceNo} · {formatDateTime(tx.createdAt)}
                              {tx.customerPhone ? ` · ${tx.customerPhone}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-bold ${
                                isPaid
                                  ? 'text-emerald-brand'
                                  : tx.kasbonStatus === 'partial'
                                    ? 'text-blue-brand'
                                    : 'text-amber-brand'
                              }`}
                            >
                              {isPaid
                                ? 'Lunas'
                                : tx.kasbonStatus === 'partial'
                                  ? 'Sebagian'
                                  : 'Belum Lunas'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {formatRp(tx.total)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                              isPaid ? 'text-emerald-brand' : 'text-crimson'
                            }`}
                          >
                            {formatRp(remaining)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {!isPaid ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingKasbonTx(tx);
                                  setKasbonPayAmount(String(remaining));
                                  setKasbonPayMethod('tunai');
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-crimson hover:bg-crimson-deep text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                Bayar
                              </button>
                            ) : (
                              <span className="text-xs text-espresso-muted">Selesai</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Close Shift Modal */}
      {showCloseModal && activeShiftSummary && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/55 p-0 md:p-4 animate-fade-in"
            onClick={() => setShowCloseModal(false)}
          >
            <div
              className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />
              <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-hairline">
                <h3 className="text-lg font-bold text-espresso">Tutup Shift Kasir</h3>
                <button
                  type="button"
                  onClick={() => setShowCloseModal(false)}
                  className="p-2 rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
                <div className="rounded-xl bg-cream border border-hairline p-3.5 flex justify-between items-center">
                  <span className="text-xs font-medium text-espresso-muted">Ekspektasi Sistem</span>
                  <span className="font-mono font-bold tabular-nums text-espresso">
                    {formatRp(activeShiftSummary.expectedClosingCash)}
                  </span>
                </div>
                <div>
                  <label htmlFor="actual-cash" className="block text-sm font-semibold text-espresso mb-1">
                    Hasil Hitung Fisik Uang Laci (Rp)
                  </label>
                  <input
                    id="actual-cash"
                    type="text"
                    inputMode="numeric"
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value.replace(/\D/g, ''))}
                    className="w-full min-h-[46px] rounded-xl border border-hairline px-3.5 font-mono text-lg font-bold tabular-nums focus:border-crimson"
                  />
                  {(() => {
                    const diff =
                      (Number(actualCash.replace(/\D/g, '')) || 0) -
                      activeShiftSummary.expectedClosingCash;
                    return (
                      <p
                        className={`text-xs font-mono font-bold mt-1.5 tabular-nums ${
                          diff === 0
                            ? 'text-emerald-brand'
                            : diff > 0
                              ? 'text-blue-brand'
                              : 'text-crimson'
                        }`}
                      >
                        Selisih: {diff === 0 ? 'Pas (Rp0)' : diff > 0 ? `+${formatRp(diff)} (Lebih)` : `${formatRp(diff)} (Kurang)`}
                      </p>
                    );
                  })()}
                </div>
                <div>
                  <label htmlFor="close-note" className="block text-sm font-semibold text-espresso mb-1">
                    Catatan Penutupan (Opsional)
                  </label>
                  <input
                    id="close-note"
                    type="text"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Misal: Selisih receh kembalian"
                    className="w-full min-h-[42px] rounded-xl border border-hairline px-3.5 text-sm focus:border-crimson"
                  />
                </div>
              </div>
              <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowCloseModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleCloseShift()}
                  className="flex-1 min-h-[46px] rounded-xl btn-warmindo text-white text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Konfirmasi Tutup Shift'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Pay Kasbon Modal */}
      {payingKasbonTx && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/55 p-0 md:p-4 animate-fade-in"
            onClick={() => setPayingKasbonTx(null)}
          >
            <div
              className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />
              <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-hairline">
                <div>
                  <h3 className="text-lg font-bold text-espresso">Bayar Kasbon</h3>
                  <p className="text-xs text-espresso-muted">
                    {payingKasbonTx.customerOrTable} · {payingKasbonTx.invoiceNo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingKasbonTx(null)}
                  className="p-2 rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
                <div className="rounded-xl bg-gold-soft border border-amber-brand/30 p-3.5 flex justify-between items-center">
                  <span className="text-xs font-medium text-espresso">Sisa Tagihan</span>
                  <span className="font-mono font-extrabold tabular-nums text-amber-brand">
                    {formatRp(Math.max(0, payingKasbonTx.total - payingKasbonTx.paidAmount))}
                  </span>
                </div>

                <div>
                  <label htmlFor="kp-amt" className="block text-sm font-semibold text-espresso mb-1">
                    Nominal Bayar (Rp)
                  </label>
                  <input
                    id="kp-amt"
                    type="text"
                    inputMode="numeric"
                    value={kasbonPayAmount}
                    onChange={(e) => setKasbonPayAmount(e.target.value.replace(/\D/g, ''))}
                    className="w-full min-h-[46px] rounded-xl border border-hairline px-3.5 font-mono text-lg font-bold tabular-nums focus:border-crimson"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['tunai', 'qris'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setKasbonPayMethod(m)}
                      className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer ${
                        kasbonPayMethod === m
                          ? m === 'tunai'
                            ? 'border-emerald-brand bg-emerald-brand/10 text-emerald-brand'
                            : 'border-blue-brand bg-blue-brand/10 text-blue-brand'
                          : 'border-hairline text-espresso-muted'
                      }`}
                    >
                      {m === 'tunai' ? 'Bayar Tunai (Laci)' : 'Bayar QRIS'}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={kasbonPayNote}
                  onChange={(e) => setKasbonPayNote(e.target.value)}
                  placeholder="Catatan pelunasan (opsional)"
                  className="w-full min-h-[42px] rounded-xl border border-hairline px-3.5 text-sm focus:border-crimson"
                />
              </div>

              <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleConfirmKasbonPay()}
                  className="w-full min-h-[46px] rounded-xl btn-warmindo text-white text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Pembayaran Kasbon'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
