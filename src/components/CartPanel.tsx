import { Minus, Plus, Trash2, BookmarkPlus, CreditCard, ShoppingBag, X } from 'lucide-react';
import type { OrderItem, OrderType } from '../types';
import { calcCartTotals, formatRp, getLineUnitPrice } from '../utils/format';

interface CartPanelProps {
  items: OrderItem[];
  orderType: OrderType;
  customerOrTable: string;
  discountType: 'rp' | 'percent';
  discountValue: number;
  editingBillCode?: string | null;
  isSubmitting?: boolean;
  onChangeOrderType: (t: OrderType) => void;
  onChangeCustomer: (v: string) => void;
  onChangeDiscountType: (t: 'rp' | 'percent') => void;
  onChangeDiscountValue: (v: number) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onRemoveLine: (lineId: string) => void;
  onClearCart: () => void;
  onSaveOpenBill: () => void;
  onOpenCheckout: () => void;
  onCloseMobileSheet?: () => void;
  tableShortcuts?: string[];
}

export function CartPanel({
  items,
  orderType,
  customerOrTable,
  discountType,
  discountValue,
  editingBillCode,
  isSubmitting = false,
  onChangeOrderType,
  onChangeCustomer,
  onChangeDiscountType,
  onChangeDiscountValue,
  onUpdateQty,
  onRemoveLine,
  onClearCart,
  onSaveOpenBill,
  onOpenCheckout,
  onCloseMobileSheet,
  tableShortcuts,
}: CartPanelProps) {
  const { subtotal, totalHpp, discountAmount, total } = calcCartTotals(
    items,
    discountType,
    discountValue
  );
  const estProfit = total - totalHpp;
  const totalQty = items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-espresso truncate">
              {editingBillCode ? `Edit ${editingBillCode}` : 'Keranjang Pesanan'}
            </h2>
            {totalQty > 0 && (
              <span className="text-xs font-mono tabular-nums text-espresso-muted">
                · {totalQty} item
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
          {onCloseMobileSheet && (
            <button
              type="button"
              onClick={onCloseMobileSheet}
              aria-label="Tutup keranjang"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Order meta */}
      <div className="px-4 py-3 border-b border-hairline bg-cream/60 space-y-2.5 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 bg-cream-dark rounded-xl">
          <button
            type="button"
            onClick={() => onChangeOrderType('dine_in')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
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
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
              orderType === 'takeaway'
                ? 'bg-white text-crimson shadow-sm'
                : 'text-espresso-muted hover:text-espresso'
            }`}
          >
            Bungkus
          </button>
        </div>
        <input
          type="text"
          value={customerOrTable}
          onChange={(e) => onChangeCustomer(e.target.value)}
          placeholder="Nama pelanggan / No. meja (cth: Meja 3)"
          className="w-full min-h-[40px] rounded-xl border border-hairline bg-white px-3 text-sm text-espresso placeholder:text-espresso-muted/60 focus:border-crimson transition-colors"
        />
        {orderType === 'dine_in' && tableShortcuts && tableShortcuts.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {tableShortcuts.map((label) => {
              const selected = customerOrTable.trim().toLowerCase() === label.toLowerCase();
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => onChangeCustomer(label)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-crimson text-white border-crimson'
                      : 'bg-white text-espresso-muted border-hairline hover:border-espresso/40 hover:text-espresso'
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
      <div className="flex-1 overflow-y-auto px-4 py-3 scrollbar-subtle">
        {items.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="w-12 h-12 rounded-2xl bg-cream-dark flex items-center justify-center text-espresso-muted mb-3">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-espresso">Keranjang masih kosong</p>
            <p className="text-xs text-espresso-muted mt-1 max-w-[220px] leading-relaxed">
              Ketuk menu di sebelah kiri untuk menambahkan pesanan pelanggan.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {items.map((item) => {
              const unit = getLineUnitPrice(item);
              const lineTotal = unit * item.qty;
              return (
                <div key={item.lineId} className="py-3 first:pt-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-espresso leading-snug">
                        {item.name}
                      </p>
                      {(item.modifierLabel || item.note) && (
                        <p className="text-xs text-espresso-muted mt-0.5 leading-snug">
                          {[item.modifierLabel, item.note].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <p className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                        {formatRp(unit)} / porsi
                      </p>
                    </div>
                    <p className="text-sm font-bold font-mono tabular-nums text-espresso shrink-0">
                      {formatRp(lineTotal)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <div className="inline-flex items-center border border-hairline rounded-lg bg-cream/60 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.lineId, -1)}
                        aria-label={`Kurangi ${item.name}`}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center text-espresso hover:bg-cream-dark transition-colors cursor-pointer"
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
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center text-espresso hover:bg-cream-dark transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveLine(item.lineId)}
                      aria-label={`Hapus ${item.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer summary & actions */}
      <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-hairline bg-cream/70 space-y-3 shrink-0">
        {/* Discount row */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-espresso-muted shrink-0">Diskon</span>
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
              className="w-24 min-h-[34px] rounded-lg border border-hairline bg-white px-2.5 text-right font-mono text-xs font-semibold tabular-nums text-espresso focus:border-crimson"
            />
          </div>
        </div>

        {/* Totals */}
        <div className="space-y-1 text-xs">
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
          <div className="flex items-baseline justify-between pt-1.5 border-t border-hairline">
            <span className="text-sm font-bold text-espresso">Total Tagihan</span>
            <span className="text-xl font-extrabold font-mono tabular-nums text-crimson">
              {formatRp(total)}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-5 gap-2">
          <button
            type="button"
            disabled={items.length === 0 || isSubmitting}
            onClick={onSaveOpenBill}
            className="col-span-2 min-h-[46px] px-2.5 rounded-xl border border-amber-brand/40 bg-gold-soft text-amber-brand hover:bg-amber-brand/15 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4 shrink-0" />
            <span>{isSubmitting ? 'Menyimpan...' : 'Open Bill'}</span>
          </button>
          <button
            type="button"
            disabled={items.length === 0 || isSubmitting}
            onClick={onOpenCheckout}
            className="col-span-3 min-h-[46px] px-3 rounded-xl bg-crimson hover:bg-crimson-deep active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all duration-150 whitespace-nowrap cursor-pointer"
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Bayar Sekarang</span>
          </button>
        </div>
      </div>
    </div>
  );
}
