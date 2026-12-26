import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  BookmarkPlus,
  BookOpen,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { MenuItem, OrderItem, OrderType, PaymentMethod } from '../types';
import { calcCartTotals, formatRp, getLineUnitPrice } from '../utils/format';
import { ModalPortal } from './ModalPortal';

interface MobileCartCheckoutDrawerProps {
  items: OrderItem[];
  orderType: OrderType;
  customerOrTable: string;
  discountType: 'rp' | 'percent';
  discountValue: number;
  editingBillCode?: string | null;
  hasActiveShift: boolean;
  isSubmitting?: boolean;
  tableShortcuts?: string[];
  quickMenus?: MenuItem[];
  onChangeOrderType: (t: OrderType) => void;
  onChangeCustomer: (v: string) => void;
  onChangeDiscountType: (t: 'rp' | 'percent') => void;
  onChangeDiscountValue: (v: number) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onRemoveLine: (lineId: string) => void;
  onQuickAddMenu?: (menu: MenuItem) => void;
  onClearCart: () => void;
  onSaveOpenBill: () => void;
  onGoOpenShift: () => void;
  onClose: () => void;
  onConfirmPayment: (data: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    customerOrTable: string;
    customerPhone: string;
    note: string;
  }) => void;
}

const QUICK_CASH_AMOUNTS = [20000, 50000, 100000];

