/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  Store,
  ClipboardList,
  Wallet,
  BarChart3,
  Settings,
  FlaskConical,
} from 'lucide-react';
import { BillsView } from './components/BillsView';
import { KasirView } from './components/KasirView';
import { KeuanganView } from './components/KeuanganView';
import { SettingsView } from './components/SettingsView';
import { ShiftKasView } from './components/ShiftKasView';
import { ToastHost } from './components/ToastHost';
import { BauhausBackdrop, BauhausPatternSvg } from './components/BauhausPattern';
import { useWarkop, WarkopProvider } from './store/useWarkopStore';
import type { OpenBill, OrderItem, OrderType, TabKey } from './types';

function WarkopShell() {
  const { state, activeShift, isDemoMode, syncQueue } = useWarkop();
  const [tab, setTab] = useState<TabKey>('kasir');

  // Shared cart state so loading an Open Bill from Bill Aktif restores directly into Kasir
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [customerOrTable, setCustomerOrTable] = useState('');
  const [discountType, setDiscountType] = useState<'rp' | 'percent'>('rp');
  const [discountValue, setDiscountValue] = useState(0);
  const [editingBill, setEditingBill] = useState<OpenBill | null>(null);

  const handleLoadBillToCart = (bill: OpenBill) => {
    setCart(bill.items.map((i) => ({ ...i })));
    setOrderType(bill.orderType);
    setCustomerOrTable(bill.tableOrName);
    setDiscountType(bill.discountType);
    setDiscountValue(bill.discountValue);
    setEditingBill(bill);
    setTab('kasir');
  };

  const navItems: {
    key: TabKey;
    label: string;
    shortLabel: string;
    icon: typeof Store;
    badge?: number;
  }[] = [
    { key: 'kasir', label: 'Kasir POS', shortLabel: 'Kasir', icon: Store },
    {
      key: 'bills',
      label: 'Bill Aktif',
      shortLabel: 'Bill',
      icon: ClipboardList,
      badge: state.openBills.length > 0 ? state.openBills.length : undefined,
    },
    { key: 'shift', label: 'Kas & Shift', shortLabel: 'Shift', icon: Wallet },
    { key: 'keuangan', label: 'Keuangan', shortLabel: 'Keuangan', icon: BarChart3 },
    {
      key: 'settings',
      label: 'Pengaturan',
      shortLabel: 'Setting',
      icon: Settings,
      badge: syncQueue.length > 0 ? syncQueue.length : undefined,
    },
  ];

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-cream text-espresso flex flex-col md:flex-row">
      <BauhausBackdrop />

      {/* Desktop / Tablet Left Sidebar */}
      <aside className="hidden md:flex md:w-56 lg:w-60 shrink-0 flex-col bg-warmindo-sidebar text-white sticky top-0 h-screen select-none relative overflow-hidden z-20 shadow-lg">
        <BauhausPatternSvg
          opacityClass="opacity-[0.16]"
          className="absolute inset-0 w-full h-full"
        />
        <div className="relative z-10 px-5 pt-6 pb-5 border-b border-white/15">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gold text-espresso font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
              28
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight leading-tight truncate">
                WARKOP PD 28
              </p>
              <p className="text-[11px] text-gold font-semibold tracking-wide truncate">
                WARMINDO POS
              </p>
            </div>
          </div>
        </div>

        <nav className="relative z-10 flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-sm font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'btn-warmindo text-white shadow-md ring-1 ring-gold/40'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-gold' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-gold text-espresso font-mono text-[11px] font-extrabold tabular-nums flex items-center justify-center shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="relative z-10 px-4 py-4 border-t border-white/15">
          <button
            type="button"
            onClick={() => setTab('shift')}
            className="w-full text-left rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2.5 transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-white/75">Status Shift</p>
            <p className="text-xs font-bold text-white truncate mt-0.5">
              {activeShift ? activeShift.cashierName : 'Belum dibuka'}
            </p>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 min-w-0 overflow-x-hidden flex flex-col">
        {isDemoMode && (
          <div
            role="status"
            className="bg-gold text-espresso px-4 py-2 flex items-center justify-between gap-2 text-xs font-bold border-b border-amber-brand/40 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span className="truncate">
                MODE DEMO AKTIF — Data uji coba terpisah dari pembukuan asli
              </span>
            </div>
            {tab !== 'settings' && (
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="px-2.5 py-1 rounded-lg bg-espresso/10 hover:bg-espresso/20 text-[11px] font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                Kelola
              </button>
            )}
          </div>
        )}
        <div className="flex-1 min-w-0">
          {tab === 'kasir' && (
            <KasirView
              cart={cart}
              setCart={setCart}
              orderType={orderType}
              setOrderType={setOrderType}
              customerOrTable={customerOrTable}
              setCustomerOrTable={setCustomerOrTable}
              discountType={discountType}
              setDiscountType={setDiscountType}
              discountValue={discountValue}
              setDiscountValue={setDiscountValue}
              editingBill={editingBill}
              onClearEditingBill={() => setEditingBill(null)}
              onGoToShift={() => setTab('shift')}
            />
          )}
          {tab === 'bills' && (
            <BillsView
              onLoadBillToCart={handleLoadBillToCart}
              onGoToKasir={() => setTab('kasir')}
              onGoToShift={() => setTab('shift')}
            />
          )}
          {tab === 'shift' && <ShiftKasView />}
          {tab === 'keuangan' && <KeuanganView />}
          {tab === 'settings' && <SettingsView />}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-hairline shadow-[0_-4px_16px_-6px_rgba(43,12,16,0.1)] grid grid-cols-5 h-16 pb-[env(safe-area-inset-bottom)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors cursor-pointer ${
                active ? 'text-crimson' : 'text-espresso-muted hover:text-espresso'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-b-full bg-crimson"
                />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 2} />
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-gold text-espresso font-mono text-[9px] font-extrabold tabular-nums flex items-center justify-center shadow-xs">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className={`text-[10.5px] leading-none tracking-tight ${active ? 'font-bold' : 'font-medium'}`}>
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      <ToastHost />
    </div>
  );
}

export default function App() {
  return (
    <WarkopProvider>
      <WarkopShell />
    </WarkopProvider>
  );
}
