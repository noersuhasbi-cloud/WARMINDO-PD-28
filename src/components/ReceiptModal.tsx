import { Printer, X, CheckCircle2, Lock } from 'lucide-react';
import type { KasbonPayment, OpenBill, StoreSettings, Transaction } from '../types';
import {
  calcCartTotals,
  formatDateTime,
  formatRp,
  getLineUnitPrice,
} from '../utils/format';
import { ModalPortal } from './ModalPortal';

interface ReceiptModalProps {
  transaction?: Transaction | null;
  openBill?: OpenBill | null;
  settings: StoreSettings;
  shiftLabel?: string;
  kasbonPayments?: KasbonPayment[];
  onChangePaperWidth: (width: '58mm' | '80mm') => void;
  onClose: () => void;
  onNewTransaction?: () => void;
  isFreshCheckout?: boolean;
}

export function ReceiptModal({
  transaction,
  openBill,
  settings,
  shiftLabel,
  kasbonPayments = [],
  onChangePaperWidth,
  onClose,
  onNewTransaction,
  isFreshCheckout = false,
}: ReceiptModalProps) {
  if (!transaction && !openBill) return null;

  const isBill = Boolean(openBill && !transaction);
  const items = transaction ? transaction.items : openBill!.items;
  const totals = transaction
    ? {
        subtotal: transaction.subtotal,
        discountAmount: transaction.discountAmount,
        total: transaction.total,
      }
    : calcCartTotals(openBill!.items, openBill!.discountType, openBill!.discountValue);

  const refCode = transaction ? transaction.invoiceNo : openBill!.billCode;
  const createdAt = transaction ? transaction.createdAt : openBill!.createdAt;
  const customerLabel = transaction ? transaction.customerOrTable : openBill!.tableOrName;
  const orderTypeLabel =
    (transaction ? transaction.orderType : openBill!.orderType) === 'dine_in'
      ? 'Makan di Tempat'
      : 'Bungkus';
  const note = transaction ? transaction.note : openBill!.note;

  const handlePrint = () => {
    window.print();
  };

  const paymentStatusLabel = transaction
    ? transaction.paymentMethod === 'kasbon'
      ? transaction.kasbonStatus === 'paid'
        ? 'KASBON - Lunas'
        : transaction.kasbonStatus === 'partial'
          ? 'KASBON - Cicilan'
          : 'KASBON - Belum Lunas'
      : `${transaction.paymentMethod.toUpperCase()} - Lunas`
    : 'BELUM LUNAS (OPEN BILL)';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[80] flex items-end md:items-center justify-center bg-espresso/60 backdrop-blur-[2px] p-0 md:p-4 animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />

          <div className="flex items-center justify-between px-5 py-3.5 border-b border-hairline shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {isFreshCheckout && (
                <CheckCircle2
                  className={`w-5 h-5 shrink-0 ${
                    transaction?.paymentMethod === 'kasbon' ? 'text-amber-brand' : 'text-emerald-brand'
                  }`}
                />
              )}
              <h3 className="text-base font-bold text-espresso truncate">
                {isBill
                  ? 'Struk Bill Sementara'
                  : isFreshCheckout
                    ? transaction?.paymentMethod === 'kasbon'
                      ? 'Kasbon Tersimpan'
                      : 'Pembayaran Selesai'
                    : 'Detail & Struk Transaksi'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup struk"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between px-5 py-2.5 bg-cream border-b border-hairline text-xs shrink-0">
            <span className="text-espresso-muted font-medium">Ukuran Kertas Thermal</span>
            <div className="flex items-center gap-1 p-0.5 bg-white border border-hairline rounded-lg">
              {(['58mm', '80mm'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangePaperWidth(w)}
                  className={`px-2.5 py-1 rounded-md font-mono font-semibold transition-colors cursor-pointer ${
                    settings.paperWidth === w
                      ? 'bg-crimson text-white'
                      : 'text-espresso-muted hover:text-espresso'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-5 bg-cream-dark/50 scrollbar-subtle">
          <div
            id="thermal-receipt-print"
            data-paper={settings.paperWidth}
            className={`mx-auto bg-white border border-dashed border-espresso/25 p-4 text-espresso font-mono tabular-nums shadow-sm ${
              settings.paperWidth === '58mm' ? 'max-w-[240px] text-[11px]' : 'max-w-[310px] text-xs'
            }`}
          >
            <div className="text-center pb-2.5 border-b border-dashed border-espresso/30">
              <p className="font-bold text-sm tracking-tight leading-snug">{settings.storeName}</p>
              {settings.tagline && (
                <p className="text-[10px] text-espresso-muted mt-0.5">{settings.tagline}</p>
              )}
              {settings.address && (
                <p className="text-[10px] text-espresso-muted">{settings.address}</p>
              )}
              {settings.phone && (
                <p className="text-[10px] text-espresso-muted">Telp: {settings.phone}</p>
              )}
              {settings.operatingHours && (
                <p className="text-[10px] text-espresso-muted">Buka: {settings.operatingHours}</p>
              )}
            </div>

            <div className="py-2.5 border-b border-dashed border-espresso/30 space-y-0.5 text-[10.5px]">
              <div className="flex justify-between gap-2">
                <span>No</span>
                <span className="font-semibold">{refCode}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Waktu</span>
                <span>{formatDateTime(createdAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Pelanggan</span>
                <span className="text-right truncate max-w-[150px]">{customerLabel}</span>
              </div>
              {transaction?.customerPhone && (
                <div className="flex justify-between gap-2">
                  <span>No. HP</span>
                  <span>{transaction.customerPhone}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span>Layanan</span>
                <span>{orderTypeLabel}</span>
              </div>
              {shiftLabel && (
                <div className="flex justify-between gap-2">
                  <span>Kasir / Shift</span>
                  <span className="text-right truncate max-w-[150px]">{shiftLabel}</span>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-0.5">
                <span>Status</span>
                <span className="font-bold">{paymentStatusLabel}</span>
              </div>
              {isBill && (
                <div className="text-center font-bold pt-1 text-[10px] tracking-wide">
                  ** BELUM LUNAS (OPEN BILL) **
                </div>
              )}
            </div>

            <div className="py-2.5 border-b border-dashed border-espresso/30 space-y-2">
              {items.map((item) => {
                const unit = getLineUnitPrice(item);
                const lineTotal = unit * item.qty;
                return (
                  <div key={item.lineId}>
                    <div className="flex justify-between gap-2 font-semibold">
                      <span className="leading-snug">{item.name}</span>
                      <span className="shrink-0">{formatRp(lineTotal)}</span>
                    </div>
                    <div className="text-[10px] text-espresso-muted flex justify-between gap-2">
                      <span>
                        {item.qty} x {formatRp(unit)}
                        {item.modifierLabel ? ` (${item.modifierLabel})` : ''}
                      </span>
                    </div>
                    {item.note && (
                      <div className="text-[10px] italic text-espresso-muted">
                        Catatan: {item.note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="py-2.5 border-b border-dashed border-espresso/30 space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRp(totals.subtotal)}</span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRp(totals.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-dashed border-espresso/20">
                <span>TOTAL</span>
                <span>{formatRp(totals.total)}</span>
              </div>

              {transaction && (
                <div className="pt-1.5 space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between">
                    <span>Bayar ({transaction.paymentMethod.toUpperCase()})</span>
                    <span>
                      {transaction.paymentMethod === 'kasbon'
                        ? formatRp(transaction.paidAmount)
                        : formatRp(transaction.cashReceived)}
                    </span>
                  </div>
                  {transaction.paymentMethod === 'tunai' && (
                    <div className="flex justify-between">
                      <span>Kembali</span>
                      <span>{formatRp(transaction.changeAmount)}</span>
                    </div>
                  )}
                  {transaction.paymentMethod === 'kasbon' && (
                    <div className="flex justify-between font-bold">
                      <span>Sisa Kasbon</span>
                      <span>{formatRp(Math.max(0, transaction.total - transaction.paidAmount))}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {transaction && transaction.paymentMethod === 'kasbon' && kasbonPayments.length > 0 && (
              <div className="py-2 border-b border-dashed border-espresso/30 space-y-1 text-[10px]">
                <p className="font-bold">Riwayat Pelunasan:</p>
                {kasbonPayments.map((kp) => (
                  <div key={kp.id} className="space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span>{kp.method.toUpperCase()} · {formatDateTime(kp.createdAt)}</span>
                      <span className="font-semibold shrink-0">{formatRp(kp.amount)}</span>
                    </div>
                    {kp.note && (
                      <p className="italic text-espresso-muted">{kp.note}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {note && (
              <div className="py-2 border-b border-dashed border-espresso/30 text-[10px]">
                Catatan: {note}
              </div>
            )}

            {settings.showPaymentInfoOnReceipt && settings.receiptPaymentInfo.trim() && (
              <div className="pt-2.5 pb-1 border-b border-dashed border-espresso/30 text-center text-[10px] text-espresso leading-snug whitespace-pre-line">
                {settings.receiptPaymentInfo}
              </div>
            )}

            <div className="pt-3 text-center text-[10px] text-espresso-muted leading-relaxed">
              <p>{settings.receiptFooter}</p>
            </div>
          </div>

          {transaction && (
            <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-espresso-muted">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Tercatat permanen untuk keamanan pembukuan</span>
            </div>
          )}
        </div>

        <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center gap-2.5 shadow-[0_-4px_12px_-6px_rgba(43,12,16,0.08)]">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 min-h-[46px] px-4 rounded-xl btn-warmindo text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Struk</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (onNewTransaction) onNewTransaction();
              onClose();
            }}
            className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream text-espresso font-semibold text-sm hover:bg-cream-dark transition-colors whitespace-nowrap cursor-pointer"
          >
            {isFreshCheckout ? 'Transaksi Baru' : 'Tutup'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
