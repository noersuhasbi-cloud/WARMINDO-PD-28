import { useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../ModalPortal';
import {
  Plus,
  Edit3,
  Trash2,
  X,
  Search,
  ArrowUp,
  ArrowDown,
  Calculator,
  Zap,
  UtensilsCrossed,
  Tag,
  Layers,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Star,
} from 'lucide-react';
import { useWarkop } from '../../store/useWarkopStore';
import type {
  ImageKey,
  MenuItem,
  ModifierGroupName,
  ModifierGroupType,
  ModifierType,
} from '../../types';
import { formatRp } from '../../utils/format';
import { compressMenuImage } from '../../utils/imageCompress';
import { MenuImportModal } from './MenuImportModal';

function guessImageKey(cat: string): ImageKey {
  const lower = cat.toLowerCase();
  if (lower.includes('bubur')) return 'bubur';
  if (lower.includes('roti')) return 'roti';
  if (lower.includes('goreng') || lower.includes('camil')) return 'gorengan';
  if (lower.includes('kopi') || lower.includes('es') || lower.includes('minum')) return 'kopi';
  return 'mie';
}

interface MenuFormState {
  id?: string;
  name: string;
  category: string;
  sellPrice: string;
  hpp: string;
  calcMain: string;
  calcSpiceGas: string;
  calcPackaging: string;
  showCalc: boolean;
  modifierType: ModifierType;
  imageKey: ImageKey;
  imageUrl: string | null;
  imageSizeKb: number | null;
  isBestSeller: boolean;
  isAvailable: boolean;
}

export function SettingsMenuTab() {
  const {
    state,
    modifiers,
    isSubmitting,
    isDemoMode,
    upsertMenuItem,
    bulkImportMenus,
    toggleMenuAvailability,
    toggleMenuFavorite,
    deleteMenuItem,
    createModifierItem,
    updateModifierItem,
    deleteModifierItem,
    updateSettings,
    pushToast,
  } = useWarkop();

  const [subTab, setSubTab] = useState<'categories' | 'menu' | 'modifiers'>('menu');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('Semua');
  const [menuForm, setMenuForm] = useState<MenuFormState | null>(null);
  const [confirmDeleteMenuId, setConfirmDeleteMenuId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [compressingImage, setCompressingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Category state
  const categories = state.settings.menuCategories;
  const [newCatName, setNewCatName] = useState('');
  const [editingCatIdx, setEditingCatIdx] = useState<number | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  // Modifier state
  const [modGroup, setModGroup] = useState<ModifierGroupName>('mie');
  const [newModLabel, setNewModLabel] = useState('');
  const [newModPrice, setNewModPrice] = useState('0');
  const [newModHpp, setNewModHpp] = useState('0');
  const [newModType, setNewModType] = useState<ModifierGroupType>('mie_egg');

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.menu.filter((m) => {
      if (catFilter !== 'Semua' && m.category !== catFilter) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.menu, search, catFilter]);

  const filteredModifiers = useMemo(
    () =>
      modifiers.filter((mod) => {
        const g =
          mod.groupName ??
          (mod.modifierType?.startsWith('roti')
            ? 'roti'
            : mod.modifierType === 'minuman'
              ? 'minuman'
              : 'mie');
        return g === modGroup;
      }),
    [modifiers, modGroup]
  );

  const openNewMenu = () => {
    const firstCat = categories[0] ?? 'Mie & Telur';
    setMenuForm({
      name: '',
      category: firstCat,
      sellPrice: '',
      hpp: '',
      calcMain: '',
      calcSpiceGas: '',
      calcPackaging: '',
      showCalc: false,
      modifierType: 'none',
      imageKey: guessImageKey(firstCat),
      imageUrl: null,
      imageSizeKb: null,
      isBestSeller: false,
      isAvailable: true,
    });
  };

  const openEditMenu = (item: MenuItem) => {
    setMenuForm({
      id: item.id,
      name: item.name,
      category: item.category,
      sellPrice: String(item.sellPrice),
      hpp: String(item.hpp),
      calcMain: '',
      calcSpiceGas: '',
      calcPackaging: '',
      showCalc: false,
      modifierType: item.modifierType,
      imageKey: item.imageKey,
      imageUrl: item.imageUrl ?? null,
      imageSizeKb: null,
      isBestSeller: Boolean(item.isBestSeller),
      isAvailable: item.isAvailable,
    });
  };

  const handlePickMenuImage = async (file: File | undefined) => {
    if (!file || !menuForm) return;
    setCompressingImage(true);
    try {
      const compressed = await compressMenuImage(file);
      setMenuForm((prev) =>
        prev
          ? {
              ...prev,
              imageUrl: compressed.dataUrl,
              imageSizeKb: Math.max(1, Math.round(compressed.sizeBytes / 1024)),
            }
          : null
      );
      pushToast('Gambar siap disimpan', 'success', `${Math.max(1, Math.round(compressed.sizeBytes / 1024))} KB · ${compressed.width}×${compressed.height}px`);
    } catch (err) {
      pushToast(
        'Gagal memproses gambar',
        'error',
        err instanceof Error ? err.message : 'Pastikan file berupa gambar PNG/JPG/WebP maks. 5 MB.'
      );
    } finally {
      setCompressingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const applyHppCalc = (mainStr: string, spiceStr: string, packStr: string) => {
    if (!menuForm) return;
    const sum =
      (Number(mainStr.replace(/\D/g, '')) || 0) +
      (Number(spiceStr.replace(/\D/g, '')) || 0) +
      (Number(packStr.replace(/\D/g, '')) || 0);
    setMenuForm({
      ...menuForm,
      calcMain: mainStr,
      calcSpiceGas: spiceStr,
      calcPackaging: packStr,
      hpp: String(sum),
    });
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuForm || !menuForm.name.trim() || isSubmitting) return;
    const sellPrice = Number(menuForm.sellPrice.replace(/\D/g, '')) || 0;
    const hpp = Number(menuForm.hpp.replace(/\D/g, '')) || 0;
    const ok = await upsertMenuItem({
      id: menuForm.id,
      name: menuForm.name.trim(),
      category: menuForm.category,
      sellPrice,
      hpp,
      modifierType: menuForm.modifierType,
      imageKey: menuForm.imageKey,
      imageUrl: menuForm.imageUrl,
      isBestSeller: menuForm.isBestSeller,
      isAvailable: menuForm.isAvailable,
    });
    if (ok) setMenuForm(null);
  };

  const toggleQuickCheckoutMenu = (menuId: string) => {
    const current = state.settings.quickCheckoutMenuIds;
    if (current.includes(menuId)) {
      void updateSettings({ quickCheckoutMenuIds: current.filter((id) => id !== menuId) });
      return;
    }
    if (current.length >= 3) {
      pushToast('Maksimal 3 menu tombol cepat', 'warning', 'Nonaktifkan salah satu terlebih dahulu.');
      return;
    }
    void updateSettings({ quickCheckoutMenuIds: [...current, menuId] });
  };

  // Category actions
  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    if (categories.includes(name)) {
      pushToast('Kategori sudah ada', 'warning');
      return;
    }
    void updateSettings({ menuCategories: [...categories, name] });
    setNewCatName('');
  };

  const handleMoveCategory = (idx: number, delta: number) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= categories.length) return;
    const copy = [...categories];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    void updateSettings({ menuCategories: copy });
  };

  const handleRenameCategory = (idx: number) => {
    const name = editingCatValue.trim();
    if (!name) return;
    const copy = [...categories];
    copy[idx] = name;
    void updateSettings({ menuCategories: copy });
    setEditingCatIdx(null);
    setEditingCatValue('');
  };

  const handleDeleteCategory = (idx: number) => {
    if (categories.length <= 1) {
      pushToast('Minimal 1 kategori harus tersisa', 'warning');
      return;
    }
    void updateSettings({ menuCategories: categories.filter((_, i) => i !== idx) });
  };

  // Modifier add
  const handleAddModifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModLabel.trim() || isSubmitting) return;
    const ok = await createModifierItem({
      groupName: modGroup,
      modifierType:
        modGroup === 'roti' ? 'roti_flavor' : modGroup === 'minuman' ? 'minuman' : newModType,
      label: newModLabel.trim(),
      priceDelta: Number(newModPrice.replace(/\D/g, '')) || 0,
      hppDelta: Number(newModHpp.replace(/\D/g, '')) || 0,
    });
    if (ok) {
      setNewModLabel('');
      setNewModPrice('0');
      setNewModHpp('0');
    }
  };

  const formSell = Number(menuForm?.sellPrice.replace(/\D/g, '') || 0);
  const formHpp = Number(menuForm?.hpp.replace(/\D/g, '') || 0);
  const formMargin = formSell - formHpp;
  const formPct = formSell > 0 ? Math.round((formMargin / formSell) * 100) : 0;

  return (
    <div className="space-y-4 min-w-0 overflow-x-hidden">
      {/* Sub-tabs */}
      <div className="inline-flex p-1 bg-cream-dark rounded-xl overflow-x-auto max-w-full">
        {(
          [
            { k: 'menu', label: 'Daftar Menu & HPP', icon: UtensilsCrossed },
            { k: 'categories', label: 'Kategori', icon: Tag },
            { k: 'modifiers', label: 'Modifier / Topping', icon: Layers },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setSubTab(t.k)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                subTab === t.k ? 'bg-white text-crimson shadow-sm' : 'text-espresso-muted hover:text-espresso'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: CATEGORIES */}
      {subTab === 'categories' && (
        <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-espresso">Urutan &amp; Kategori Kasir</h2>
            <p className="text-xs text-espresso-muted mt-0.5">
              Urutan di bawah ini langsung mengatur urutan tab kategori di halaman Kasir.
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nama kategori baru (misal: Paket Hemat)"
              className="flex-1 min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm focus:border-crimson"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-crimson hover:bg-crimson-deep text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kategori</span>
            </button>
          </form>

          <div className="divide-y divide-hairline border border-hairline rounded-xl overflow-hidden">
            {categories.map((cat, idx) => (
              <div key={`${cat}-${idx}`} className="px-4 py-3 flex items-center justify-between gap-2 bg-white">
                {editingCatIdx === idx ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingCatValue}
                      onChange={(e) => setEditingCatValue(e.target.value)}
                      className="flex-1 min-h-[36px] rounded-lg border border-crimson px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameCategory(idx)}
                      className="px-3 py-1.5 rounded-lg bg-crimson text-white text-xs font-bold cursor-pointer"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatIdx(null)}
                      className="px-2.5 py-1.5 rounded-lg border border-hairline text-xs cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="font-mono text-xs text-espresso-muted w-5 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="text-sm font-semibold text-espresso truncate">{cat}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveCategory(idx, -1)}
                        aria-label="Naikkan urutan"
                        className="p-2 rounded-lg text-espresso-muted hover:bg-cream-dark disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categories.length - 1}
                        onClick={() => handleMoveCategory(idx, 1)}
                        aria-label="Turunkan urutan"
                        className="p-2 rounded-lg text-espresso-muted hover:bg-cream-dark disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatIdx(idx);
                          setEditingCatValue(cat);
                        }}
                        aria-label="Ubah nama kategori"
                        className="p-2 rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(idx)}
                        aria-label="Hapus kategori"
                        className="p-2 rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SUB-TAB 2: MENU & HPP + QUICK CHECKOUT */}
      {subTab === 'menu' && (
        <div className="space-y-5">
          {/* Quick Checkout Selector */}
          <section className="rounded-2xl border border-hairline bg-white p-4 md:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-brand" />
                <h2 className="text-sm font-bold text-espresso">
                  Tombol Cepat Checkout (Maks. 3 Menu)
                </h2>
              </div>
              <span className="font-mono text-xs text-espresso-muted tabular-nums">
                {state.settings.quickCheckoutMenuIds.length}/3 dipilih
              </span>
            </div>
            <p className="text-xs text-espresso-muted">
              Menu yang dipilih tampil sebagai tombol &ldquo;+1&rdquo; langsung di jendela pembayaran kasir (contoh: Gorengan &amp; Kerupuk).
            </p>
            {state.menu.length === 0 ? (
              <p className="text-xs text-espresso-muted italic">
                Tambahkan menu terlebih dahulu untuk memilih tombol cepat checkout.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {state.menu.map((m) => {
                  const active = state.settings.quickCheckoutMenuIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleQuickCheckoutMenu(m.id)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-amber-brand bg-gold-soft text-espresso'
                          : 'border-hairline bg-white text-espresso-muted hover:text-espresso'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {m.name}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Menu toolbar */}
          <div className="flex flex-col md:flex-row gap-2.5 md:items-center min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-espresso-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu untuk ubah harga atau HPP..."
                className="w-full min-h-[44px] rounded-xl border border-hairline bg-white pl-10 pr-4 text-sm text-espresso focus:border-crimson shadow-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:flex gap-2 md:items-center min-w-0">
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-full md:w-auto min-h-[44px] rounded-xl border border-hairline bg-white px-3.5 text-sm text-espresso focus:border-crimson shadow-xs"
              >
                <option value="Semua">Semua Kategori</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 md:flex gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowImportModal(true)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-crimson/35 bg-white hover:bg-crimson-soft disabled:opacity-50 text-crimson text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Impor Excel</span>
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={openNewMenu}
                  className="min-h-[44px] px-3.5 rounded-xl btn-warmindo disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Menu</span>
                </button>
              </div>
            </div>
          </div>

          <div className="min-w-0">
            {filteredMenu.length === 0 ? (
              <div className="warm-card rounded-2xl py-12 px-6 text-center">
                <UtensilsCrossed className="w-8 h-8 text-espresso-muted mx-auto mb-2.5" />
                <p className="text-base font-bold text-espresso">Belum ada data menu</p>
                <p className="text-sm text-espresso-muted mt-1">
                  Klik Tambah Menu atau muat Data Demo pada Tab 3 untuk mulai.
                </p>
              </div>
            ) : (
              <>
                {/* MOBILE (< 768px): Vertical Card List — 0% Horizontal Scroll */}
                <div className="md:hidden space-y-2.5">
                  {filteredMenu.map((item) => {
                    const margin = item.sellPrice - item.hpp;
                    const pct = item.sellPrice > 0 ? Math.round((margin / item.sellPrice) * 100) : 0;
                    const confirming = confirmDeleteMenuId === item.id;
                    return (
                      <article
                        key={item.id}
                        className={`warm-card rounded-2xl p-3.5 space-y-3 transition-all ${
                          !item.isAvailable ? 'opacity-75 bg-cream-dark/40' : 'bg-white'
                        }`}
                      >
                        {/* Top half: thumbnail + name/category left, price/margin right */}
                        <div className="flex items-start justify-between gap-2.5 min-w-0">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => openEditMenu(item)}
                              aria-label={`Ubah foto atau detail ${item.name}`}
                              className="w-12 h-12 rounded-xl overflow-hidden border border-hairline bg-cream-dark shrink-0 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                            >
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <UtensilsCrossed className="w-5 h-5 text-crimson/70" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="text-[14px] font-bold text-espresso leading-snug break-words">
                                {item.name}
                              </p>
                              <p className="text-[11.5px] text-espresso-muted mt-0.5 truncate">
                                {item.category}
                                {item.modifierType !== 'none' ? ` · Topping ${item.modifierType}` : ''}
                              </p>
                              <p className="text-[11px] font-mono text-espresso-muted mt-0.5 tabular-nums">
                                HPP {formatRp(item.hpp)}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="font-mono text-[14px] font-extrabold tabular-nums text-crimson whitespace-nowrap">
                              {formatRp(item.sellPrice)}
                            </p>
                            <span
                              className={`inline-flex items-center mt-1 px-2 py-0.5 rounded-lg font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                                margin >= 0
                                  ? 'bg-emerald-brand/10 text-emerald-brand'
                                  : 'bg-crimson-soft text-crimson'
                              }`}
                            >
                              Margin {pct}%
                            </span>
                          </div>
                        </div>

                        {/* Bottom half: 1-tap toggles left, 40x40px Edit/Hapus right */}
                        <div className="pt-2.5 border-t border-hairline/80 flex items-center justify-between gap-2">
                          {confirming ? (
                            <div className="w-full flex items-center justify-between gap-2 rounded-xl bg-crimson-soft border border-crimson/25 px-3 py-2">
                              <span className="text-xs font-bold text-crimson-deep">
                                Hapus menu ini?
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMenuId(null)}
                                  className="min-h-[36px] px-3 rounded-lg text-xs font-semibold border border-hairline bg-white text-espresso cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => {
                                    void (async () => {
                                      await deleteMenuItem(item.id);
                                      setConfirmDeleteMenuId(null);
                                    })();
                                  }}
                                  className="min-h-[36px] px-3 rounded-lg text-xs font-bold btn-warmindo cursor-pointer"
                                >
                                  Ya, Hapus
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => void toggleMenuAvailability(item.id)}
                                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                                    item.isAvailable
                                      ? 'border-emerald-brand/35 bg-emerald-brand/10 text-emerald-brand'
                                      : 'border-hairline bg-cream-dark text-espresso-muted'
                                  }`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      item.isAvailable ? 'bg-emerald-brand' : 'bg-espresso-muted/50'
                                    }`}
                                  />
                                  <span>{item.isAvailable ? 'Tersedia' : 'Habis'}</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => void toggleMenuFavorite(item.id)}
                                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                                    item.isBestSeller
                                      ? 'border-gold-bright bg-gold text-espresso shadow-xs'
                                      : 'border-hairline bg-white text-espresso-muted'
                                  }`}
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      item.isBestSeller ? 'fill-espresso text-espresso' : ''
                                    }`}
                                  />
                                  <span>Fav</span>
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditMenu(item)}
                                  aria-label={`Edit ${item.name}`}
                                  className="w-10 h-10 rounded-xl border border-hairline bg-cream inline-flex items-center justify-center text-espresso hover:border-crimson hover:text-crimson active:scale-95 transition-all cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMenuId(item.id)}
                                  aria-label={`Hapus ${item.name}`}
                                  className="w-10 h-10 rounded-xl border border-hairline bg-white inline-flex items-center justify-center text-espresso-muted hover:border-crimson/40 hover:bg-crimson-soft hover:text-crimson active:scale-95 transition-all cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* DESKTOP (>= 768px): Structured Table */}
                <div className="hidden md:block warm-card rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-cream-dark/70 border-b border-hairline text-xs text-espresso-muted">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Menu · Kategori</th>
                      <th className="py-3 px-4 font-semibold text-right">Harga Jual</th>
                      <th className="py-3 px-4 font-semibold text-right">HPP</th>
                      <th className="py-3 px-4 font-semibold text-right">Margin</th>
                      <th className="py-3 px-4 font-semibold text-center">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {filteredMenu.map((item) => {
                      const margin = item.sellPrice - item.hpp;
                      const pct = item.sellPrice > 0 ? Math.round((margin / item.sellPrice) * 100) : 0;
                      const confirming = confirmDeleteMenuId === item.id;
                      return (
                        <tr key={item.id} className="hover:bg-cream/50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => openEditMenu(item)}
                                title="Klik untuk ubah / ganti gambar menu"
                                className="w-10 h-10 rounded-md overflow-hidden border border-hairline bg-cream-dark shrink-0 flex items-center justify-center hover:border-crimson transition-colors cursor-pointer"
                              >
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <UtensilsCrossed className="w-4 h-4 text-espresso-muted/70" />
                                )}
                              </button>
                              <div className="min-w-0">
                                <p className="font-bold text-espresso truncate">{item.name}</p>
                                <p className="text-xs text-espresso-muted mt-0.5 truncate">
                                  {item.category}
                                  {item.modifierType !== 'none' ? ` · Topping ${item.modifierType}` : ''}
                                  {item.isBestSeller ? ' · Favorit' : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {formatRp(item.sellPrice)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-espresso-muted whitespace-nowrap">
                            {formatRp(item.hpp)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className={margin >= 0 ? 'font-bold text-emerald-brand' : 'font-bold text-crimson'}>
                              {formatRp(margin)}
                            </span>
                            <span className="text-xs text-espresso-muted ml-1">({pct}%)</span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => void toggleMenuAvailability(item.id)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  item.isAvailable
                                    ? 'border-emerald-brand/30 bg-emerald-brand/10 text-emerald-brand'
                                    : 'border-hairline bg-cream-dark text-espresso-muted'
                                }`}
                              >
                                {item.isAvailable ? 'Tersedia' : 'Habis'}
                              </button>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => void toggleMenuFavorite(item.id)}
                                className={`px-2 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  item.isBestSeller
                                    ? 'border-amber-brand/40 bg-gold-soft text-amber-brand'
                                    : 'border-hairline text-espresso-muted'
                                }`}
                              >
                                Fav
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMenuId(null)}
                                  className="px-2 py-1 rounded-md text-xs font-semibold border border-hairline bg-white cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => {
                                    void (async () => {
                                      await deleteMenuItem(item.id);
                                      setConfirmDeleteMenuId(null);
                                    })();
                                  }}
                                  className="px-2 py-1 rounded-md text-xs font-semibold bg-crimson text-white cursor-pointer"
                                >
                                  Hapus
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditMenu(item)}
                                  className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMenuId(item.id)}
                                  className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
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
        </div>
      )}

      {/* SUB-TAB 3: MODIFIERS / TOPPING CRUD */}
      {subTab === 'modifiers' && (
        <section className="rounded-2xl border border-hairline bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2.5 border-b border-hairline">
            <div>
              <h2 className="text-base font-bold text-espresso">Grup Topping &amp; Modifier</h2>
              <p className="text-xs text-espresso-muted mt-0.5">
                Atur tambahan harga jual dan tambahan HPP untuk tiap pilihan rasa / topping.
              </p>
            </div>
            <div className="inline-flex p-1 bg-cream-dark rounded-xl self-start">
              {(
                [
                  { k: 'mie', label: 'Mie' },
                  { k: 'roti', label: 'Roti Bakar' },
                  { k: 'minuman', label: 'Minuman' },
                ] as const
              ).map((g) => (
                <button
                  key={g.k}
                  type="button"
                  onClick={() => setModGroup(g.k)}
                  className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    modGroup === g.k ? 'bg-white text-crimson shadow-sm' : 'text-espresso-muted'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={(e) => void handleAddModifier(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className={modGroup === 'mie' ? 'sm:col-span-4' : 'sm:col-span-5'}>
              <label className="block text-xs font-semibold text-espresso mb-1">Nama Topping</label>
              <input
                type="text"
                required
                value={newModLabel}
                onChange={(e) => setNewModLabel(e.target.value)}
                placeholder="Misal: Keju Parut / Kornet"
                className="w-full min-h-[42px] rounded-xl border border-hairline px-3 text-sm focus:border-crimson"
              />
            </div>
            {modGroup === 'mie' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-espresso mb-1">Jenis</label>
                <select
                  value={newModType}
                  onChange={(e) => setNewModType(e.target.value as ModifierGroupType)}
                  className="w-full min-h-[42px] rounded-xl border border-hairline px-2 text-xs bg-white"
                >
                  <option value="mie_egg">Telur/Topping</option>
                  <option value="mie_spice">Level Pedas</option>
                </select>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-espresso mb-1">+Harga Jual</label>
              <input
                type="text"
                inputMode="numeric"
                value={newModPrice}
                onChange={(e) => setNewModPrice(e.target.value.replace(/\D/g, ''))}
                className="w-full min-h-[42px] rounded-xl border border-hairline px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div className={modGroup === 'mie' ? 'sm:col-span-2' : 'sm:col-span-3'}>
              <label className="block text-xs font-semibold text-espresso mb-1">+HPP</label>
              <input
                type="text"
                inputMode="numeric"
                value={newModHpp}
                onChange={(e) => setNewModHpp(e.target.value.replace(/\D/g, ''))}
                className="w-full min-h-[42px] rounded-xl border border-hairline px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[42px] rounded-xl bg-crimson hover:bg-crimson-deep text-white text-xs font-bold cursor-pointer"
              >
                + Tambah
              </button>
            </div>
          </form>

          <div className="divide-y divide-hairline border border-hairline rounded-xl overflow-hidden">
            {filteredModifiers.length === 0 ? (
              <p className="py-10 text-sm text-espresso-muted text-center">
                Belum ada topping pada grup ini.
              </p>
            ) : (
              filteredModifiers.map((mod) => (
                <div key={mod.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-bold text-espresso truncate">{mod.label}</p>
                    <p className="text-xs font-mono tabular-nums text-espresso-muted mt-0.5">
                      +{formatRp(mod.priceDelta)} · HPP +{formatRp(mod.hppDelta)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() =>
                        void updateModifierItem(mod.id, { isAvailable: mod.isAvailable === false })
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        mod.isAvailable !== false
                          ? 'border-emerald-brand/30 bg-emerald-brand/10 text-emerald-brand'
                          : 'border-hairline bg-cream-dark text-espresso-muted'
                      }`}
                    >
                      {mod.isAvailable !== false ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void deleteModifierItem(mod.id)}
                      className="p-2 rounded-lg text-espresso-muted hover:text-crimson hover:bg-crimson-soft cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Menu Editor Modal + Kalkulator Bantu HPP */}
      {menuForm && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-espresso/55 p-0 md:p-4 animate-fade-in"
            onClick={() => setMenuForm(null)}
          >
            <form
              onSubmit={(e) => void handleSaveMenu(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl border border-hairline animate-sheet-up"
            >
              <div className="md:hidden w-10 h-1.5 rounded-full bg-hairline mx-auto mt-2.5 shrink-0" />
              <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-hairline bg-warmindo-banner/40">
                <h3 className="text-base md:text-lg font-extrabold text-espresso">
                  {menuForm.id ? 'Edit Menu & HPP' : 'Tambah Menu Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setMenuForm(null)}
                  aria-label="Tutup form"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-espresso-muted hover:bg-white/70 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4 scrollbar-subtle">
              {/* Foto / Gambar Menu (Opsional) */}
              <div className="rounded-xl border border-hairline bg-cream/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-espresso">Foto / Gambar Menu (Opsional)</p>
                  {menuForm.imageSizeKb !== null && (
                    <span className="font-mono text-[11px] text-emerald-brand font-semibold">
                      {menuForm.imageSizeKb} KB (kompres otomatis)
                    </span>
                  )}
                </div>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  className="hidden"
                  onChange={(e) => void handlePickMenuImage(e.target.files?.[0])}
                />
                <div className="flex items-center gap-3.5">
                  <div className="w-20 h-20 rounded-lg border border-hairline bg-white overflow-hidden shrink-0 flex items-center justify-center">
                    {compressingImage ? (
                      <Loader2 className="w-5 h-5 animate-spin text-crimson" />
                    ) : menuForm.imageUrl ? (
                      <img
                        src={menuForm.imageUrl}
                        alt="Pratinjau foto menu"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-espresso-muted/60" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <p className="text-[11px] text-espresso-muted leading-snug">
                      PNG, JPG, atau WebP (maks. 5 MB). Otomatis diubah ke maks. 400×400px agar hemat memori &amp; cepat saat offline.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={compressingImage}
                        onClick={() => imageInputRef.current?.click()}
                        className="min-h-[34px] px-3 rounded-lg border border-crimson/40 bg-white hover:bg-crimson-soft text-crimson text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {menuForm.imageUrl ? 'Ganti Gambar' : 'Pilih Gambar'}
                      </button>
                      {menuForm.imageUrl && (
                        <button
                          type="button"
                          disabled={compressingImage}
                          onClick={() =>
                            setMenuForm({ ...menuForm, imageUrl: null, imageSizeKb: null })
                          }
                          className="min-h-[34px] px-3 rounded-lg border border-hairline bg-white hover:bg-cream-dark text-espresso-muted text-xs font-semibold cursor-pointer"
                        >
                          Hapus Gambar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Nama Menu</label>
                <input
                  type="text"
                  required
                  value={menuForm.name}
                  onChange={(e) => setMenuForm({ ...menuForm, name: e.target.value })}
                  placeholder="Contoh: Indomie Nyemek"
                  className="w-full min-h-[44px] rounded-xl border border-hairline px-3.5 text-sm focus:border-crimson"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-espresso mb-1">Kategori</label>
                  <select
                    value={menuForm.category}
                    onChange={(e) =>
                      setMenuForm({
                        ...menuForm,
                        category: e.target.value,
                        imageKey: guessImageKey(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-hairline px-3 text-sm bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-espresso mb-1">
                    Grup Topping
                  </label>
                  <select
                    value={menuForm.modifierType}
                    onChange={(e) =>
                      setMenuForm({ ...menuForm, modifierType: e.target.value as ModifierType })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-hairline px-3 text-sm bg-white"
                  >
                    <option value="none">Tanpa topping</option>
                    <option value="mie">Grup Mie (Pedas &amp; Telur)</option>
                    <option value="roti">Grup Roti Bakar</option>
                    <option value="minuman">Grup Minuman</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-espresso mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={menuForm.sellPrice}
                    onChange={(e) =>
                      setMenuForm({ ...menuForm, sellPrice: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-hairline px-3 font-mono text-sm font-bold tabular-nums focus:border-crimson"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-espresso mb-1">
                    HPP per Porsi (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={menuForm.hpp}
                    onChange={(e) =>
                      setMenuForm({ ...menuForm, hpp: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-hairline px-3 font-mono text-sm font-bold tabular-nums focus:border-crimson"
                  />
                </div>
              </div>

              {/* Kalkulator Bantu HPP */}
              <div className="rounded-xl border border-hairline bg-cream/70 p-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setMenuForm({ ...menuForm, showCalc: !menuForm.showCalc })}
                  className="w-full flex items-center justify-between text-xs font-bold text-espresso cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Calculator className="w-4 h-4 text-crimson" />
                    <span>Kalkulator Bantu HPP (Bahan + Bumbu/Gas + Kemasan)</span>
                  </span>
                  <span className="text-crimson">{menuForm.showCalc ? 'Tutup' : 'Buka'}</span>
                </button>
                {menuForm.showCalc && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-espresso-muted mb-1">Bahan Utama</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={menuForm.calcMain}
                        onChange={(e) =>
                          applyHppCalc(e.target.value.replace(/\D/g, ''), menuForm.calcSpiceGas, menuForm.calcPackaging)
                        }
                        className="w-full min-h-[38px] rounded-lg border border-hairline bg-white px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-espresso-muted mb-1">Bumbu / Gas</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={menuForm.calcSpiceGas}
                        onChange={(e) =>
                          applyHppCalc(menuForm.calcMain, e.target.value.replace(/\D/g, ''), menuForm.calcPackaging)
                        }
                        className="w-full min-h-[38px] rounded-lg border border-hairline bg-white px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-espresso-muted mb-1">Kemasan</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={menuForm.calcPackaging}
                        onChange={(e) =>
                          applyHppCalc(menuForm.calcMain, menuForm.calcSpiceGas, e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full min-h-[38px] rounded-lg border border-hairline bg-white px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-cream border border-hairline px-4 py-3 flex items-center justify-between text-xs">
                <span className="text-espresso-muted font-medium">Margin Laba Kotor per Porsi</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    formMargin >= 0 ? 'text-emerald-brand' : 'text-crimson'
                  }`}
                >
                  {formatRp(formMargin)} ({formPct}%)
                </span>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.isBestSeller}
                    onChange={(e) => setMenuForm({ ...menuForm, isBestSeller: e.target.checked })}
                    className="w-4 h-4 accent-crimson"
                  />
                  <span>Favorit</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.isAvailable}
                    onChange={(e) => setMenuForm({ ...menuForm, isAvailable: e.target.checked })}
                    className="w-4 h-4 accent-crimson"
                  />
                  <span>Tersedia</span>
                </label>
              </div>
            </div>

            <div className="shrink-0 bg-white border-t border-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setMenuForm(null)}
                className="min-h-[46px] px-4 rounded-xl border border-hairline bg-white text-sm font-semibold text-espresso cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 min-h-[46px] rounded-xl btn-warmindo disabled:opacity-50 text-white text-sm font-bold shadow-sm cursor-pointer"
              >
                {isSubmitting ? 'Menyimpan...' : 'Simpan Menu'}
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {showImportModal && (
        <MenuImportModal
          existingMenus={state.menu}
          existingCategories={categories}
          quickCheckoutMenuIds={state.settings.quickCheckoutMenuIds}
          isDemoMode={isDemoMode}
          isSubmitting={isSubmitting}
          onClose={() => setShowImportModal(false)}
          onConfirmImport={async (params) => {
            const res = await bulkImportMenus(params);
            return Boolean(res);
          }}
          onErrorToast={(title, desc) => pushToast(title, 'error', desc)}
        />
      )}
    </div>
  );
}
