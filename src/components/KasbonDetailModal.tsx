import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  BookOpen,
  CheckCircle2,
  Phone,
  Printer,
  QrCode,
  Receipt,
  X,
} from 'lucide-react';
import type { KasbonPayment, Transaction } from '../types';
import { formatDateTime, formatRp, getLineUnitPrice } from '../utils/format';
import { ModalPortal } from './ModalPortal';

interface KasbonDetailModalProps {
  transaction: Transaction;
  kasbonPayments: KasbonPayment[];
  shiftLabel?: string;
  initialStep?: 'detail' | 'settle';
  isSubmitting?: boolean;
  onClose: () => void;
  onOpenReceipt?: (tx: Transaction) => void;
  onConfirmSettle: (params: {
    transactionId: string;
    amount: number;
    method: 'tunai' | 'qris';
    note?: string;
  }) => Promise<boolean>;
}

const QUICK_CASH_AMOUNTS = [20000, 50000, 100000];

export function KasbonDetailModal({
  transaction,
  kasbonPayments,
  shiftLabel,
  initialStep = 'detail',
  isSubmitting = false,
  onClose,
  onOpenReceipt,
  onConfirmSettle,
}: KasbonDetailModalProps) {
  const remaining = Math.max(0, transaction.total - transaction.paidAmount);
  const isPaid = remaining === 0 || transaction.kasbonStatus === 'paid';

  const [step, setStep] = useState<'detail' | 'settle'>(
    initialStep === 'settle' && !isPaid ? 'settle' : 'detail'
  );
  const [payAmountInput, setPayAmountInput] = useState<string>(String(remaining));
  const [method, setMethod] = useState<'tunai' | 'qris'>('tunai');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>(String(remaining));
  const [cashTouched, setCashTouched] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const parsedPayAmount = Math.min(remaining, Math.max(0, Number(payAmountInput.replace(/\D/g, '')) || 0));
  const parsedCashReceived = Number(cashReceivedInput.replace(/\D/g, '')) || 0;
  const changeAmount = parsedCashReceived - parsedPayAmount;
  const isFullSettlement = parsedPayAmount > 0 && parsedPayAmount >= remaining;

  useEffect(() => {
    if (!cashTouched) {
      setCashReceivedInput(String(parsedPayAmount));
    }
  }, [parsedPayAmount, cashTouched]);

  const statusText = isPaid
    ? 'KASBON - Lunas'
    : transaction.kasbonStatus === 'partial'
      ? 'KASBON - Cicilan'
      : 'KASBON - Belum Lunas';

  const statusBadgeClass = isPaid
    ? 'bg-emerald-brand/10 text-emerald-brand border-emerald-brand/30'
    : transaction.kasbonStatus === 'partial'
      ? 'bg-blue-brand/10 text-blue-brand border-blue-brand/30'
      : 'bg-gold-soft text-amber-brand border-amber-brand/35';

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setError('');
    if (parsedPayAmount <= 0) {
      setError('Masukkan nominal pembayaran lebih dari Rp0.');
      return;
    }
    if (method === 'tunai' && parsedCashReceived < parsedPayAmount) {
      setError(`Uang diterima kurang ${formatRp(parsedPayAmount - parsedCashReceived)}.`);
      return;
    }
    const ok = await onConfirmSettle({
      transactionId: transaction.id,
      amount: parsedPayAmount,
      method,
      note: note.trim() || undefined,
    });
    if (ok) {
      onClose();
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[75] flex items-end md:items-center justify-center bg-espresso/55 backdrop-blur-[2px] p-0 md:p-4 animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />

          {/* Header */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-b border-hairline">
            <div className="flex items-center gap-2 min-w-0">
              {step === 'settle' ? (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep('detail');
                  }}
                  aria-label="Kembali ke detail kasbon"
                  className="min-w-[36px] min-h-[36px] rounded-xl border border-hairline bg-cream flex items-center justify-center text-espresso hover:bg-cream-dark cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-gold-soft border border-amber-brand/30 flex items-center justify-center text-amber-brand shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <h3 className="text-base md:text-lg font-extrabold text-espresso truncate">
                  {step === 'detail' ? 'Detail Kasbon' : 'Konfirmasi Pelunasan Kasbon'}
                </h3>
                <p className="text-xs text-espresso-muted font-mono tabular-nums truncate">
                  {transaction.invoiceNo} · {formatDateTime(transaction.createdAt)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal kasbon"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          {step === 'detail' ? (
            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 scrollbar-subtle">
              {/* Customer & Status Card */}
              <div className="rounded-2xl border border-hairline bg-cream/70 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-espresso-muted uppercase tracking-wide">
                      Pelanggan
                    </p>
                    <p className="text-base font-extrabold text-espresso truncate">
                      {transaction.customerOrTable}
                    </p>
                    {transaction.customerPhone && (
                      <p className="text-xs font-mono text-espresso-muted flex items-center gap-1 mt-0.5">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>{transaction.customerPhone}</span>
                      </p>
                    )}
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 ${statusBadgeClass}`}
                  >
                    {statusText}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-hairline/80 text-xs">
                  <div>
                    <p className="text-espresso-muted">Layanan</p>
                    <p className="font-semibold text-espresso">
                      {transaction.orderType === 'dine_in' ? 'Makan di Tempat' : 'Bungkus'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-espresso-muted">Shift</p>
                    <p className="font-semibold text-espresso truncate">{shiftLabel || '-'}</p>
                  </div>
                </div>

                {transaction.note && (
                  <div className="pt-2 border-t border-hairline/80 text-xs">
                    <span className="text-espresso-muted">Catatan: </span>
                    <span className="font-semibold text-espresso">{transaction.note}</span>
                  </div>
                )}

                {isPaid && (transaction.paidAt || transaction.settlementMethod) && (
                  <div className="pt-2 border-t border-emerald-brand/25 flex items-center justify-between gap-2 text-xs text-emerald-brand font-semibold">
                    <span>Dilunasi via {(transaction.settlementMethod || kasbonPayments[0]?.method || 'tunai').toUpperCase()}</span>
                    {transaction.paidAt && (
                      <span className="font-mono tabular-nums">{formatDateTime(transaction.paidAt)}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Ordered Items Breakdown */}
              <div className="rounded-2xl border border-hairline bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-cream-dark/60 border-b border-hairline flex items-center justify-between">
                  <span className="text-xs font-bold text-espresso flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-crimson" />
                    <span>Rincian Pesanan</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-espresso-muted">
                    {transaction.items.reduce((s, it) => s + it.qty, 0)} porsi
                  </span>
                </div>
                <div className="divide-y divide-hairline">
                  {transaction.items.map((item) => {
                    const unit = getLineUnitPrice(item);
                    const lineTotal = unit * item.qty;
                    return (
                      <div key={item.lineId} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-espresso leading-snug">
                            <span className="font-mono tabular-nums text-crimson">{item.qty}x</span>{' '}
                            {item.name}
                          </p>
                          {(item.modifierLabel || item.note) && (
                            <p className="text-[11px] text-espresso-muted mt-0.5 leading-snug">
                              {[item.modifierLabel, item.note].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <p className="text-[11px] font-mono tabular-nums text-espresso-muted">
                            {formatRp(unit)} / porsi
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-espresso shrink-0">
                          {formatRp(lineTotal)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Totals Summary */}
              <div className="rounded-2xl border border-hairline bg-cream/60 p-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-espresso-muted">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatRp(transaction.subtotal)}</span>
                </div>
                {transaction.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-brand">
                    <span>Diskon</span>
                    <span className="font-mono tabular-nums">-{formatRp(transaction.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-espresso pt-1.5 border-t border-hairline">
                  <span>Total Tagihan Kasbon</span>
                  <span className="font-mono tabular-nums">{formatRp(transaction.total)}</span>
                </div>
                {transaction.paidAmount > 0 && (
                  <div className="flex justify-between text-emerald-brand font-semibold">
                    <span>Sudah Dibayar</span>
                    <span className="font-mono tabular-nums">-{formatRp(transaction.paidAmount)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-1.5 border-t border-hairline">
                  <span className="text-sm font-extrabold text-espresso">Sisa Tagihan</span>
                  <span
                    className={`font-mono text-xl font-extrabold tabular-nums ${
                      isPaid ? 'text-emerald-brand' : 'text-amber-brand'
                    }`}
                  >
                    {formatRp(remaining)}
                  </span>
                </div>
              </div>

              {/* Payment History if any */}
              {kasbonPayments.length > 0 && (
                <div className="rounded-2xl border border-hairline bg-white overflow-hidden">
                  <div className="px-4 py-2.5 bg-cream-dark/60 border-b border-hairline">
                    <span className="text-xs font-bold text-espresso">Riwayat Pelunasan</span>
                  </div>
                  <div className="divide-y divide-hairline">
                    {kasbonPayments.map((kp) => (
                      <div key={kp.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-espresso">
                            {kp.method === 'tunai' ? 'Tunai (Masuk Laci)' : 'QRIS'}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-espresso-muted">
                            {formatDateTime(kp.createdAt)}
                            {kp.note ? ` · ${kp.note}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-emerald-brand shrink-0">
                          +{formatRp(kp.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* STEP 2: SETTLEMENT CONFIRMATION */
            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 scrollbar-subtle">
              <div className="rounded-2xl bg-gold-soft border border-amber-brand/35 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-espresso truncate">
                    {transaction.customerOrTable}
                  </p>
                  <p className="text-[11px] text-espresso-muted">Sisa Tagihan Kasbon</p>
                </div>
                <span className="font-mono text-lg font-extrabold tabular-nums text-amber-brand shrink-0">
                  {formatRp(remaining)}
                </span>
              </div>

              {/* Nominal Pelunasan */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="kasbon-settle-amt" className="text-xs font-bold text-espresso">
                    Nominal Pelunasan (Rp)
                  </label>
                  {parsedPayAmount !== remaining && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmountInput(String(remaining));
                        setCashTouched(false);
                        setError('');
                      }}
                      className="text-xs font-bold text-crimson hover:underline cursor-pointer"
                    >
                      Bayar Lunas ({formatRp(remaining)})
                    </button>
                  )}
                </div>
                <input
                  id="kasbon-settle-amt"
                  type="text"
                  inputMode="numeric"
                  value={payAmountInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    const num = Number(digits) || 0;
                    setPayAmountInput(num > remaining ? String(remaining) : digits);
                    setCashTouched(false);
                    setError('');
                  }}
                  className="w-full min-h-[46px] rounded-xl border border-hairline bg-white px-3.5 font-mono text-lg font-bold tabular-nums text-espresso focus:border-crimson"
                />
              </div>

              {/* Metode Pelunasan */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-espresso">Pilih Metode Pelunasan</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMethod('tunai');
                      setError('');
                    }}
                    className={`min-h-[60px] rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      method === 'tunai'
                        ? 'border-emerald-brand bg-emerald-brand/10 text-emerald-brand'
                        : 'border-hairline bg-white text-espresso hover:border-espresso/30'
                    }`}
                  >
                    <Banknote className="w-5 h-5" />
                    <span className="text-xs font-bold leading-none">Tunai (Masuk Laci)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMethod('qris');
                      setError('');
                    }}
                    className={`min-h-[60px] rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      method === 'qris'
                        ? 'border-blue-brand bg-blue-brand/10 text-blue-brand'
                        : 'border-hairline bg-white text-espresso hover:border-espresso/30'
                    }`}
                  >
                    <QrCode className="w-5 h-5" />
                    <span className="text-xs font-bold leading-none">QRIS</span>
                  </button>
                </div>
              </div>

              {/* Cash Received & Change Calculator for Tunai */}
              {method === 'tunai' ? (
                <div className="space-y-2.5 rounded-2xl border border-hairline bg-cream/50 p-3.5">
                  <div>
                    <label htmlFor="kasbon-cash-received" className="block text-xs font-bold text-espresso mb-1">
                      Uang Diterima (Rp)
                    </label>
                    <input
                      id="kasbon-cash-received"
                      type="text"
                      inputMode="numeric"
                      value={cashReceivedInput}
                      onChange={(e) => {
                        setCashTouched(true);
                        setCashReceivedInput(e.target.value.replace(/\D/g, ''));
                        setError('');
                      }}
                      className="w-full min-h-[46px] rounded-xl border border-hairline bg-white px-3.5 font-mono text-lg font-bold tabular-nums text-espresso focus:border-crimson"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCashTouched(false);
                        setCashReceivedInput(String(parsedPayAmount));
                        setError('');
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-crimson/40 bg-crimson-soft text-crimson-deep text-xs font-bold cursor-pointer"
                    >
                      Uang Pas
                    </button>
                    {QUICK_CASH_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setCashTouched(true);
                          setCashReceivedInput(String(amt));
                          setError('');
                        }}
                        className="min-h-[36px] px-3 rounded-lg border border-hairline bg-white text-espresso text-xs font-mono font-semibold tabular-nums cursor-pointer"
                      >
                        {formatRp(amt)}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-xl border border-hairline bg-white px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-espresso-muted">
                      {changeAmount >= 0 ? 'Kembalian' : 'Kurang Bayar'}
                    </span>
                    <span
                      className={`font-mono text-base font-extrabold tabular-nums ${
                        changeAmount >= 0 ? 'text-emerald-brand' : 'text-crimson'
                      }`}
                    >
                      {formatRp(Math.abs(changeAmount))}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-blue-brand/25 bg-blue-brand/5 p-3.5 text-xs text-espresso-muted leading-relaxed">
                  <p className="font-bold text-blue-brand mb-0.5">Konfirmasi Pelunasan QRIS</p>
                  <p>
                    Pastikan pembayaran QRIS sebesar{' '}
                    <strong className="font-mono text-espresso tabular-nums">
                      {formatRp(parsedPayAmount)}
                    </strong>{' '}
                    sudah diterima sebelum menekan konfirmasi. Saldo masuk ke rekap QRIS shift berjalan.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="kasbon-settle-note" className="block text-xs font-semibold text-espresso mb-1">
                  Catatan Pelunasan (Opsional)
                </label>
                <input
                  id="kasbon-settle-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Misal: Lunas bayar tunai / ref QRIS"
                  className="w-full min-h-[42px] rounded-xl border border-hairline bg-cream/40 px-3.5 text-sm text-espresso focus:border-crimson focus:bg-white"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs font-bold text-crimson bg-crimson-soft border border-crimson/30 rounded-xl px-3.5 py-2.5"
                >
                  {error}
                </p>
              )}
            </div>
          )}

          {/* Sticky Footer */}
          <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center gap-2.5 shadow-[0_-4px_12px_-6px_rgba(43,12,16,0.08)]">
            {step === 'detail' ? (
              <>
                {onOpenReceipt && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReceipt(transaction);
                    }}
                    className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream hover:bg-cream-dark text-espresso text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span>Struk</span>
                  </button>
                )}
                {!isPaid ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPayAmountInput(String(remaining));
                      setCashReceivedInput(String(remaining));
                      setCashTouched(false);
                      setError('');
                      setStep('settle');
                    }}
                    className="flex-1 min-h-[46px] px-4 rounded-xl btn-warmindo text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Catat Pelunasan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 min-h-[46px] px-4 rounded-xl border border-hairline bg-cream hover:bg-cream-dark text-espresso text-sm font-bold cursor-pointer"
                  >
                    Tutup
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setError('');
                    setStep('detail');
                  }}
                  className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream hover:bg-cream-dark text-espresso text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || parsedPayAmount <= 0}
                  onClick={() => void handleConfirm()}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-brand/90 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {isSubmitting
                      ? 'Menyimpan...'
                      : isFullSettlement
                        ? `Konfirmasi Lunas • ${formatRp(parsedPayAmount)}`
                        : `Konfirmasi Bayar • ${formatRp(parsedPayAmount)}`}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