export function MobileCartCheckoutDrawer({
  items,
  orderType,
  customerOrTable,
  discountType,
  discountValue,
  editingBillCode,
  hasActiveShift,
  isSubmitting = false,
  tableShortcuts,
  quickMenus,
  onChangeOrderType,
  onChangeCustomer,
  onChangeDiscountType,
  onChangeDiscountValue,
  onUpdateQty,
  onRemoveLine,
  onQuickAddMenu,
  onClearCart,
  onSaveOpenBill,
  onGoOpenShift,
  onClose,
  onConfirmPayment,
}: MobileCartCheckoutDrawerProps) {
  const { subtotal, totalHpp, discountAmount, total } = calcCartTotals(
    items,
    discountType,
    discountValue
  );
  const estProfit = total - totalHpp;
  const totalQty = items.reduce((s, i) => s + i.qty, 0);

  const [method, setMethod] = useState<PaymentMethod>('tunai');
  const [cashInput, setCashInput] = useState<string>(String(total));
  const [cashTouched, setCashTouched] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  // Keep default cash amount synced with cart total until user manually edits cash input
  useEffect(() => {
    if (!cashTouched) {
      setCashInput(String(total));
    }
  }, [total, cashTouched]);

  const parsedCash = Number(cashInput.replace(/\D/g, '')) || 0;
  const changeAmount = parsedCash - total;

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
      sub: 'Non-tunai',
      icon: QrCode,
      activeClass: 'border-blue-brand bg-blue-brand/10 text-blue-brand',
    },
    {
      key: 'kasbon',
      label: 'Kasbon',
      sub: 'Hutang',
      icon: BookOpen,
      activeClass: 'border-amber-brand bg-amber-brand/10 text-amber-brand',
    },
  ];

  const handlePayNow = () => {
    setError('');
    if (items.length === 0) return;
    if (method === 'tunai' && parsedCash < total) {
      setError(`Uang diterima kurang ${formatRp(total - parsedCash)}.`);
      return;
    }
    if (method === 'kasbon' && !customerOrTable.trim()) {
      setError('Wajib isi nama pelanggan untuk mencatat kasbon');
      const el = document.getElementById('mobile-kasbon-name');
      el?.focus();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    onConfirmPayment({
      paymentMethod: method,
      cashReceived: method === 'tunai' ? parsedCash : total,
      customerOrTable: customerOrTable.trim(),
      customerPhone: customerPhone.trim(),
      note: note.trim(),
    });
  };

  return (
    <ModalPortal>
      <div
        className="md:hidden fixed inset-0 z-[70] flex flex-col justify-end bg-espresso/55 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full max-h-[90dvh] rounded-t-3xl overflow-hidden bg-white shadow-2xl animate-sheet-up flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drag handle */}
          <div className="w-10 h-1.5 bg-hairline rounded-full mx-auto mt-2.5 shrink-0" />

          {/* Header (shrink-0) */}
          <div className="shrink-0 px-4 py-3 border-b border-hairline flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-espresso truncate">
                  {editingBillCode ? `Edit ${editingBillCode}` : 'Keranjang & Bayar'}
                </h2>
                {totalQty > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-gold-soft border border-gold text-[11px] font-mono font-bold tabular-nums text-espresso shrink-0">
                    {totalQty} item
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={onClearCart}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-crimson hover:bg-crimson-soft transition-colors whitespace-nowrap cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup keranjang"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Body (flex-1 overflow-y-auto overscroll-contain) */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-4 scrollbar-subtle">
            {!hasActiveShift && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-brand/30 bg-gold-soft px-3 py-2">
                <div className="flex items-center gap-2 text-xs text-espresso min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-brand shrink-0" />
                  <span className="leading-snug">Shift belum dibuka. Transaksi tetap tercatat.</span>
                </div>
                <button
                  type="button"
                  onClick={onGoOpenShift}
                  className="text-xs font-bold text-crimson hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buka Shift
                </button>
              </div>
            )}

            {/* Order type & customer */}
            <div className="rounded-2xl border border-hairline bg-cream/60 p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-cream-dark rounded-xl">
                <button
                  type="button"
                  onClick={() => onChangeOrderType('dine_in')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    orderType === 'dine_in'
                      ? 'bg-white text-crimson shadow-sm'
                      : 'text-espresso-muted hover:text-espresso'
                  }`}
                >
                  Makan di Tempat
                </button>
                <button
                  type="button"
                  onClick={() => onChangeOrderType('takeaway')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    orderType === 'takeaway'
                      ? 'bg-white text-crimson shadow-sm'
                      : 'text-espresso-muted hover:text-espresso'
                  }`}
                >
                  Bungkus
                </button>
              </div>

              <div>
                <label htmlFor="mobile-cart-customer" className="block text-xs font-semibold text-espresso mb-1">
                  Nama Pelanggan / No. Meja{' '}
                  {method === 'kasbon' ? (
                    <span className="text-crimson font-bold">* (Wajib untuk Kasbon)</span>
                  ) : (
                    <span className="text-espresso-muted font-normal">(Opsional)</span>
                  )}
                </label>
                <input
                  id="mobile-cart-customer"
                  type="text"
                  value={customerOrTable}
                  onChange={(e) => {
                    onChangeCustomer(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    method === 'kasbon'
                      ? 'Contoh: Bang Rudi / Kos Belakang'
                      : 'Contoh: Meja 3 / Mas Andi'
                  }
                  className={`w-full min-h-[42px] rounded-xl border bg-white px-3 text-sm text-espresso placeholder:text-espresso-muted/60 focus:border-crimson transition-colors ${
                    method === 'kasbon' && !customerOrTable.trim()
                      ? 'border-amber-brand'
                      : 'border-hairline'
                  }`}
                />
              </div>

              {orderType === 'dine_in' && tableShortcuts && tableShortcuts.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {tableShortcuts.map((label) => {
                    const selected = customerOrTable.trim().toLowerCase() === label.toLowerCase();
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          onChangeCustomer(label);
                          if (error) setError('');
                        }}
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-crimson text-white border-crimson'
                            : 'bg-white text-espresso-muted border-hairline hover:text-espresso'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Items list */}
            {items.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-cream-dark flex items-center justify-center text-espresso-muted mb-2.5">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-espresso">Keranjang masih kosong</p>
                <p className="text-xs text-espresso-muted mt-1">
                  Ketuk menu untuk mulai mencatat pesanan.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-hairline bg-white divide-y divide-hairline overflow-hidden">
                {items.map((item) => {
                  const unit = getLineUnitPrice(item);
                  const lineTotal = unit * item.qty;
                  return (
                    <div key={item.lineId} className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-espresso leading-snug">{item.name}</p>
                          {(item.modifierLabel || item.note) && (
                            <p className="text-xs text-espresso-muted mt-0.5 leading-snug">
                              {[item.modifierLabel, item.note].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <p className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                            {formatRp(unit)} / porsi
                          </p>
                        </div>
                        <p className="text-sm font-extrabold font-mono tabular-nums text-espresso shrink-0">
                          {formatRp(lineTotal)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <div className="inline-flex items-center border border-hairline rounded-xl bg-cream/60 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.lineId, -1)}
                            aria-label={`Kurangi ${item.name}`}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center text-espresso hover:bg-cream-dark cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-bold tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.lineId, 1)}
                            aria-label={`Tambah ${item.name}`}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center text-espresso hover:bg-cream-dark cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveLine(item.lineId)}
                          aria-label={`Hapus ${item.name}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick add menus */}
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
                        onQuickAddMenu(menu);
                        setError('');
                      }}
                      className="min-h-[36px] px-3 rounded-xl border border-gold bg-gold-soft hover:bg-gold/30 disabled:opacity-45 text-espresso text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-crimson shrink-0" />
                      <span className="truncate max-w-[130px]">{menu.name}</span>
                      <span className="font-mono tabular-nums text-[11px] text-espresso-muted">
                        {formatRp(menu.sellPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Discount & Summary */}
            <div className="rounded-2xl border border-hairline bg-cream/60 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-espresso-muted shrink-0">Diskon</span>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-hairline bg-white p-0.5">
                    {(['rp', 'percent'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onChangeDiscountType(t)}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          discountType === t
                            ? 'bg-crimson text-white'
                            : 'text-espresso-muted hover:text-espresso'
                        }`}
                      >
                        {t === 'rp' ? 'Rp' : '%'}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={discountValue === 0 ? '' : String(discountValue)}
                    onChange={(e) => {
                      const digits = Number(e.target.value.replace(/\D/g, '')) || 0;
                      onChangeDiscountValue(discountType === 'percent' ? Math.min(100, digits) : digits);
                    }}
                    placeholder="0"
                    aria-label="Nominal diskon"
                    className="w-24 min-h-[36px] rounded-lg border border-hairline bg-white px-2.5 text-right font-mono text-xs font-semibold tabular-nums text-espresso focus:border-crimson"
                  />
                </div>
              </div>

              <div className="space-y-1 text-xs pt-1">
                <div className="flex justify-between text-espresso-muted">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatRp(subtotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-brand">
                    <span>Diskon</span>
                    <span className="font-mono tabular-nums">-{formatRp(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-espresso-muted">
                  <span>Estimasi HPP · Laba Kotor</span>
                  <span className="font-mono tabular-nums">
                    {formatRp(totalHpp)} ·{' '}
                    <span className={estProfit >= 0 ? 'text-emerald-brand font-semibold' : 'text-crimson font-semibold'}>
                      {formatRp(estProfit)}
                    </span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-hairline">
                  <span className="text-sm font-bold text-espresso">Total Tagihan</span>
                  <span className="text-xl font-extrabold font-mono tabular-nums text-crimson">
                    {formatRp(total)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-3">
              <p className="text-sm font-bold text-espresso">Metode Pembayaran</p>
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
                      className={`min-h-[66px] rounded-xl border p-2 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                        active
                          ? m.activeClass
                          : 'border-hairline bg-white text-espresso hover:border-espresso/30'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="text-xs font-bold leading-none">{m.label}</span>
                      <span className="text-[10.5px] text-espresso-muted leading-none">{m.sub}</span>
                    </button>
                  );
                })}
              </div>

              {method === 'tunai' && (
                <div className="space-y-2.5 rounded-2xl border border-hairline bg-white p-3.5">
                  <div>
                    <label htmlFor="mobile-cash-received" className="block text-xs font-semibold text-espresso mb-1">
                      Uang Diterima (Rp)
                    </label>
                    <input
                      id="mobile-cash-received"
                      type="text"
                      inputMode="numeric"
                      value={cashInput}
                      onChange={(e) => {
                        setCashTouched(true);
                        setCashInput(e.target.value.replace(/\D/g, ''));
                        setError('');
                      }}
                      className="w-full min-h-[46px] rounded-xl border border-hairline bg-cream/30 px-3.5 font-mono text-lg font-bold tabular-nums text-espresso focus:border-crimson focus:bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCashTouched(false);
                        setCashInput(String(total));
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
                          setCashInput(String(amt));
                          setError('');
                        }}
                        className="min-h-[36px] px-3 rounded-lg border border-hairline bg-cream text-espresso text-xs font-mono font-semibold tabular-nums cursor-pointer"
                      >
                        {formatRp(amt)}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-xl border border-hairline bg-cream/60 px-3.5 py-2.5 flex items-center justify-between">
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
              )}

              {method === 'qris' && (
                <div className="rounded-2xl border border-blue-brand/25 bg-blue-brand/5 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-blue-brand">Konfirmasi Pembayaran QRIS</p>
                  <p className="text-xs text-espresso-muted leading-relaxed">
                    Pastikan pelanggan telah membayar sebesar{' '}
                    <strong className="font-mono text-espresso tabular-nums">{formatRp(total)}</strong>{' '}
                    melalui scan QRIS sebelum menekan Bayar Sekarang.
                  </p>
                </div>
              )}

              {method === 'kasbon' && (
                <div className="space-y-2.5 rounded-2xl border border-amber-brand/40 bg-gold-soft/80 p-3.5">
                  <p className="text-xs text-espresso leading-relaxed">
                    Transaksi disimpan sebagai <strong>KASBON - Belum Lunas</strong> (tidak masuk laci tunai sampai dilunasi) dan otomatis menambah rekap piutang di <strong>Shift</strong>, <strong>Bill</strong>, &amp; <strong>Keuangan</strong>.
                  </p>
                  <div>
                    <label htmlFor="mobile-kasbon-name" className="block text-xs font-bold text-espresso mb-1">
                      Nama Pelanggan <span className="text-crimson">*</span>
                    </label>
                    <input
                      id="mobile-kasbon-name"
                      type="text"
                      value={customerOrTable}
                      onChange={(e) => {
                        onChangeCustomer(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Contoh: Bang Rudi / Kos Belakang"
                      className={`w-full min-h-[42px] rounded-xl border bg-white px-3 text-sm text-espresso focus:border-amber-brand ${
                        !customerOrTable.trim() ? 'border-crimson/60' : 'border-hairline'
                      }`}
                    />
                    {!customerOrTable.trim() && (
                      <p className="text-[11px] font-semibold text-crimson mt-1">
                        Wajib isi nama pelanggan untuk mencatat kasbon
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="mobile-kasbon-phone" className="block text-xs font-semibold text-espresso mb-1">
                      No. WA (Opsional)
                    </label>
                    <input
                      id="mobile-kasbon-phone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08xx-xxxx-xxxx"
                      className="w-full min-h-[42px] rounded-xl border border-hairline bg-white px-3 text-sm font-mono text-espresso focus:border-amber-brand"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="mobile-checkout-note" className="block text-xs font-semibold text-espresso mb-1">
                  {method === 'kasbon' ? 'Catatan Jatuh Tempo (Opsional)' : 'Catatan / Referensi (Opsional)'}
                </label>
                <input
                  id="mobile-checkout-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    method === 'qris'
                      ? 'Misal: Ref QRIS / nama pengirim'
                      : method === 'kasbon'
                        ? 'Misal: Bayar gajian tanggal 1 / besok sore'
                        : 'Catatan tambahan pada struk'
                  }
                  className="w-full min-h-[42px] rounded-xl border border-hairline bg-cream/40 px-3 text-sm text-espresso focus:border-crimson focus:bg-white"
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
          </div>

          {/* Sticky Footer (shrink-0) */}
          <div className="shrink-0 z-[70] bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] grid grid-cols-12 gap-2 shadow-[0_-4px_12px_-6px_rgba(43,12,16,0.08)]">
            <button
              type="button"
              disabled={items.length === 0 || isSubmitting}
              onClick={onSaveOpenBill}
              className="col-span-4 min-h-[46px] px-2 rounded-xl border border-amber-brand/45 bg-gold-soft text-amber-brand hover:bg-amber-brand/15 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4 shrink-0" />
              <span className="truncate">{isSubmitting ? '...' : 'Open Bill'}</span>
            </button>
            <button
              type="button"
              disabled={items.length === 0 || isSubmitting}
              onClick={handlePayNow}
              className={`col-span-8 min-h-[46px] px-3 rounded-xl active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer transition-colors ${
                method === 'kasbon'
                  ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700'
                  : 'btn-warmindo'
              }`}
            >
              {method === 'kasbon' ? (
                <BookOpen className="w-4 h-4 shrink-0" />
              ) : (
                <CreditCard className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {isSubmitting
                  ? 'Menyimpan...'
                  : method === 'kasbon'
                    ? `Simpan Kasbon • ${formatRp(total)}`
                    : `Bayar Sekarang • ${formatRp(total)}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
