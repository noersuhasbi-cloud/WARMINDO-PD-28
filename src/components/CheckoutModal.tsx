import { useState } from 'react';
import { Banknote, QrCode, BookOpen, X, AlertCircle, Plus } from 'lucide-react';
import type { MenuItem, OrderItem, OrderType, PaymentMethod } from '../types';
import { calcCartTotals, formatRp } from '../utils/format';
import { ModalPortal } from './ModalPortal';

interface CheckoutModalProps {
  items: OrderItem[];
  orderType: OrderType;
  customerOrTable: string;
  discountType: 'rp' | 'percent';
  discountValue: number;
  hasActiveShift: boolean;
  isSubmitting?: boolean;
  quickMenus?: MenuItem[];
  onQuickAddMenu?: (menu: MenuItem) => void;
  onGoOpenShift: () => void;
  onClose: () => void;
  onConfirm: (data: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    customerOrTable: string;
    customerPhone: string;
    note: string;
  }) => void;
}

const QUICK_CASH_AMOUNTS = [10000, 20000, 50000, 100000];

export function CheckoutModal({
  items,
  orderType,
  customerOrTable: initialCustomer,
  discountType,
  discountValue,
  hasActiveShift,
  isSubmitting = false,
  quickMenus,
  onQuickAddMenu,
  onGoOpenShift,
  onClose,
  onConfirm,
}: CheckoutModalProps) {
  const { subtotal, discountAmount, total } = calcCartTotals(
    items,
    discountType,
    discountValue
  );
  const [method, setMethod] = useState<PaymentMethod>('tunai');
  const [cashInput, setCashInput] = useState<string>(String(total));
  const [customerName, setCustomerName] = useState<string>(initialCustomer);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string>('');

  const parsedCash = Number(cashInput.replace(/\D/g, '')) || 0;
  const changeAmount = parsedCash - total;

  const handleSubmit = () => {
    setError('');
    if (method === 'tunai' && parsedCash < total) {
      setError(`Uang diterima kurang ${formatRp(total - parsedCash)}.`);
      return;
    }
    if (method === 'kasbon' && !customerName.trim()) {
      setError('Wajib isi nama pelanggan untuk mencatat kasbon');
      document.getElementById('kasbon-name')?.focus();
      return;
    }
    onConfirm({
      paymentMethod: method,
      cashReceived: method === 'tunai' ? parsedCash : total,
      customerOrTable: customerName.trim(),
      customerPhone: customerPhone.trim(),
      note: note.trim(),
    });
  };

  const methods: {
    key: PaymentMethod;
    label: string;
    sub: string;
    icon: typeof Banknote;
    activeClass: string;
  }[] = [
    {
      key: 'tunai',
      label: 'Tunai',
      sub: 'Uang cash',
      icon: Banknote,
      activeClass: 'border-emerald-brand bg-emerald-brand/10 text-emerald-brand',
    },
    {
      key: 'qris',
      label: 'QRIS',
      sub: 'Scan / e-wallet',
      icon: QrCode,
      activeClass: 'border-blue-brand bg-blue-brand/10 text-blue-brand',
    },
    {
      key: 'kasbon',
      label: 'Kasbon',
      sub: 'Catat piutang',
      icon: BookOpen,
      activeClass: 'border-amber-brand bg-amber-brand/10 text-amber-brand',
    },
  ];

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

          <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
            <div>
              <h3 className="text-lg font-bold text-espresso">Pembayaran Pesanan</h3>
              <p className="text-xs text-espresso-muted mt-0.5">
                {items.reduce((s, i) => s + i.qty, 0)} item ·{' '}
                {orderType === 'dine_in' ? 'Makan di Tempat' : 'Bungkus'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pembayaran"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4 scrollbar-subtle">
          {!hasActiveShift && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-brand/30 bg-gold-soft px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs text-espresso min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-brand shrink-0" />
                <span>Shift belum dibuka. Transaksi tetap tercatat di laporan.</span>
              </div>
              <button
                type="button"
                onClick={onGoOpenShift}
                className="text-xs font-semibold text-crimson hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Buka Shift
              </button>
            </div>
          )}

          {/* Total Highlight */}
          <div className="rounded-xl bg-cream border border-hairline px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-espresso-muted">Total Tagihan</p>
              {discountAmount > 0 && (
                <p className="text-xs text-emerald-brand font-mono tabular-nums mt-0.5">
                  Subtotal {formatRp(subtotal)} − Diskon {formatRp(discountAmount)}
                </p>
              )}
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-crimson">
              {formatRp(total)}
            </p>
          </div>

          {quickMenus && quickMenus.length > 0 && onQuickAddMenu && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-espresso-muted">Tambah Cepat</p>
              <div className="flex flex-wrap gap-2">
                {quickMenus.slice(0, 3).map((menu) => (
                  <button
                    key={menu.id}
                    type="button"
                    disabled={!menu.isAvailable || isSubmitting}
                    onClick={() => {
                      const prevExact = method === 'tunai' && parsedCash === total;
                      onQuickAddMenu(menu);
                      if (prevExact) {
                        setCashInput(String(total + menu.sellPrice));
                      }
                      setError('');
                    }}
                    className="min-h-[38px] px-3 rounded-xl border border-gold bg-gold-soft hover:bg-gold/30 disabled:opacity-45 text-espresso text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-crimson shrink-0" />
                    <span className="truncate max-w-[140px]">{menu.name}</span>
                    <span className="font-mono tabular-nums text-[11px] text-espresso-muted">
                      {formatRp(menu.sellPrice)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Payment Methods */}
          <div>
            <p className="text-sm font-semibold text-espresso mb-2">Pilih Metode Bayar</p>
            <div className="grid grid-cols-3 gap-2">
              {methods.map((m) => {
                const Icon = m.icon;
                const active = method === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setMethod(m.key);
                      setError('');
                    }}
                    className={`min-h-[68px] rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1 transition-all duration-150 cursor-pointer ${
                      active
                        ? m.activeClass
                        : 'border-hairline bg-white text-espresso hover:border-espresso/30'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm font-semibold leading-none">{m.label}</span>
                    <span className="text-[11px] text-espresso-muted leading-none">{m.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Method-specific panel */}
          {method === 'tunai' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="cash-received" className="block text-sm font-semibold text-espresso mb-1.5">
                  Uang Diterima (Rp)
                </label>
                <input
                  id="cash-received"
                  type="text"
                  inputMode="numeric"
                  value={cashInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setCashInput(digits);
                    setError('');
                  }}
                  className="w-full min-h-[48px] rounded-xl border border-hairline bg-white px-4 font-mono text-lg font-bold tabular-nums text-espresso focus:border-crimson"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCashInput(String(total));
                    setError('');
                  }}
                  className="min-h-[38px] px-3 rounded-lg border border-crimson/40 bg-crimson-soft text-crimson-deep text-xs font-semibold hover:bg-crimson/15 transition-colors cursor-pointer"
                >
                  Uang Pas
                </button>
                {QUICK_CASH_AMOUNTS.filter((v) => v >= total || v >= 20000).map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setCashInput(String(amt));
                      setError('');
                    }}
                    className="min-h-[38px] px-3 rounded-lg border border-hairline bg-cream text-espresso text-xs font-mono font-semibold tabular-nums hover:border-espresso/40 transition-colors cursor-pointer"
                  >
                    {formatRp(amt)}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-hairline bg-cream/60 px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-medium text-espresso-muted">
                  {changeAmount >= 0 ? 'Kembalian' : 'Kurang Bayar'}
                </span>
                <span
                  className={`font-mono text-lg font-bold tabular-nums ${
                    changeAmount >= 0 ? 'text-emerald-brand' : 'text-crimson'
                  }`}
                >
                  {formatRp(Math.abs(changeAmount))}
                </span>
              </div>
            </div>
          )}

          {method === 'qris' && (
            <div className="rounded-xl border border-blue-brand/25 bg-blue-brand/5 p-4 text-sm text-espresso space-y-1">
              <p className="font-semibold text-blue-brand">Pembayaran QRIS / Transfer</p>
              <p className="text-xs text-espresso-muted leading-relaxed">
                Pastikan pelanggan sudah menyelesaikan scan QRIS sebesar{' '}
                <span className="font-mono font-semibold text-espresso tabular-nums">
                  {formatRp(total)}
                </span>{' '}
                dan notifikasi pembayaran masuk sebelum menekan konfirmasi.
              </p>
            </div>
          )}

          {method === 'kasbon' && (
            <div className="space-y-3 rounded-xl border border-amber-brand/30 bg-gold-soft/70 p-4">
              <p className="text-xs text-espresso-muted leading-relaxed">
                Transaksi dicatat sebagai omzet hari ini, dan otomatis masuk buku piutang di menu{' '}
                <strong className="text-espresso">Kas &amp; Shift</strong> sampai pelanggan melunasi.
              </p>
              <div>
                <label htmlFor="kasbon-name" className="block text-sm font-semibold text-espresso mb-1">
                  Nama Pelanggan <span className="text-crimson">*</span>
                </label>
                <input
                  id="kasbon-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setError('');
                  }}
                  placeholder="Contoh: Bang Rudi / Kos Belakang"
                  className={`w-full min-h-[44px] rounded-xl border bg-white px-3.5 text-sm text-espresso focus:border-amber-brand ${
                    !customerName.trim() ? 'border-crimson/60' : 'border-hairline'
                  }`}
                />
                {!customerName.trim() && (
                  <p className="text-xs font-semibold text-crimson mt-1">
                    Wajib isi nama pelanggan untuk mencatat kasbon
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="kasbon-phone" className="block text-sm font-semibold text-espresso mb-1">
                  No. WA (Opsional)
                </label>
                <input
                  id="kasbon-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="08xx-xxxx-xxxx"
                  className="w-full min-h-[44px] rounded-xl border border-hairline bg-white px-3.5 text-sm font-mono text-espresso focus:border-amber-brand"
                />
              </div>
            </div>
          )}

          {/* Customer / Table for Tunai & QRIS */}
          {method !== 'kasbon' && (
            <div>
              <label htmlFor="checkout-customer" className="block text-sm font-semibold text-espresso mb-1">
                Nama / Nomor Meja (Opsional)
              </label>
              <input
                id="checkout-customer"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Contoh: Meja 4 / Mas Andi"
                className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3.5 text-sm text-espresso focus:border-crimson focus:bg-white"
              />
            </div>
          )}

          <div>
            <label htmlFor="checkout-note" className="block text-sm font-semibold text-espresso mb-1">
              {method === 'kasbon' ? 'Catatan Jatuh Tempo (Opsional)' : 'Catatan Transaksi (Opsional)'}
            </label>
            <input
              id="checkout-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                method === 'kasbon'
                  ? 'Misal: Bayar gajian tanggal 1 / besok sore'
                  : 'Catatan tambahan pada struk'
              }
              className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/40 px-3.5 text-sm text-espresso focus:border-crimson focus:bg-white"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-sm font-semibold text-crimson bg-crimson-soft border border-crimson/25 rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}
        </div>

          <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center gap-3 shadow-[0_-4px_12px_-6px_rgba(43,12,16,0.08)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[46px] px-4 rounded-xl border border-hairline bg-cream text-espresso font-semibold text-sm hover:bg-cream-dark disabled:opacity-50 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className={`flex-1 min-h-[46px] px-5 rounded-xl active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm transition-all duration-150 cursor-pointer shadow-sm ${
                method === 'kasbon'
                  ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700'
                  : 'btn-warmindo'
              }`}
            >
              {isSubmitting
                ? 'Menyimpan...'
                : method === 'kasbon'
                  ? `Simpan Kasbon • ${formatRp(total)}`
                  : `Bayar Sekarang • ${formatRp(total)}`}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
