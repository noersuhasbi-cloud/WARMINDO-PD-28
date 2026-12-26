import { useMemo, useState } from 'react';
import {
  ClipboardList,
  Receipt,
  Printer,
  Trash2,
  CreditCard,
  Edit3,
  Search,
  Plus,
  Loader2,
  Lock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useWarkop } from '../store/useWarkopStore';
import { BauhausPatternSvg } from './BauhausPattern';
import { ModalPortal } from './ModalPortal';
import type { OpenBill, PaymentMethod, Transaction } from '../types';
import {
  calcCartTotals,
  formatDateTime,
  formatRp,
  timeAgoShort,
} from '../utils/format';
import { CheckoutModal } from './CheckoutModal';
import { ReceiptModal } from './ReceiptModal';

interface BillsViewProps {
  onLoadBillToCart: (bill: OpenBill) => void;
  onGoToKasir: () => void;
  onGoToShift: () => void;
}

export function BillsView({ onLoadBillToCart, onGoToKasir, onGoToShift }: BillsViewProps) {
  const {
    state,
    activeShift,
    isLoading,
    isSubmitting,
    completeCheckout,
    deleteOpenBill,
    payKasbon,
    updateSettings,
  } = useWarkop();

  const [subTab, setSubTab] = useState<'open' | 'history'>('open');
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [payingBill, setPayingBill] = useState<OpenBill | null>(null);
  const [previewBill, setPreviewBill] = useState<OpenBill | null>(null);
  const [previewTx, setPreviewTx] = useState<Transaction | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);
  const [payingKasbonTx, setPayingKasbonTx] = useState<Transaction | null>(null);
  const [kasbonPayAmount, setKasbonPayAmount] = useState('');
  const [kasbonPayMethod, setKasbonPayMethod] = useState<'tunai' | 'qris'>('tunai');
  const [kasbonPayNote, setKasbonPayNote] = useState('');

  const shiftLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const sh of state.shifts) {
      map[sh.id] = `${sh.cashierName}${sh.shiftType ? ` (${sh.shiftType})` : ''}`;
    }
    return map;
  }, [state.shifts]);

  const kasbonPaymentsByTxId = useMemo(() => {
    const map: Record<string, typeof state.kasbonPayments> = {};
    for (const kp of state.kasbonPayments) {
      if (!map[kp.transactionId]) map[kp.transactionId] = [];
      map[kp.transactionId].push(kp);
    }
    return map;
  }, [state.kasbonPayments]);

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

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.transactions.filter((tx) => {
      if (methodFilter !== 'all' && tx.paymentMethod !== methodFilter) return false;
      if (q) {
        const hay = `${tx.invoiceNo} ${tx.customerOrTable} ${tx.items.map((i) => i.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.transactions, search, methodFilter]);

  const handleConfirmBillCheckout = async (data: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    customerOrTable: string;
    customerPhone: string;
    note: string;
  }) => {
    if (!payingBill || isSubmitting) return;
    const tx = await completeCheckout({
      items: payingBill.items,
      orderType: payingBill.orderType,
      customerOrTable: data.customerOrTable || payingBill.tableOrName,
      customerPhone: data.customerPhone,
      discountType: payingBill.discountType,
      discountValue: payingBill.discountValue,
      paymentMethod: data.paymentMethod,
      cashReceived: data.cashReceived,
      note: data.note || payingBill.note,
      sourceOpenBillId: payingBill.id,
    });
    if (tx) {
      setPayingBill(null);
      setPreviewTx(tx);
    }
  };

  return (
    <div className="min-h-screen px-4 md:px-6 lg:px-8 pt-4 md:pt-6 pb-24 md:pb-8 max-w-6xl mx-auto space-y-5 overflow-x-hidden">
      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-warmindo-banner/85 p-4 md:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <BauhausPatternSvg opacityClass="opacity-[0.18]" className="absolute inset-0 w-full h-full" />
        <div className="relative z-10 min-w-0">
          <h1 className="text-xl md:text-2xl font-extrabold text-espresso tracking-tight">
            Bill Aktif &amp; Riwayat
          </h1>
          <p className="text-xs md:text-sm text-espresso/80 font-medium mt-0.5">
            {state.openBills.length} open bill berjalan · {state.transactions.length} transaksi tercatat
          </p>
        </div>

        <div className="relative z-10 inline-flex p-1 bg-white/85 backdrop-blur-xs border border-hairline rounded-xl self-start shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('open')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
              subTab === 'open'
                ? 'bg-white text-crimson shadow-sm'
                : 'text-espresso-muted hover:text-espresso'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Open Bill ({state.openBills.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
              subTab === 'history'
                ? 'bg-white text-crimson shadow-sm'
                : 'text-espresso-muted hover:text-espresso'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Riwayat</span>
          </button>
        </div>
      </div>

      {subTab === 'open' ? (
        isLoading && state.openBills.length === 0 ? (
          <div className="rounded-2xl border border-hairline bg-white px-6 py-14 text-center flex flex-col items-center gap-2 text-espresso-muted">
            <Loader2 className="w-6 h-6 animate-spin text-crimson" />
            <p className="text-sm">Memuat open bill dari Cloud SQL...</p>
          </div>
        ) : state.openBills.length === 0 ? (
          <div className="rounded-2xl border border-hairline bg-white px-6 py-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-cream-dark flex items-center justify-center text-amber-brand mx-auto mb-3">
              <ClipboardList className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-espresso">Belum ada Open Bill aktif</h2>
            <p className="text-sm text-espresso-muted mt-1 max-w-sm mx-auto leading-relaxed">
              Pesanan meja yang belum dibayar bisa disimpan sementara dari halaman Kasir agar mudah ditambah atau dilunasi nanti.
            </p>
            <button
              type="button"
              onClick={onGoToKasir}
              className="mt-5 min-h-[44px] px-5 rounded-xl bg-crimson hover:bg-crimson-deep text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Pesanan di Kasir</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {state.openBills.map((bill) => {
              const totals = calcCartTotals(bill.items, bill.discountType, bill.discountValue);
              const qtyTotal = bill.items.reduce((s, i) => s + i.qty, 0);
              const confirmingDelete = confirmDeleteBillId === bill.id;
              return (
                <div
                  key={bill.id}
                  className="rounded-2xl border border-hairline bg-white p-4 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-espresso truncate">
                          {bill.tableOrName}
                        </h3>
                        <p className="text-xs text-espresso-muted mt-0.5 font-mono tabular-nums">
                          {bill.billCode} · {bill.orderType === 'dine_in' ? 'Makan Sini' : 'Bungkus'} ·{' '}
                          {timeAgoShort(bill.updatedAt)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-amber-brand shrink-0">
                        Belum Lunas
                      </span>
                    </div>

                    <div className="border-t border-b border-hairline py-2.5 space-y-1.5 text-xs">
                      {bill.items.slice(0, 5).map((item) => (
                        <div key={item.lineId} className="flex justify-between gap-2">
                          <span className="text-espresso truncate">
                            <span className="font-mono font-bold tabular-nums">{item.qty}x</span>{' '}
                            {item.name}
                            {item.modifierLabel ? ` (${item.modifierLabel})` : ''}
                          </span>
                          <span className="font-mono tabular-nums text-espresso-muted shrink-0">
                            {formatRp((item.basePrice + item.modifierPrice) * item.qty)}
                          </span>
                        </div>
                      ))}
                      {bill.items.length > 5 && (
                        <p className="text-espresso-muted italic">
                          +{bill.items.length - 5} item lainnya
                        </p>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-espresso-muted">{qtyTotal} porsi · Total</span>
                      <span className="font-mono text-lg font-extrabold tabular-nums text-crimson">
                        {formatRp(totals.total)}
                      </span>
                    </div>
                  </div>

                  {confirmingDelete ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-crimson-soft border border-crimson/25 p-2.5">
                      <span className="text-xs font-semibold text-crimson-deep">
                        Batalkan bill ini?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBillId(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-espresso bg-white border border-hairline cursor-pointer"
                        >
                          Tidak
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => {
                            void (async () => {
                              await deleteOpenBill(bill.id);
                              setConfirmDeleteBillId(null);
                            })();
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-crimson disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {isSubmitting ? 'Menghapus...' : 'Ya, Hapus'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadBillToCart(bill)}
                        title="Tambah / Edit Pesanan"
                        className="min-h-[42px] px-2 rounded-xl border border-hairline bg-cream text-espresso text-xs font-semibold flex items-center justify-center gap-1 hover:bg-cream-dark transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewBill(bill)}
                        title="Cetak Bill Sementara"
                        className="min-h-[42px] px-2 rounded-xl border border-hairline bg-cream text-espresso text-xs font-semibold flex items-center justify-center gap-1 hover:bg-cream-dark transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Cetak</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBillId(bill.id)}
                        title="Batalkan Open Bill"
                        className="min-h-[42px] px-2 rounded-xl border border-hairline bg-white text-espresso-muted hover:text-crimson hover:bg-crimson-soft text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayingBill(bill)}
                        className="min-h-[42px] px-2 rounded-xl btn-warmindo text-white text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer shadow-xs"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Bayar</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-espresso-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor struk, pelanggan, atau nama menu..."
                className="w-full min-h-[44px] rounded-xl border border-hairline bg-white pl-10 pr-4 text-sm text-espresso focus:border-crimson"
              />
            </div>
            <div className="inline-flex p-1 bg-white border border-hairline rounded-xl self-start">
              {(
                [
                  { k: 'all', label: 'Semua' },
                  { k: 'tunai', label: 'Tunai' },
                  { k: 'qris', label: 'QRIS' },
                  { k: 'kasbon', label: 'Kasbon' },
                ] as const
              ).map((m) => (
                <button
                  key={m.k}
                  type="button"
                  onClick={() => setMethodFilter(m.k)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    methodFilter === m.k
                      ? 'bg-crimson text-white'
                      : 'text-espresso-muted hover:text-espresso'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-hairline bg-white/85 px-3.5 py-2 text-xs text-espresso-muted">
            <Lock className="w-3.5 h-3.5 text-crimson shrink-0" />
            <span>Seluruh riwayat transaksi tercatat permanen untuk keamanan pembukuan.</span>
          </div>

          {isLoading && state.transactions.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-white px-6 py-14 text-center flex flex-col items-center gap-2 text-espresso-muted">
              <Loader2 className="w-6 h-6 animate-spin text-crimson" />
              <p className="text-sm">Memuat riwayat transaksi dari Cloud SQL...</p>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-white px-6 py-14 text-center">
              <Receipt className="w-8 h-8 text-espresso-muted mx-auto mb-2.5" />
              <h2 className="text-base font-bold text-espresso">Belum ada transaksi</h2>
              <p className="text-sm text-espresso-muted mt-1">
                {state.transactions.length === 0
                  ? 'Transaksi yang sudah dibayar atau disimpan sebagai kasbon akan muncul di sini.'
                  : 'Tidak ada transaksi yang cocok dengan filter pencarian.'}
              </p>
            </div>
          ) : (
            <>
              {/* MOBILE (< 768px): Immutable Vertical Transaction Cards */}
              <div className="md:hidden space-y-2.5">
                {filteredHistory.map((tx) => {
                  const isKasbon = tx.paymentMethod === 'kasbon';
                  const remaining = isKasbon ? Math.max(0, tx.total - tx.paidAmount) : 0;
                  const canSettle = isKasbon && remaining > 0;
                  const payments = kasbonPaymentsByTxId[tx.id] ?? [];
                  const latestPayment = payments[0];
                  const shiftLabel = tx.shiftId ? shiftLabelById[tx.shiftId] : undefined;
                  const methodColor =
                    tx.paymentMethod === 'tunai'
                      ? 'bg-emerald-brand/10 text-emerald-brand border-emerald-brand/25'
                      : tx.paymentMethod === 'qris'
                        ? 'bg-blue-brand/10 text-blue-brand border-blue-brand/25'
                        : tx.kasbonStatus === 'paid'
                          ? 'bg-emerald-brand/10 text-emerald-brand border-emerald-brand/25'
                          : 'bg-gold-soft text-amber-brand border-gold-bright/50';
                  const statusLabel = isKasbon
                    ? tx.kasbonStatus === 'paid'
                      ? 'KASBON - Lunas'
                      : tx.kasbonStatus === 'partial'
                        ? 'KASBON - Cicilan'
                        : 'KASBON - Belum Lunas'
                    : `${tx.paymentMethod.toUpperCase()} - Lunas`;
                  const itemsPreview = tx.items
                    .slice(0, 3)
                    .map((i) => `${i.qty}x ${i.name}`)
                    .join(', ');

                  return (
                    <article key={tx.id} className="warm-card rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-sm text-espresso truncate">
                            {tx.customerOrTable}
                          </p>
                          <p className="font-mono text-[11px] text-espresso-muted tabular-nums mt-0.5 truncate">
                            {tx.invoiceNo} · {formatDateTime(tx.createdAt)}
                          </p>
                          <p className="text-[11px] text-espresso-muted mt-0.5 truncate">
                            {tx.orderType === 'dine_in' ? 'Makan di Tempat' : 'Bungkus'}
                            {shiftLabel ? ` · Shift: ${shiftLabel}` : ''}
                          </p>
                        </div>
                        <p className="font-mono text-sm font-extrabold tabular-nums text-crimson shrink-0 whitespace-nowrap">
                          {formatRp(tx.total)}
                        </p>
                      </div>

                      <div className="text-xs text-espresso/85 leading-snug bg-cream/60 rounded-xl px-2.5 py-2 border border-hairline/70">
                        <p className="truncate">
                          {itemsPreview}
                          {tx.items.length > 3 ? ` +${tx.items.length - 3} lainnya` : ''}
                        </p>
                        {latestPayment && (
                          <p className="text-[11px] text-emerald-brand font-semibold mt-1">
                            Pelunasan: {latestPayment.method.toUpperCase()} · {formatDateTime(latestPayment.createdAt)}
                          </p>
                        )}
                      </div>

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${methodColor}`}
                        >
                          {statusLabel}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canSettle && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingKasbonTx(tx);
                                setKasbonPayAmount(String(remaining));
                                setKasbonPayMethod('tunai');
                                setKasbonPayNote('');
                              }}
                              className="min-h-[40px] px-3 rounded-xl btn-warmindo text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Catat Pelunasan</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewTx(tx)}
                            aria-label="Lihat Detail / Cetak Struk"
                            className="min-h-[40px] px-3 rounded-xl border border-hairline bg-cream inline-flex items-center gap-1.5 text-xs font-semibold text-espresso hover:text-crimson cursor-pointer whitespace-nowrap"
                          >
                            <Printer className="w-4 h-4 shrink-0" />
                            <span>Struk</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* DESKTOP (>= 768px): Immutable Table */}
              <div className="hidden md:block warm-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-cream-dark/70 border-b border-hairline text-xs text-espresso-muted">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Struk · Waktu · Shift</th>
                        <th className="py-3 px-4 font-semibold">Pelanggan &amp; Item</th>
                        <th className="py-3 px-4 font-semibold">Metode · Status</th>
                        <th className="py-3 px-4 font-semibold text-right">Total</th>
                        <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {filteredHistory.map((tx) => {
                        const isKasbon = tx.paymentMethod === 'kasbon';
                        const remaining = isKasbon ? Math.max(0, tx.total - tx.paidAmount) : 0;
                        const canSettle = isKasbon && remaining > 0;
                        const payments = kasbonPaymentsByTxId[tx.id] ?? [];
                        const latestPayment = payments[0];
                        const shiftLabel = tx.shiftId ? shiftLabelById[tx.shiftId] : undefined;
                        const methodColor =
                          tx.paymentMethod === 'tunai'
                            ? 'text-emerald-brand'
                            : tx.paymentMethod === 'qris'
                              ? 'text-blue-brand'
                              : tx.kasbonStatus === 'paid'
                                ? 'text-emerald-brand'
                                : 'text-amber-brand';
                        const statusLabel = isKasbon
                          ? tx.kasbonStatus === 'paid'
                            ? 'KASBON - Lunas'
                            : tx.kasbonStatus === 'partial'
                              ? 'KASBON - Cicilan'
                              : 'KASBON - Belum Lunas'
                          : `${tx.paymentMethod.toUpperCase()} - Lunas`;
                        const itemsPreview = tx.items
                          .slice(0, 2)
                          .map((i) => `${i.qty}x ${i.name}`)
                          .join(', ');

                        return (
                          <tr key={tx.id} className="hover:bg-cream/50 transition-colors">
                            <td className="py-3 px-4">
                              <p className="font-mono text-xs font-bold text-espresso tabular-nums">
                                {tx.invoiceNo}
                              </p>
                              <p className="text-xs text-espresso-muted">
                                {formatDateTime(tx.createdAt)}
                              </p>
                              {shiftLabel && (
                                <p className="text-[11px] text-espresso-muted mt-0.5">
                                  Shift: {shiftLabel}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-espresso">{tx.customerOrTable}</p>
                              <p className="text-xs text-espresso-muted">
                                {tx.items.reduce((s, i) => s + i.qty, 0)} item ·{' '}
                                {tx.orderType === 'dine_in' ? 'Makan di Tempat' : 'Bungkus'}
                              </p>
                              <p className="text-[11px] text-espresso-muted truncate max-w-[260px]">
                                {itemsPreview}
                                {tx.items.length > 2 ? ` +${tx.items.length - 2}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-bold ${methodColor}`}>
                                {statusLabel}
                              </span>
                              {latestPayment && (
                                <p className="text-[11px] text-espresso-muted mt-0.5">
                                  Lunas/Bayar {latestPayment.method.toUpperCase()} · {formatDateTime(latestPayment.createdAt)}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-espresso whitespace-nowrap">
                              <p>{formatRp(tx.total)}</p>
                              {canSettle && (
                                <p className="text-[11px] font-semibold text-amber-brand">
                                  Sisa {formatRp(remaining)}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {canSettle && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayingKasbonTx(tx);
                                      setKasbonPayAmount(String(remaining));
                                      setKasbonPayMethod('tunai');
                                      setKasbonPayNote('');
                                    }}
                                    className="min-h-[36px] px-3 rounded-lg btn-warmindo text-white text-xs font-bold cursor-pointer"
                                  >
                                    Catat Pelunasan
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPreviewTx(tx)}
                                  title="Lihat Detail / Cetak Struk"
                                  className="min-h-[36px] px-3 rounded-lg border border-hairline bg-cream text-espresso text-xs font-semibold inline-flex items-center gap-1.5 hover:text-crimson hover:bg-crimson-soft transition-colors cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Struk</span>
                                </button>
                              </div>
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

      {payingBill && (
        <CheckoutModal
          items={payingBill.items}
          orderType={payingBill.orderType}
          customerOrTable={payingBill.tableOrName}
          discountType={payingBill.discountType}
          discountValue={payingBill.discountValue}
          hasActiveShift={Boolean(activeShift)}
          isSubmitting={isSubmitting}
          onGoOpenShift={() => {
            setPayingBill(null);
            onGoToShift();
          }}
          onClose={() => setPayingBill(null)}
          onConfirm={(data) => void handleConfirmBillCheckout(data)}
        />
      )}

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
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-espresso">Catat Pelunasan Kasbon</h3>
                  <p className="text-xs text-espresso-muted truncate">
                    {payingKasbonTx.customerOrTable} · {payingKasbonTx.invoiceNo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingKasbonTx(null)}
                  aria-label="Tutup"
                  className="p-2 rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer shrink-0"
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
                  <label htmlFor="bills-kp-amt" className="block text-sm font-semibold text-espresso mb-1">
                    Nominal Bayar (Rp)
                  </label>
                  <input
                    id="bills-kp-amt"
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
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Pelunasan Kasbon'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {(previewTx || previewBill) && (
        <ReceiptModal
          transaction={previewTx}
          openBill={previewBill}
          settings={state.settings}
          shiftLabel={
            previewTx?.shiftId ? shiftLabelById[previewTx.shiftId] : undefined
          }
          kasbonPayments={
            previewTx ? kasbonPaymentsByTxId[previewTx.id] ?? [] : []
          }
          onChangePaperWidth={(paperWidth) => updateSettings({ paperWidth })}
          onClose={() => {
            setPreviewTx(null);
            setPreviewBill(null);
          }}
        />
      )}
    </div>
  );
}
