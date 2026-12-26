import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  UtensilsCrossed,
  ChevronRight,
  SlidersHorizontal,
  Star,
  Loader2,
} from 'lucide-react';
import { CATEGORY_IMAGES, MENU_CATEGORIES } from '../data/seed';
import { BauhausPatternSvg } from './BauhausPattern';
import { useWarkop } from '../store/useWarkopStore';
import type {
  MenuCategory,
  MenuItem,
  OpenBill,
  OrderItem,
  OrderType,
  PaymentMethod,
  Transaction,
} from '../types';
import { calcCartTotals, formatRp, generateId } from '../utils/format';
import { CartPanel } from './CartPanel';
import { CheckoutModal } from './CheckoutModal';
import { ModifierModal } from './ModifierModal';
import { ReceiptModal } from './ReceiptModal';

interface KasirViewProps {
  cart: OrderItem[];
  setCart: React.Dispatch<React.SetStateAction<OrderItem[]>>;
  orderType: OrderType;
  setOrderType: (t: OrderType) => void;
  customerOrTable: string;
  setCustomerOrTable: (v: string) => void;
  discountType: 'rp' | 'percent';
  setDiscountType: (t: 'rp' | 'percent') => void;
  discountValue: number;
  setDiscountValue: (v: number) => void;
  editingBill: OpenBill | null;
  onClearEditingBill: () => void;
  onGoToShift: () => void;
}

