import { useEffect, useState } from 'react';
import { Store, Printer, Clock, LayoutGrid, Save } from 'lucide-react';
import { useWarkop } from '../../store/useWarkopStore';
import type { ShiftType, StoreSettings } from '../../types';

export function SettingsProfileTab() {
  const { state, isSubmitting, updateSettings } = useWarkop();
  const [draft, setDraft] = useState<StoreSettings>(state.settings);

  useEffect(() => {
    setDraft(state.settings);
  }, [state.settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void updateSettings({
      storeName: draft.storeName.trim() || 'WARKOP PD 28 - WARMINDO',
      tagline: draft.tagline.trim(),
      address: draft.address.trim(),
      phone: draft.phone.trim(),
      operatingHours: draft.operatingHours.trim() || '07:00 - 02:00 WIB',
      indoorTableCount: Math.max(1, Math.min(100, Number(draft.indoorTableCount) || 15)),
      outdoorTableCount: Math.max(0, Math.min(100, Number(draft.outdoorTableCount) || 5)),
      defaultShiftType: draft.defaultShiftType,
      defaultOpeningCash: Math.max(0, Number(draft.defaultOpeningCash) || 0),
      paperWidth: draft.paperWidth,
      receiptFooter: draft.receiptFooter.trim(),
      showPaymentInfoOnReceipt: draft.showPaymentInfoOnReceipt,
      receiptPaymentInfo: draft.receiptPaymentInfo.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Profil Warung */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2.5 border-b border-hairline">
          <Store className="w-4 h-4 text-crimson" />
          <h2 className="text-base font-bold text-espresso">Profil Warung</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="st-name" className="block text-xs font-semibold text-espresso mb-1">
              Nama Warung
            </label>
            <input
              id="st-name"
              type="text"
              required
              value={draft.storeName}
              onChange={(e) => setDraft({ ...draft, storeName: e.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm text-espresso focus:border-crimson"
            />
          </div>
          <div>
            <label htmlFor="st-hours" className="block text-xs font-semibold text-espresso mb-1">
              Jam Operasional
            </label>
            <input
              id="st-hours"
              type="text"
              value={draft.operatingHours}
              onChange={(e) => setDraft({ ...draft, operatingHours: e.target.value })}
              placeholder="07:00 - 02:00 WIB"
              className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm font-mono text-espresso focus:border-crimson"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="st-address" className="block text-xs font-semibold text-espresso mb-1">
              Alamat Warung
            </label>
            <input
              id="st-address"
              type="text"
              value={draft.address}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
              placeholder="Jl. PD 28, ..."
              className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm text-espresso focus:border-crimson"
            />
          </div>
          <div>
            <label htmlFor="st-phone" className="block text-xs font-semibold text-espresso mb-1">
              No. WhatsApp Warung
            </label>
            <input
              id="st-phone"
              type="text"
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              placeholder="0812-0000-0028"
              className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm font-mono text-espresso focus:border-crimson"
            />
          </div>
          <div>
            <label htmlFor="st-tagline" className="block text-xs font-semibold text-espresso mb-1">
              Subjudul / Tagline Struk
            </label>
            <input
              id="st-tagline"
              type="text"
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
              placeholder="Mie, Bubur, Roti Bakar & Kopi"
              className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm text-espresso focus:border-crimson"
            />
          </div>
        </div>
      </section>

      {/* Meja Open Bill & Shift Default */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2.5 border-b border-hairline">
            <LayoutGrid className="w-4 h-4 text-crimson" />
            <h2 className="text-base font-bold text-espresso">Meja Open Bill</h2>
          </div>
          <p className="text-xs text-espresso-muted leading-relaxed">
            Jumlah meja otomatis ditampilkan sebagai pintasan cepat di keranjang Kasir saat memilih Makan di Tempat.
          </p>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="st-indoor" className="block text-xs font-semibold text-espresso mb-1">
                Meja Dalam (Meja 1..N)
              </label>
              <input
                id="st-indoor"
                type="number"
                min={1}
                max={100}
                value={draft.indoorTableCount}
                onChange={(e) =>
                  setDraft({ ...draft, indoorTableCount: Number(e.target.value) || 1 })
                }
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 font-mono text-sm font-bold tabular-nums text-espresso focus:border-crimson"
              />
            </div>
            <div>
              <label htmlFor="st-outdoor" className="block text-xs font-semibold text-espresso mb-1">
                Meja Luar (Luar 1..N)
              </label>
              <input
                id="st-outdoor"
                type="number"
                min={0}
                max={100}
                value={draft.outdoorTableCount}
                onChange={(e) =>
                  setDraft({ ...draft, outdoorTableCount: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 font-mono text-sm font-bold tabular-nums text-espresso focus:border-crimson"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2.5 border-b border-hairline">
            <Clock className="w-4 h-4 text-crimson" />
            <h2 className="text-base font-bold text-espresso">Shift Default</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="st-shift" className="block text-xs font-semibold text-espresso mb-1">
                Nama Shift Default
              </label>
              <select
                id="st-shift"
                value={draft.defaultShiftType}
                onChange={(e) =>
                  setDraft({ ...draft, defaultShiftType: e.target.value as ShiftType })
                }
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3 text-sm text-espresso focus:border-crimson bg-white"
              >
                <option value="Pagi">Pagi</option>
                <option value="Malam">Malam</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-opening" className="block text-xs font-semibold text-espresso mb-1">
                Rekomendasi Modal Laci (Rp)
              </label>
              <input
                id="st-opening"
                type="text"
                inputMode="numeric"
                value={String(draft.defaultOpeningCash)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultOpeningCash: Number(e.target.value.replace(/\D/g, '')) || 0,
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 font-mono text-sm font-bold tabular-nums text-espresso focus:border-crimson"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Pengaturan Struk & WA */}
      <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2.5 border-b border-hairline">
          <Printer className="w-4 h-4 text-crimson" />
          <h2 className="text-base font-bold text-espresso">Struk Thermal &amp; Info Bayar</h2>
        </div>

        <div className="space-y-4">
          <div>
            <span className="block text-xs font-semibold text-espresso mb-1.5">
              Ukuran Kertas Thermal
            </span>
            <div className="inline-flex p-1 bg-cream-dark rounded-xl">
              {(['58mm', '80mm'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setDraft({ ...draft, paperWidth: w })}
                  className={`min-h-[38px] px-5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    draft.paperWidth === w
                      ? 'bg-white text-crimson shadow-sm'
                      : 'text-espresso-muted hover:text-espresso'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="st-footer" className="block text-xs font-semibold text-espresso mb-1">
              Teks Footer Struk
            </label>
            <textarea
              id="st-footer"
              rows={2}
              value={draft.receiptFooter}
              onChange={(e) => setDraft({ ...draft, receiptFooter: e.target.value })}
              className="w-full rounded-xl border border-hairline px-3.5 py-2.5 text-sm text-espresso focus:border-crimson"
            />
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-cream/60 px-4 py-3 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-espresso">
                Tampilkan info rekening / QRIS di struk
              </p>
              <p className="text-xs text-espresso-muted">
                Cocok untuk memudahkan pelanggan yang membayar transfer atau QRIS.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.showPaymentInfoOnReceipt}
              onChange={(e) =>
                setDraft({ ...draft, showPaymentInfoOnReceipt: e.target.checked })
              }
              className="w-5 h-5 accent-crimson shrink-0"
            />
          </label>

          {draft.showPaymentInfoOnReceipt && (
            <div>
              <label htmlFor="st-payinfo" className="block text-xs font-semibold text-espresso mb-1">
                Detail Rekening / QRIS di Struk
              </label>
              <input
                id="st-payinfo"
                type="text"
                value={draft.receiptPaymentInfo}
                onChange={(e) => setDraft({ ...draft, receiptPaymentInfo: e.target.value })}
                placeholder="Contoh: BCA 1234567890 a.n. Warkop PD 28 / QRIS di meja kasir"
                className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm text-espresso focus:border-crimson"
              />
            </div>
          )}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-[46px] px-6 rounded-xl bg-crimson hover:bg-crimson-deep disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Profil & Struk'}</span>
        </button>
      </div>
    </form>
  );
}
