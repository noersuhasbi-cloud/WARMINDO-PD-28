import { useMemo, useState } from 'react';
import { X, Plus, Minus } from 'lucide-react';
import { useWarkop } from '../store/useWarkopStore';
import type { MenuItem, ModifierOption, OrderItem } from '../types';
import { formatRp, generateId } from '../utils/format';
import { ModalPortal } from './ModalPortal';

interface ModifierModalProps {
  item: MenuItem;
  onClose: () => void;
  onConfirm: (orderItem: OrderItem) => void;
}

export function ModifierModal({ item, onClose, onConfirm }: ModifierModalProps) {
  const { modifiers } = useWarkop();
  const isMie = item.modifierType === 'mie';
  const isMinuman = item.modifierType === 'minuman';

  const spiceOptions = useMemo(
    () =>
      modifiers.filter(
        (m) => m.modifierType === 'mie_spice' && m.isAvailable !== false
      ),
    [modifiers]
  );
  const eggOptions = useMemo(
    () =>
      modifiers.filter(
        (m) => m.modifierType === 'mie_egg' && m.isAvailable !== false
      ),
    [modifiers]
  );
  const flavorOptions = useMemo(
    () =>
      modifiers.filter(
        (m) => m.modifierType === 'roti_flavor' && m.isAvailable !== false
      ),
    [modifiers]
  );
  const drinkOptions = useMemo(
    () =>
      modifiers.filter(
        (m) =>
          (m.modifierType === 'minuman' || m.groupName === 'minuman') &&
          m.isAvailable !== false
      ),
    [modifiers]
  );

  const [spiceId, setSpiceId] = useState<string>(spiceOptions[0]?.id ?? '');
  const [eggId, setEggId] = useState<string>(eggOptions[0]?.id ?? '');
  const [flavorId, setFlavorId] = useState<string>(flavorOptions[0]?.id ?? '');
  const [drinkId, setDrinkId] = useState<string>(drinkOptions[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');

  const spice: ModifierOption | undefined =
    spiceOptions.find((o) => o.id === spiceId) ?? spiceOptions[0];
  const egg: ModifierOption | undefined =
    eggOptions.find((o) => o.id === eggId) ?? eggOptions[0];
  const flavor: ModifierOption | undefined =
    flavorOptions.find((o) => o.id === flavorId) ?? flavorOptions[0];
  const drink: ModifierOption | undefined =
    drinkOptions.find((o) => o.id === drinkId) ?? drinkOptions[0];

  const modifierPrice = isMie
    ? (spice?.priceDelta ?? 0) + (egg?.priceDelta ?? 0)
    : isMinuman
      ? (drink?.priceDelta ?? 0)
      : (flavor?.priceDelta ?? 0);
  const modifierHpp = isMie
    ? (spice?.hppDelta ?? 0) + (egg?.hppDelta ?? 0)
    : isMinuman
      ? (drink?.hppDelta ?? 0)
      : (flavor?.hppDelta ?? 0);
  const modifierLabel = isMie
    ? [spice?.label, egg?.label].filter(Boolean).join(' · ')
    : isMinuman
      ? drink?.label ?? ''
      : flavor
        ? `Rasa ${flavor.label}`
        : '';

  const unitPrice = item.sellPrice + modifierPrice;
  const unitHpp = item.hpp + modifierHpp;
  const totalPrice = unitPrice * qty;

  const handleAdd = () => {
    onConfirm({
      lineId: generateId('line'),
      menuId: item.id,
      name: item.name,
      category: item.category,
      qty,
      basePrice: item.sellPrice,
      baseHpp: item.hpp,
      modifierLabel,
      modifierPrice,
      modifierHpp,
      unitPriceSnapshot: unitPrice,
      unitHppSnapshot: unitHpp,
      totalHppSnapshot: unitHpp * qty,
      note: note.trim(),
    });
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/55 backdrop-blur-[2px] p-0 md:p-4 animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="md:hidden w-10 h-1.5 bg-hairline rounded-full mx-auto mt-3 shrink-0" />

          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-hairline shrink-0">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-espresso leading-snug">{item.name}</h3>
              <p className="text-xs text-espresso-muted mt-0.5 font-mono tabular-nums">
                Dasar {formatRp(item.sellPrice)} ·{' '}
                {isMie
                  ? 'Pilih tingkat pedas & telur'
                  : isMinuman
                    ? 'Pilih varian minuman'
                    : 'Pilih rasa roti bakar'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pilihan"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-espresso-muted hover:bg-cream-dark hover:text-espresso transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5 scrollbar-subtle">
          {isMie ? (
            spiceOptions.length === 0 && eggOptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-hairline bg-cream/60 p-4 text-center text-xs text-espresso-muted">
                Belum ada opsi modifier mie tersimpan di database Cloud SQL. Pesanan tetap dapat ditambahkan langsung dengan catatan.
              </div>
            ) : (
              <>
                {spiceOptions.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-espresso mb-2.5">Tingkat Pedas</p>
                    <div className="grid grid-cols-2 gap-2">
                      {spiceOptions.map((opt) => {
                        const active = spice?.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSpiceId(opt.id)}
                            className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                              active
                                ? 'border-crimson bg-crimson-soft text-crimson-deep'
                                : 'border-hairline bg-cream/60 text-espresso hover:border-espresso/30'
                            }`}
                          >
                            <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                            <div className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                              {opt.priceDelta > 0 ? `+${formatRp(opt.priceDelta)}` : 'Gratis'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {eggOptions.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-espresso mb-2.5">Opsi Telur</p>
                    <div className="grid grid-cols-2 gap-2">
                      {eggOptions.map((opt) => {
                        const active = egg?.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setEggId(opt.id)}
                            className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                              active
                                ? 'border-crimson bg-crimson-soft text-crimson-deep'
                                : 'border-hairline bg-cream/60 text-espresso hover:border-espresso/30'
                            }`}
                          >
                            <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                            <div className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                              {opt.priceDelta > 0 ? `+${formatRp(opt.priceDelta)}` : 'Termasuk'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )
          ) : isMinuman ? (
            drinkOptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-hairline bg-cream/60 p-4 text-center text-xs text-espresso-muted">
                Belum ada varian/topping minuman. Pesanan tetap dapat ditambahkan dengan catatan di bawah.
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold text-espresso mb-2.5">Pilih Varian / Topping Minuman</p>
                <div className="grid grid-cols-2 gap-2">
                  {drinkOptions.map((opt) => {
                    const active = drink?.id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDrinkId(opt.id)}
                        className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                          active
                            ? 'border-crimson bg-crimson-soft text-crimson-deep'
                            : 'border-hairline bg-cream/60 text-espresso hover:border-espresso/30'
                        }`}
                      >
                        <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                        <div className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                          {opt.priceDelta > 0 ? `+${formatRp(opt.priceDelta)}` : 'Harga standar'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          ) : flavorOptions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-cream/60 p-4 text-center text-xs text-espresso-muted">
              Belum ada pilihan rasa roti bakar tersimpan di database. Pesanan tetap dapat ditambahkan langsung dengan catatan.
            </div>
          ) : (
            <div>
              <p className="text-sm font-semibold text-espresso mb-2.5">Pilih Rasa Roti Bakar</p>
              <div className="grid grid-cols-2 gap-2">
                {flavorOptions.map((opt) => {
                  const active = flavor?.id === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFlavorId(opt.id)}
                      className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                        active
                          ? 'border-crimson bg-crimson-soft text-crimson-deep'
                          : 'border-hairline bg-cream/60 text-espresso hover:border-espresso/30'
                      }`}
                    >
                      <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                      <div className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                        {opt.priceDelta > 0 ? `+${formatRp(opt.priceDelta)}` : 'Harga standar'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="modifier-note" className="block text-sm font-semibold text-espresso mb-1.5">
              Catatan Opsional
            </label>
            <input
              id="modifier-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isMie
                  ? 'Misal: Kuah sedikit, tanpa sawi'
                  : isMinuman
                    ? 'Misal: Es sedikit, kurang manis'
                    : 'Misal: Panggang garing, potong 4'
              }
              className="w-full min-h-[44px] rounded-xl border border-hairline bg-cream/50 px-3.5 text-sm text-espresso placeholder:text-espresso-muted/60 focus:border-crimson focus:bg-white transition-colors"
            />
          </div>
        </div>

          <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex items-center gap-3 shadow-[0_-4px_12px_-6px_rgba(43,12,16,0.08)]">
            <div className="flex items-center border border-hairline bg-cream/60 rounded-xl overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Kurangi jumlah"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-espresso hover:bg-cream-dark transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-9 text-center font-mono font-bold tabular-nums text-sm">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => q + 1)}
                aria-label="Tambah jumlah"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-espresso hover:bg-cream-dark transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              className="flex-1 min-h-[46px] px-4 rounded-xl btn-warmindo active:scale-[0.99] text-white font-bold text-sm flex items-center justify-between gap-2 transition-all duration-150 cursor-pointer shadow-sm"
            >
              <span className="whitespace-nowrap truncate">Tambah ke Keranjang</span>
              <span className="font-mono tabular-nums text-gold shrink-0">{formatRp(totalPrice)}</span>
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