export function KasirView({
  cart,
  setCart,
  orderType,
  setOrderType,
  customerOrTable,
  setCustomerOrTable,
  discountType,
  setDiscountType,
  discountValue,
  setDiscountValue,
  editingBill,
  onClearEditingBill,
  onGoToShift,
}: KasirViewProps) {
  const {
    state,
    activeShift,
    isLoading,
    isSubmitting,
    completeCheckout,
    saveOpenBill,
    updateSettings,
    pushToast,
  } = useWarkop();

  const [category, setCategory] = useState<'Favorit' | 'Semua' | MenuCategory>('Semua');
  const [search, setSearch] = useState('');
  const [modifierTarget, setModifierTarget] = useState<MenuItem | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const categoryList = useMemo(() => {
    const custom = state.settings.menuCategories;
    return custom && custom.length > 0 ? custom : [...MENU_CATEGORIES];
  }, [state.settings.menuCategories]);

  const tableShortcuts = useMemo(() => {
    const indoor = Math.max(0, Math.min(50, state.settings.indoorTableCount ?? 15));
    const outdoor = Math.max(0, Math.min(50, state.settings.outdoorTableCount ?? 5));
    const list: string[] = [];
    for (let i = 1; i <= indoor; i += 1) list.push(`Meja ${i}`);
    for (let i = 1; i <= outdoor; i += 1) list.push(`Luar ${i}`);
    return list;
  }, [state.settings.indoorTableCount, state.settings.outdoorTableCount]);

  const quickMenus = useMemo(() => {
    const ids = state.settings.quickCheckoutMenuIds ?? [];
    return ids
      .map((id) => state.menu.find((m) => m.id === id && m.isAvailable))
      .filter((m): m is MenuItem => Boolean(m))
      .slice(0, 3);
  }, [state.settings.quickCheckoutMenuIds, state.menu]);

  const activeCategory =
    category === 'Semua' || category === 'Favorit' || categoryList.includes(category)
      ? category
      : 'Semua';

  const favoriteCount = useMemo(
    () => state.menu.filter((m) => m.isBestSeller).length,
    [state.menu]
  );

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.menu.filter((item) => {
      if (activeCategory === 'Favorit' && !item.isBestSeller) return false;
      if (activeCategory !== 'Semua' && activeCategory !== 'Favorit' && item.category !== activeCategory) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [state.menu, activeCategory, search]);

  const { total } = calcCartTotals(cart, discountType, discountValue);
  const totalQty = cart.reduce((s, i) => s + i.qty, 0);

  const qtyByMenuId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of cart) {
      map[line.menuId] = (map[line.menuId] ?? 0) + line.qty;
    }
    return map;
  }, [cart]);

  const addDirectItem = (item: MenuItem) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (l) => l.menuId === item.id && !l.modifierLabel && !l.note
      );
      if (idx >= 0) {
        return prev.map((l, i) => {
          if (i !== idx) return l;
          const nextQty = l.qty + 1;
          const unitHpp = l.baseHpp + l.modifierHpp;
          return {
            ...l,
            qty: nextQty,
            unitPriceSnapshot: l.basePrice + l.modifierPrice,
            unitHppSnapshot: unitHpp,
            totalHppSnapshot: unitHpp * nextQty,
          };
        });
      }
      return [
        ...prev,
        {
          lineId: generateId('line'),
          menuId: item.id,
          name: item.name,
          category: item.category,
          qty: 1,
          basePrice: item.sellPrice,
          baseHpp: item.hpp,
          modifierLabel: '',
          modifierPrice: 0,
          modifierHpp: 0,
          unitPriceSnapshot: item.sellPrice,
          unitHppSnapshot: item.hpp,
          totalHppSnapshot: item.hpp,
          note: '',
        },
      ];
    });
    pushToast('Masuk keranjang', 'success', item.name);
  };

  const decrementMenuItem = (menuId: string) => {
    setCart((prev) => {
      // Prefer decrementing the plain (no-modifier) line first; otherwise last matching line
      let targetIdx = prev.findIndex((l) => l.menuId === menuId && !l.modifierLabel && !l.note);
      if (targetIdx < 0) {
        for (let i = prev.length - 1; i >= 0; i -= 1) {
          if (prev[i].menuId === menuId) {
            targetIdx = i;
            break;
          }
        }
      }
      if (targetIdx < 0) return prev;
      return prev
        .map((l, idx) => {
          if (idx !== targetIdx) return l;
          const nextQty = l.qty - 1;
          const unitHpp = l.baseHpp + l.modifierHpp;
          return {
            ...l,
            qty: nextQty,
            unitPriceSnapshot: l.basePrice + l.modifierPrice,
            unitHppSnapshot: unitHpp,
            totalHppSnapshot: unitHpp * Math.max(0, nextQty),
          };
        })
        .filter((l) => l.qty > 0);
    });
  };

  const handleTapMenu = (item: MenuItem) => {
    if (!item.isAvailable) {
      pushToast('Stok habis', 'warning', `${item.name} sedang dinonaktifkan.`);
      return;
    }
    if (
      item.modifierType === 'mie' ||
      item.modifierType === 'roti' ||
      item.modifierType === 'minuman'
    ) {
      setModifierTarget(item);
      return;
    }
    addDirectItem(item);
  };

  const handleAddModifierItem = (orderItem: OrderItem) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (l) =>
          l.menuId === orderItem.menuId &&
          l.modifierLabel === orderItem.modifierLabel &&
          l.note === orderItem.note
      );
      if (idx >= 0) {
        return prev.map((l, i) => {
          if (i !== idx) return l;
          const nextQty = l.qty + orderItem.qty;
          const unitHpp = l.baseHpp + l.modifierHpp;
          return {
            ...l,
            qty: nextQty,
            unitPriceSnapshot: l.basePrice + l.modifierPrice,
            unitHppSnapshot: unitHpp,
            totalHppSnapshot: unitHpp * nextQty,
          };
        });
      }
      return [...prev, orderItem];
    });
    setModifierTarget(null);
    pushToast(
      'Masuk keranjang',
      'success',
      orderItem.modifierLabel ? `${orderItem.name} (${orderItem.modifierLabel})` : orderItem.name
    );
  };

  const handleUpdateQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.lineId !== lineId) return l;
          const nextQty = l.qty + delta;
          const unitHpp = l.baseHpp + l.modifierHpp;
          return {
            ...l,
            qty: nextQty,
            unitPriceSnapshot: l.basePrice + l.modifierPrice,
            unitHppSnapshot: unitHpp,
            totalHppSnapshot: unitHpp * Math.max(0, nextQty),
          };
        })
        .filter((l) => l.qty > 0)
    );
  };

  const handleRemoveLine = (lineId: string) => {
    setCart((prev) => prev.filter((l) => l.lineId !== lineId));
  };

  const resetCart = () => {
    setCart([]);
    setCustomerOrTable('');
    setDiscountType('rp');
    setDiscountValue(0);
    setOrderType('dine_in');
    onClearEditingBill();
    setShowMobileCart(false);
  };

  const handleSaveOpenBill = async () => {
    if (cart.length === 0 || isSubmitting) return;
    const saved = await saveOpenBill({
      existingBillId: editingBill?.id ?? null,
      tableOrName: customerOrTable,
      orderType,
      items: cart,
      discountType,
      discountValue,
      note: editingBill?.note ?? '',
    });
    if (saved) resetCart();
  };

  const handleConfirmCheckout = async (data: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    customerOrTable: string;
    customerPhone: string;
    note: string;
  }) => {
    if (isSubmitting) return;
    const tx = await completeCheckout({
      items: cart,
      orderType,
      customerOrTable: data.customerOrTable,
      customerPhone: data.customerPhone,
      discountType,
      discountValue,
      paymentMethod: data.paymentMethod,
      cashReceived: data.cashReceived,
      note: data.note,
      sourceOpenBillId: editingBill?.id ?? null,
    });
    if (tx) {
      setShowCheckout(false);
      setShowMobileCart(false);
      setReceiptTx(tx);
      resetCart();
    }
  };

  return (
    <div className="flex flex-col md:flex-row md:h-screen md:overflow-hidden">
      {/* Left: Catalog (65% on desktop) */}
      <section className="flex-1 md:w-[65%] flex flex-col md:h-full md:overflow-hidden min-w-0">
        {/* Search & Category toolbar with Warmindo Bauhaus Accent */}
        <div className="sticky top-0 z-20 relative overflow-hidden bg-warmindo-banner/85 backdrop-blur-md border-b border-hairline px-4 md:px-6 pt-3.5 pb-3 space-y-2.5 shrink-0 shadow-xs">
          <BauhausPatternSvg
            opacityClass="opacity-[0.18]"
            className="absolute inset-0 w-full h-full"
          />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-extrabold text-espresso tracking-tight truncate">
                Kasir Warkop PD 28
              </h1>
              <p className="text-xs text-espresso/80 font-medium truncate">
                {activeShift
                  ? `Shift aktif: ${activeShift.cashierName} · ${filteredMenu.length} menu tampil`
                  : `Shift belum dibuka · ${filteredMenu.length} menu siap dijual`}
              </p>
            </div>
            {!activeShift && (
              <button
                type="button"
                onClick={onGoToShift}
                className="min-h-[38px] px-3 rounded-xl border border-gold-bright bg-gold text-espresso text-xs font-extrabold hover:bg-gold-bright transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                Buka Shift
              </button>
            )}
          </div>

          <div className="relative z-10">
            <Search className="w-4 h-4 text-espresso-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Indomie, kopi, gorengan, roti bakar..."
              className="w-full min-h-[44px] rounded-xl border border-hairline bg-white pl-10 pr-4 text-sm text-espresso placeholder:text-espresso-muted/65 focus:border-crimson transition-colors shadow-xs"
            />
          </div>

          <div className="relative z-10 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(['Favorit', 'Semua', ...categoryList] as const).map((cat) => {
              const active = activeCategory === cat;
              const isFav = cat === 'Favorit';
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all duration-150 inline-flex items-center gap-1 cursor-pointer shadow-xs ${
                    active
                      ? isFav
                        ? 'bg-gold text-espresso border border-amber-brand/40'
                        : 'btn-warmindo text-white'
                      : 'bg-white/95 border border-hairline text-espresso-muted hover:text-espresso hover:border-crimson/35'
                  }`}
                >
                  {isFav && (
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'fill-espresso text-espresso' : 'text-amber-brand fill-gold'
                      }`}
                    />
                  )}
                  <span>{cat}</span>
                  {isFav && favoriteCount > 0 && (
                    <span className="font-mono text-[10px] opacity-80">({favoriteCount})</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Menu Grid */}
        <div className="flex-1 overflow-y-auto px-4 md:px-6 pt-4 pb-36 md:pb-6 scrollbar-subtle">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-espresso-muted">
              <Loader2 className="w-6 h-6 animate-spin text-crimson" />
              <p className="text-sm font-medium">Memuat katalog menu...</p>
            </div>
          ) : filteredMenu.length === 0 ? (
            <div className="py-16 text-center">
              <UtensilsCrossed className="w-8 h-8 text-espresso-muted mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-espresso">
                {state.menu.length === 0 ? 'Belum ada menu di database' : 'Menu tidak ditemukan'}
              </p>
              <p className="text-xs text-espresso-muted mt-1">
                {state.menu.length === 0
                  ? 'Tambahkan menu beserta HPP melalui Pengaturan → Menu, Topping & HPP.'
                  : 'Coba ubah kata kunci pencarian atau pilih kategori Semua.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredMenu.map((item) => {
                const countInCart = qtyByMenuId[item.id] ?? 0;
                const customKey = item.imageUrl ? `${item.id}:${item.imageUrl}` : '';
                const useCustom = Boolean(item.imageUrl && !imgErrors[customKey]);
                const imgSrc = useCustom ? item.imageUrl! : CATEGORY_IMAGES[item.imageKey];
                const errKey = useCustom ? customKey : item.imageKey;
                const hasError = imgErrors[errKey];
                const hasModifier = item.modifierType !== 'none';

                return (
                  <article
                    key={item.id}
                    className={`group text-left rounded-2xl border bg-white overflow-hidden flex flex-col transition-all duration-150 shadow-[0_2px_10px_-4px_rgba(43,12,16,0.08)] ${
                      !item.isAvailable
                        ? 'opacity-55 border-hairline'
                        : countInCart > 0
                          ? 'border-crimson ring-1 ring-crimson/20 shadow-md'
                          : 'border-hairline hover:border-crimson/40 hover:shadow-md'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleTapMenu(item)}
                      className="text-left w-full flex-1 flex flex-col cursor-pointer active:scale-[0.99] transition-transform"
                    >
                      <div className="relative aspect-[4/3] w-full bg-cream-dark overflow-hidden">
                        {!hasError ? (
                          <img
                            src={imgSrc}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setImgErrors((prev) => ({ ...prev, [errKey]: true }))
                            }
                            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-cream-dark to-gold-soft flex items-center justify-center text-espresso-muted">
                            <UtensilsCrossed className="w-7 h-7" />
                          </div>
                        )}
                        {item.isBestSeller && item.isAvailable && (
                          <span
                            aria-label="Menu favorit"
                            className="absolute top-2 left-2 px-1.5 h-6 rounded-full bg-gold text-espresso flex items-center gap-0.5 shadow-sm text-[10px] font-extrabold"
                          >
                            <Star className="w-3 h-3 fill-espresso" />
                            <span>Fav</span>
                          </span>
                        )}
                        {countInCart > 0 && (
                          <span className="absolute top-2 right-2 min-w-[24px] h-6 px-1.5 rounded-full btn-warmindo text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shadow-sm">
                            {countInCart}
                          </span>
                        )}
                        {!item.isAvailable && (
                          <div className="absolute inset-0 bg-espresso/55 flex items-center justify-center">
                            <span className="text-xs font-bold text-white tracking-wide">
                              Habis
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="px-3 pt-2.5 pb-1.5 flex-1 w-full">
                        <p className="text-[13.5px] font-bold text-espresso leading-snug line-clamp-2">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-espresso-muted mt-0.5 flex items-center gap-1 truncate">
                          {hasModifier ? (
                            <>
                              <SlidersHorizontal className="w-3 h-3 shrink-0" />
                              <span>
                                {item.modifierType === 'mie'
                                  ? 'Pedas · Telur'
                                  : item.modifierType === 'minuman'
                                    ? 'Varian minuman'
                                    : 'Pilih rasa'}
                              </span>
                            </>
                          ) : (
                            <span>{item.category}</span>
                          )}
                        </p>
                      </div>
                    </button>

                    {/* Thumb-friendly price + direct +/- controls */}
                    <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[13.5px] font-extrabold tabular-nums text-crimson truncate">
                        {formatRp(item.sellPrice)}
                      </span>

                      {countInCart > 0 && item.isAvailable ? (
                        <div className="inline-flex items-center rounded-xl border border-crimson/35 bg-crimson-soft overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => decrementMenuItem(item.id)}
                            aria-label={`Kurangi ${item.name}`}
                            className="w-8 h-8 flex items-center justify-center text-crimson hover:bg-crimson/10 active:scale-95 transition-all cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[20px] text-center font-mono text-xs font-extrabold tabular-nums text-espresso">
                            {countInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleTapMenu(item)}
                            aria-label={`Tambah ${item.name}`}
                            className="w-8 h-8 flex items-center justify-center btn-warmindo text-white active:scale-95 transition-all cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!item.isAvailable}
                          onClick={() => handleTapMenu(item)}
                          aria-label={`Tambah ${item.name}`}
                          className="w-9 h-9 rounded-xl bg-cream-dark hover:bg-crimson hover:text-white disabled:opacity-40 text-espresso flex items-center justify-center transition-colors shrink-0 cursor-pointer active:scale-95"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right: Sticky Desktop Cart (35%) */}
      <aside className="hidden md:flex md:w-[35%] lg:w-[360px] xl:w-[400px] shrink-0 border-l border-hairline md:h-full md:overflow-hidden flex-col bg-white">
        <CartPanel
          items={cart}
          orderType={orderType}
          customerOrTable={customerOrTable}
          discountType={discountType}
          discountValue={discountValue}
          editingBillCode={editingBill?.billCode}
          isSubmitting={isSubmitting}
          onChangeOrderType={setOrderType}
          onChangeCustomer={setCustomerOrTable}
          onChangeDiscountType={setDiscountType}
          onChangeDiscountValue={setDiscountValue}
          onUpdateQty={handleUpdateQty}
          onRemoveLine={handleRemoveLine}
          onClearCart={resetCart}
          onSaveOpenBill={() => void handleSaveOpenBill()}
          onOpenCheckout={() => setShowCheckout(true)}
          tableShortcuts={tableShortcuts}
        />
      </aside>

      {/* Mobile Sticky Checkout Bar directly above Bottom Navigation */}
      {totalQty > 0 && (
        <div className="md:hidden fixed left-3 right-3 bottom-[70px] z-30 animate-sheet-up">
          <div className="w-full min-h-[54px] p-1.5 rounded-2xl btn-warmindo shadow-xl ring-1 ring-gold/40 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowMobileCart(true)}
              className="flex-1 min-w-0 px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="min-w-[26px] h-[26px] px-1.5 rounded-lg bg-gold text-espresso font-mono text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0">
                  {totalQty}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white/85 leading-none truncate">
                    {editingBill ? editingBill.billCode : 'Keranjang'}
                  </p>
                  <p className="font-mono text-sm font-extrabold tabular-nums text-gold mt-0.5 leading-none">
                    {formatRp(total)}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gold shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setShowCheckout(true)}
              className="min-h-[42px] px-4 rounded-xl bg-gold hover:bg-gold-bright text-espresso text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-95 transition-all"
            >
              Bayar
            </button>
          </div>
        </div>
      )}

      {/* Mobile Cart Bottom Sheet */}
      {showMobileCart && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-espresso/55 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setShowMobileCart(false)}
        >
          <div
            className="w-full h-[88vh] rounded-t-3xl overflow-hidden bg-white shadow-2xl animate-sheet-up flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-hairline rounded-full mx-auto mt-2.5 mb-1 shrink-0" />
            <div className="flex-1 min-h-0">
              <CartPanel
                items={cart}
                orderType={orderType}
                customerOrTable={customerOrTable}
                discountType={discountType}
                discountValue={discountValue}
                editingBillCode={editingBill?.billCode}
                isSubmitting={isSubmitting}
                onChangeOrderType={setOrderType}
                onChangeCustomer={setCustomerOrTable}
                onChangeDiscountType={setDiscountType}
                onChangeDiscountValue={setDiscountValue}
                onUpdateQty={handleUpdateQty}
                onRemoveLine={handleRemoveLine}
                onClearCart={resetCart}
                onSaveOpenBill={() => void handleSaveOpenBill()}
                onOpenCheckout={() => setShowCheckout(true)}
                onCloseMobileSheet={() => setShowMobileCart(false)}
                tableShortcuts={tableShortcuts}
              />
            </div>
          </div>
        </div>
      )}

      {modifierTarget && (
        <ModifierModal
          item={modifierTarget}
          onClose={() => setModifierTarget(null)}
          onConfirm={handleAddModifierItem}
        />
      )}

      {showCheckout && (
        <CheckoutModal
          items={cart}
          orderType={orderType}
          customerOrTable={customerOrTable}
          discountType={discountType}
          discountValue={discountValue}
          hasActiveShift={Boolean(activeShift)}
          isSubmitting={isSubmitting}
          quickMenus={quickMenus}
          onQuickAddMenu={addDirectItem}
          onGoOpenShift={() => {
            setShowCheckout(false);
            setShowMobileCart(false);
            onGoToShift();
          }}
          onClose={() => setShowCheckout(false)}
          onConfirm={(data) => void handleConfirmCheckout(data)}
        />
      )}

      {receiptTx && (
        <ReceiptModal
          transaction={receiptTx}
          settings={state.settings}
          isFreshCheckout
          onChangePaperWidth={(paperWidth) => updateSettings({ paperWidth })}
          onClose={() => setReceiptTx(null)}
        />
      )}
    </div>
  );
}
