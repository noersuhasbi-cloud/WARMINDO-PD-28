import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { buildDemoPack, createInitialState, DEFAULT_SETTINGS } from '../data/seed';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import {
  apiClient,
  ApiError,
  loadConnectionConfig,
  saveConnectionConfig,
  type ApiExpense,
  type ApiKasbonPayment,
  type ApiMenu,
  type ApiModifier,
  type ApiOrder,
  type ApiOrderItem,
  type ApiReportSummary,
  type ApiShift,
  type HealthResult,
} from '../services/apiClient';
import {
  buildLocalReportSummary,
  clearDemoLocalCache,
  enqueueItem,
  flushOfflineQueue,
  loadDemoModeFlag,
  loadModeCache,
  loadQueue,
  loadReportSnapshot,
  saveDemoModeFlag,
  saveModeCache,
  saveQueue,
  saveReportSnapshot,
} from '../services/syncEngine';
import type {
  AppState,
  CashEntry,
  ConnectionConfig,
  ExpenseCategory,
  ImageKey,
  KasbonPayment,
  MenuCategory,
  MenuItem,
  ModifierGroupName,
  ModifierGroupType,
  ModifierOption,
  ModifierType,
  OfflineQueueItem,
  OpenBill,
  OrderItem,
  OrderType,
  PaymentMethod,
  ShiftRecord,
  ShiftType,
  StoreSettings,
  ToastMessage,
  Transaction,
} from '../types';
import { calcCartTotals, generateId, generateUuid, toLocalDateKey } from '../utils/format';
import type { ParsedMenuImportRow } from '../utils/menuExcel';

interface CheckoutPayload {
  items: OrderItem[];
  orderType: OrderType;
  customerOrTable: string;
  customerPhone?: string;
  discountType: 'rp' | 'percent';
  discountValue: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  note?: string;
  sourceOpenBillId?: string | null;
}

interface SaveOpenBillPayload {
  existingBillId?: string | null;
  tableOrName: string;
  orderType: OrderType;
  items: OrderItem[];
  discountType: 'rp' | 'percent';
  discountValue: number;
  note: string;
}

export interface ShiftSummary {
  openingCash: number;
  cashSales: number;
  qrisSales: number;
  kasbonSales: number;
  kasbonPaidCash: number;
  kasbonPaidQris: number;
  cashIn: number;
  cashExpense: number;
  transferExpense: number;
  expectedClosingCash: number;
  transactionCount: number;
}

interface WarkopContextValue {
  state: AppState;
  modifiers: ModifierOption[];
  activeShift: ShiftRecord | null;
  activeShiftSummary: ShiftSummary | null;
  shiftSummariesById: Record<string, ShiftSummary>;
  toasts: ToastMessage[];
  isLoading: boolean;
  isSubmitting: boolean;
  isSyncing: boolean;
  isOnline: boolean;
  isDemoMode: boolean;
  authRequired: boolean;
  currentUser: User | null;
  loadError: string | null;
  syncQueue: OfflineQueueItem[];
  connectionConfig: ConnectionConfig;
  lastHealth: HealthResult | null;
  syncVersion: number;

  refreshAll: (modeOverride?: boolean) => Promise<void>;
  handleGoogleSignIn: () => Promise<void>;
  handleSignOut: () => Promise<void>;
  pushToast: (title: string, variant?: ToastMessage['variant'], description?: string) => void;
  dismissToast: (id: string) => void;

  // Demo Mode controls
  setDemoMode: (enabled: boolean) => Promise<void>;
  seedDemoData: () => Promise<boolean>;
  deleteDemoData: () => Promise<boolean>;

  // Offline Sync & Connection controls
  updateConnectionConfig: (config: ConnectionConfig) => void;
  testCloudSqlConnection: () => Promise<HealthResult>;
  syncNow: () => Promise<void>;
  retryQueueItem: (queueId: string) => Promise<void>;
  removeQueueItem: (queueId: string) => void;
  exportEmergencyBackup: () => string;
  importEmergencyBackup: (jsonText: string) => boolean;

  // Transactions & Open Bills
  completeCheckout: (payload: CheckoutPayload) => Promise<Transaction | null>;
  saveOpenBill: (payload: SaveOpenBillPayload) => Promise<OpenBill | null>;
  deleteOpenBill: (billId: string) => Promise<boolean>;
  voidTransaction: (txId: string) => Promise<boolean>;

  // Kasbon
  payKasbon: (params: {
    transactionId: string;
    amount: number;
    method: 'tunai' | 'qris';
    note?: string;
  }) => Promise<boolean>;

  // Shift & Cashbook
  openShift: (cashierName: string, openingCash: number, shiftType?: ShiftType) => Promise<boolean>;
  closeShift: (actualClosingCash: number, notes: string) => Promise<ShiftRecord | null>;
  addCashEntry: (entry: {
    type: 'expense' | 'cash_in';
    category: ExpenseCategory | 'Tambahan Modal' | 'Lainnya';
    description: string;
    amount: number;
    paymentSource: 'tunai' | 'transfer';
  }) => Promise<boolean>;
  deleteCashEntry: (entryId: string) => Promise<boolean>;

  // Menu & Modifier CRUD
  upsertMenuItem: (item: Omit<MenuItem, 'id'> & { id?: string }) => Promise<boolean>;
  toggleMenuAvailability: (menuId: string) => Promise<boolean>;
  toggleMenuFavorite: (menuId: string) => Promise<boolean>;
  deleteMenuItem: (menuId: string) => Promise<boolean>;
  bulkImportMenus: (params: {
    rows: ParsedMenuImportRow[];
    duplicateMode: 'update' | 'skip';
    newCategories: string[];
  }) => Promise<{ inserted: number; updated: number; skipped: number; quickCapped: boolean } | null>;
  createModifierItem: (input: {
    groupName: ModifierGroupName;
    modifierType: ModifierGroupType;
    label: string;
    priceDelta: number;
    hppDelta: number;
  }) => Promise<boolean>;
  updateModifierItem: (
    id: string,
    patch: { label?: string; groupName?: ModifierGroupName; priceDelta?: number; hppDelta?: number; isAvailable?: boolean }
  ) => Promise<boolean>;
  deleteModifierItem: (id: string) => Promise<boolean>;

  // Reports Summary (Cloud SQL + Local-Merged fallback)
  fetchReportSummary: (params: {
    start?: string;
    end?: string;
    startKey?: string;
    endKey?: string;
    shift_id?: string;
  }) => Promise<ApiReportSummary | null>;

  // Settings
  updateSettings: (settings: Partial<StoreSettings>) => Promise<void>;

  // Helpers
  getShiftSummary: (shift: ShiftRecord) => ShiftSummary;
}

const WarkopContext = createContext<WarkopContextValue | null>(null);

function mapApiMenu(m: ApiMenu): MenuItem {
  return {
    id: m.id,
    name: m.name,
    category: m.category as MenuCategory,
    sortOrder: m.sort_order ?? 0,
    sellPrice: m.sell_price,
    hpp: m.hpp,
    modifierType: (m.modifier_type || m.modifier_group || 'none') as ModifierType,
    imageKey: (m.image_key || 'mie') as ImageKey,
    imageUrl: m.image_url ?? null,
    isBestSeller: m.is_best_seller,
    isAvailable: m.is_available,
    isQuickCheckout: m.is_quick_checkout,
    isDemo: m.is_demo,
  };
}

function mapApiModifier(mod: ApiModifier): ModifierOption {
  return {
    id: mod.id,
    modifierType: mod.modifier_type,
    groupName: mod.group_name,
    label: mod.label,
    priceDelta: mod.price_delta,
    hppDelta: mod.hpp_delta,
    sortOrder: mod.sort_order,
    isAvailable: mod.is_available,
    isDemo: mod.is_demo,
  };
}

function mapApiShift(s: ApiShift): ShiftRecord {
  return {
    id: s.id,
    cashierName: s.cashier_name,
    shiftType: s.shift_type ?? 'Pagi',
    openedAt: s.opened_at,
    closedAt: s.closed_at,
    openingCash: s.opening_cash,
    expectedClosingCash: s.expected_closing_cash,
    actualClosingCash: s.actual_closing_cash,
    difference: s.difference,
    notes: s.notes,
    isDemo: s.is_demo,
  };
}

function mapApiOrderItems(items: ApiOrderItem[]): OrderItem[] {
  return items.map((it) => ({
    lineId: it.id ?? generateId('line'),
    menuId: it.menu_id ?? '',
    name: it.name,
    category: (it.category || 'Mie & Telur') as MenuCategory,
    qty: it.qty,
    basePrice: it.base_price,
    baseHpp: it.base_hpp,
    modifierLabel: it.modifier_label,
    modifierPrice: it.modifier_price,
    modifierHpp: it.modifier_hpp,
    unitPriceSnapshot: it.unit_price_snapshot,
    unitHppSnapshot: it.unit_hpp_snapshot,
    totalHppSnapshot: it.total_hpp_snapshot,
    note: it.note,
  }));
}

function toApiOrderItems(items: OrderItem[]): ApiOrderItem[] {
  return items.map((it) => {
    const unitPriceSnapshot = it.basePrice + it.modifierPrice;
    const unitHppSnapshot = it.baseHpp + it.modifierHpp;
    const totalHppSnapshot = unitHppSnapshot * it.qty;
    return {
      menu_id: it.menuId || null,
      name: it.name,
      category: it.category,
      qty: it.qty,
      base_price: it.basePrice,
      base_hpp: it.baseHpp,
      modifier_label: it.modifierLabel,
      modifier_price: it.modifierPrice,
      modifier_hpp: it.modifierHpp,
      unit_price_snapshot: unitPriceSnapshot,
      unit_hpp_snapshot: unitHppSnapshot,
      total_hpp_snapshot: totalHppSnapshot,
      note: it.note,
    };
  });
}

function mapApiOrderToTransaction(o: ApiOrder): Transaction {
  return {
    id: o.id,
    invoiceNo: o.invoice_no,
    createdAt: o.created_at,
    paidAt: o.paid_at ?? null,
    shiftId: o.shift_id,
    orderType: o.order_type,
    customerOrTable: o.customer_or_table,
    customerPhone: o.customer_phone ?? undefined,
    items: mapApiOrderItems(o.items),
    subtotal: o.subtotal,
    discountType: o.discount_type,
    discountValue: o.discount_value,
    discountAmount: o.discount_amount,
    total: o.total,
    totalHpp: o.total_hpp,
    paymentMethod: (o.payment_method ?? 'tunai') as PaymentMethod,
    cashReceived: o.cash_received,
    changeAmount: o.change_amount,
    kasbonStatus: o.kasbon_status,
    paidAmount: o.paid_amount,
    settlementMethod: o.settlement_method ?? null,
    note: o.note || undefined,
    isDemo: o.is_demo,
  };
}

function mapApiOrderToOpenBill(o: ApiOrder): OpenBill {
  return {
    id: o.id,
    billCode: o.invoice_no,
    tableOrName: o.customer_or_table,
    orderType: o.order_type,
    items: mapApiOrderItems(o.items),
    discountType: o.discount_type,
    discountValue: o.discount_value,
    note: o.note,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    isDemo: o.is_demo,
  };
}

function mapApiExpense(e: ApiExpense): CashEntry {
  return {
    id: e.id,
    type: e.type,
    category: e.category as ExpenseCategory | 'Tambahan Modal' | 'Lainnya',
    description: e.description,
    amount: e.amount,
    paymentSource: e.payment_source,
    shiftId: e.shift_id,
    createdAt: e.created_at,
    isDemo: e.is_demo,
  };
}

function mapApiKasbonPayment(p: ApiKasbonPayment): KasbonPayment {
  return {
    id: p.id,
    transactionId: p.order_id,
    invoiceNo: p.invoice_no,
    customerName: p.customer_name,
    amount: p.amount,
    method: p.method,
    shiftId: p.shift_id,
    createdAt: p.created_at,
    note: p.note || undefined,
    isDemo: p.is_demo,
  };
}

function computeLocalShiftSummary(
  shift: ShiftRecord,
  transactions: Transaction[],
  cashEntries: CashEntry[],
  kasbonPayments: KasbonPayment[]
): ShiftSummary {
  const sTx = transactions.filter((t) => t.shiftId === shift.id);
  const sExp = cashEntries.filter((e) => e.shiftId === shift.id);
  const sPay = kasbonPayments.filter((p) => p.shiftId === shift.id);

  const cashSales = sTx.filter((t) => t.paymentMethod === 'tunai').reduce((s, t) => s + t.total, 0);
  const qrisSales = sTx.filter((t) => t.paymentMethod === 'qris').reduce((s, t) => s + t.total, 0);
  const kasbonSales = sTx.filter((t) => t.paymentMethod === 'kasbon').reduce((s, t) => s + t.total, 0);
  const kasbonPaidCash = sPay.filter((p) => p.method === 'tunai').reduce((s, p) => s + p.amount, 0);
  const kasbonPaidQris = sPay.filter((p) => p.method === 'qris').reduce((s, p) => s + p.amount, 0);
  const cashIn = sExp.filter((e) => e.type === 'cash_in' && e.paymentSource === 'tunai').reduce((s, e) => s + e.amount, 0);
  const cashExpense = sExp.filter((e) => e.type === 'expense' && e.paymentSource === 'tunai').reduce((s, e) => s + e.amount, 0);
  const transferExpense = sExp.filter((e) => e.type === 'expense' && e.paymentSource === 'transfer').reduce((s, e) => s + e.amount, 0);
  const expectedClosingCash = shift.openingCash + cashSales + kasbonPaidCash + cashIn - cashExpense;

  return {
    openingCash: shift.openingCash,
    cashSales,
    qrisSales,
    kasbonSales,
    kasbonPaidCash,
    kasbonPaidQris,
    cashIn,
    cashExpense,
    transferExpense,
    expectedClosingCash,
    transactionCount: sTx.length,
  };
}

function makeCode(prefix: 'PD28' | 'BL'): string {
  const dk = toLocalDateKey(new Date().toISOString()).replace(/-/g, '').slice(2);
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${dk}-${rnd}`;
}

export function WarkopProvider({ children }: { children: React.ReactNode }) {
  const initialDemo = useMemo(() => loadDemoModeFlag(), []);
  const initialCache = useMemo(() => loadModeCache(initialDemo), [initialDemo]);

  const [isDemoMode, setIsDemoModeState] = useState<boolean>(initialDemo);
  const [state, setState] = useState<AppState>(initialCache.state);
  const [modifiers, setModifiers] = useState<ModifierOption[]>(initialCache.modifiers);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncQueue, setSyncQueue] = useState<OfflineQueueItem[]>(() => loadQueue());
  const [connectionConfig, setConnectionConfig] = useState<ConnectionConfig>(() =>
    loadConnectionConfig()
  );
  const [lastHealth, setLastHealth] = useState<HealthResult | null>(null);
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const isDemoRef = useRef(isDemoMode);
  isDemoRef.current = isDemoMode;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, variant: ToastMessage['variant'] = 'success', description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, title, variant, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  // Persist local cache whenever state or modifiers change
  useEffect(() => {
    saveModeCache(isDemoMode, state, modifiers);
  }, [isDemoMode, state, modifiers]);

  const queueMutation = useCallback(
    (item: Omit<OfflineQueueItem, 'status' | 'attempts'>) => {
      const next = enqueueItem(item);
      setSyncQueue(next);
    },
    []
  );

  const refreshAll = useCallback(
    async (modeOverride?: boolean) => {
      const demo = modeOverride ?? isDemoRef.current;
      // Load local cache instantly so UI is snappy even offline
      const cached = loadModeCache(demo);
      setState(cached.state);
      setModifiers(cached.modifiers);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setLoadError(null);
        return;
      }

      setIsLoading(true);
      setLoadError(null);
      try {
        const [
          settingsRes,
          menusRes,
          modifiersRes,
          activeShiftRes,
          shiftsRes,
          ordersRes,
          expensesRes,
          paymentsRes,
        ] = await Promise.all([
          apiClient.getSettings().catch(() => null),
          apiClient.getMenus(demo),
          apiClient.getModifiers(demo),
          apiClient.getActiveShift(demo),
          apiClient.getShifts(demo),
          apiClient.getOrders('OPEN|PAID|KASBON', demo),
          apiClient.getExpenses(undefined, demo),
          apiClient.getKasbonPayments(demo),
        ]);

        setAuthRequired(false);

        // If there are pending local items for this mode, don't overwrite local state with stale server data
        const pendingForMode = loadQueue().filter((q) => q.isDemo === demo);
        if (pendingForMode.length > 0) {
          setLoadError(null);
          return;
        }

        const openBills = ordersRes.orders
          .filter((o) => o.status === 'OPEN')
          .map(mapApiOrderToOpenBill);
        const transactions = ordersRes.orders
          .filter((o) => o.status !== 'OPEN')
          .map(mapApiOrderToTransaction);

        const nextSettings: StoreSettings = {
          ...DEFAULT_SETTINGS,
          ...cached.state.settings,
          ...(settingsRes?.settings ?? {}),
        };

        const nextState: AppState = {
          ...cached.state,
          menu: menusRes.menus.map(mapApiMenu),
          openBills,
          transactions,
          cashEntries: expensesRes.expenses.map(mapApiExpense),
          kasbonPayments: paymentsRes.payments.map(mapApiKasbonPayment),
          shifts: shiftsRes.shifts.map(mapApiShift),
          activeShiftId: activeShiftRes.shift?.id ?? null,
          settings: nextSettings,
        };
        const nextMods = modifiersRes.modifiers.map(mapApiModifier);

        if (isDemoRef.current === demo) {
          setState(nextState);
          setModifiers(nextMods);
        }
        saveModeCache(demo, nextState, nextMods);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setAuthRequired(true);
          setLoadError(null);
        } else {
          const msg = error instanceof Error ? error.message : 'Mode Lokal Offline aktif.';
          setLoadError(msg);
        }
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const syncNow = useCallback(async () => {
    if (isSyncing) return;
    const currentQ = loadQueue();
    if (currentQ.length === 0) {
      await refreshAll();
      pushToast('Data sudah sinkron', 'success', 'Tidak ada antrean offline pending.');
      return;
    }

    setIsSyncing(true);
    try {
      const res = await flushOfflineQueue((q) => setSyncQueue(q));
      if (res.remainingQueue.length === 0) {
        setSyncVersion((v) => v + 1);
        await refreshAll();
        pushToast(
          'Sinkronisasi selesai',
          'success',
          `${res.syncedCount} perubahan terkirim ke Cloud SQL.`
        );
      } else if (res.stoppedOffline) {
        pushToast(
          'Koneksi terputus saat sinkron',
          'warning',
          `${res.syncedCount} terkirim · ${res.remainingQueue.length} tetap aman di antrean.`
        );
      } else {
        pushToast(
          'Sebagian data gagal dikirim',
          'error',
          `${res.failedCount} item perlu dicoba ulang di Tab 4 Pengaturan.`
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, refreshAll, pushToast]);

  const retryQueueItem = useCallback(
    async (_queueId: string) => {
      await syncNow();
    },
    [syncNow]
  );

  const removeQueueItem = useCallback(
    (queueId: string) => {
      const next = loadQueue().filter((q) => q.queueId !== queueId);
      saveQueue(next);
      setSyncQueue(next);
      pushToast('Item dihapus dari antrean', 'info');
    },
    [pushToast]
  );

  // Track online/offline & auto-sync when internet returns
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const cfg = loadConnectionConfig();
      if (cfg.autoSync && loadQueue().length > 0) {
        void syncNow();
      } else {
        void refreshAll();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow, refreshAll]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      void refreshAll();
    });
    return () => unsub();
  }, [refreshAll]);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      setAuthRequired(false);
      await refreshAll();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal login Google.';
      pushToast('Login dibatalkan', 'error', msg);
    }
  }, [pushToast, refreshAll]);

  const handleSignOut = useCallback(async () => {
    try {
      await logOut();
      setAuthRequired(true);
      pushToast('Berhasil keluar dari akun Google', 'info');
    } catch {
      pushToast('Gagal keluar', 'error');
    }
  }, [pushToast]);

  // --- DEMO MODE CONTROLS ---
  const setDemoMode = useCallback(
    async (enabled: boolean) => {
      saveDemoModeFlag(enabled);
      setIsDemoModeState(enabled);
      isDemoRef.current = enabled;
      await refreshAll(enabled);
      pushToast(
        enabled ? 'Mode Demo diaktifkan' : 'Kembali ke Mode Produksi',
        enabled ? 'warning' : 'success',
        enabled
          ? 'Data uji coba terpisah dari pembukuan asli.'
          : 'Menampilkan data pembukuan asli (is_demo = false).'
      );
    },
    [refreshAll, pushToast]
  );

  const seedDemoData = useCallback(async (): Promise<boolean> => {
    if (isSubmitting) return false;
    setIsSubmitting(true);
    try {
      // Build local demo pack first for instant fallback & quick checkout defaults
      const pack = buildDemoPack(generateUuid);
      let savedOnline = false;
      let quickIds = pack.quickCheckoutMenuIds;

      if (isOnline) {
        try {
          const res = await apiClient.seedDemoData();
          if (res.seeded) {
            savedOnline = true;
            if (Array.isArray(res.quick_checkout_menu_ids) && res.quick_checkout_menu_ids.length > 0) {
              quickIds = res.quick_checkout_menu_ids;
            }
          }
        } catch {
          savedOnline = false;
        }
      }

      if (savedOnline) {
        // Switch cache & refresh from Cloud SQL demo records
        saveDemoModeFlag(true);
        setIsDemoModeState(true);
        isDemoRef.current = true;
        await refreshAll(true);
        // Set quick checkout defaults on settings if empty
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            quickCheckoutMenuIds: prev.menu
              .filter((m) => m.name === 'Gorengan' || m.name === 'Kerupuk')
              .map((m) => m.id)
              .slice(0, 3),
          },
        }));
      } else {
        // Save isolated demo pack purely in local demo cache
        const demoState: AppState = {
          ...createInitialState(),
          menu: pack.menus,
          transactions: pack.transactions,
          openBills: [],
          cashEntries: pack.cashEntries,
          kasbonPayments: [],
          shifts: [pack.shift],
          activeShiftId: pack.shift.id,
          settings: {
            ...state.settings,
            quickCheckoutMenuIds: quickIds,
          },
        };
        saveModeCache(true, demoState, pack.modifiers);
        saveDemoModeFlag(true);
        setIsDemoModeState(true);
        isDemoRef.current = true;
        setState(demoState);
        setModifiers(pack.modifiers);
      }

      pushToast(
        'Data Demo Warkop PD 28 dimuat',
        'success',
        savedOnline
          ? 'Tersimpan terisolasi di Cloud SQL (is_demo = true).'
          : 'Tersimpan terisolasi di cache lokal browser.'
      );
      return true;
    } catch (error) {
      pushToast(
        'Gagal memuat data demo',
        'error',
        error instanceof Error ? error.message : undefined
      );
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, isOnline, state.settings, refreshAll, pushToast]);

  const deleteDemoData = useCallback(async (): Promise<boolean> => {
    if (isSubmitting) return false;
    setIsSubmitting(true);
    try {
      if (isOnline) {
        try {
          await apiClient.deleteDemoData();
        } catch {
          // Even if offline/unreachable, proceed clearing isolated local demo cache
        }
      }
      clearDemoLocalCache();
      setSyncQueue(loadQueue());
      if (isDemoRef.current) {
        const clean = createInitialState();
        clean.settings = { ...state.settings, quickCheckoutMenuIds: [] };
        setState(clean);
        setModifiers([]);
      }
      setSyncVersion((v) => v + 1);
      pushToast(
        'Semua data demo dihapus bersih',
        'info',
        'Data pembukuan produksi (is_demo = false) tetap 100% aman.'
      );
      return true;
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, isOnline, state.settings, pushToast]);

  // --- CONNECTION & BACKUP CONTROLS ---
  const updateConnectionConfig = useCallback(
    (config: ConnectionConfig) => {
      saveConnectionConfig(config);
      setConnectionConfig(config);
      pushToast('Konfigurasi koneksi disimpan', 'success');
    },
    [pushToast]
  );

  const testCloudSqlConnection = useCallback(async (): Promise<HealthResult> => {
    const res = await apiClient.checkHealth();
    setLastHealth(res);
    pushToast(
      res.connected ? 'Terhubung ke PostgreSQL' : 'Mode Lokal Offline',
      res.connected ? 'success' : 'warning',
      `${res.latencyMs} ms`
    );
    return res;
  }, [pushToast]);

  const exportEmergencyBackup = useCallback((): string => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'WARKOP PD 28 - WARMINDO',
        production: loadModeCache(false),
        demo: loadModeCache(true),
        offlineQueue: loadQueue(),
      },
      null,
      2
    );
  }, []);

  const importEmergencyBackup = useCallback(
    (jsonText: string): boolean => {
      try {
        const parsed = JSON.parse(jsonText) as {
          production?: { state?: AppState; modifiers?: ModifierOption[] };
          demo?: { state?: AppState; modifiers?: ModifierOption[] };
          offlineQueue?: OfflineQueueItem[];
        };
        if (!parsed.production?.state) {
          pushToast('Format file backup tidak valid', 'error');
          return false;
        }
        saveModeCache(false, parsed.production.state, parsed.production.modifiers ?? []);
        if (parsed.demo?.state) {
          saveModeCache(true, parsed.demo.state, parsed.demo.modifiers ?? []);
        }
        if (Array.isArray(parsed.offlineQueue)) {
          saveQueue(parsed.offlineQueue);
          setSyncQueue(parsed.offlineQueue);
        }
        const activeCache = loadModeCache(isDemoRef.current);
        setState(activeCache.state);
        setModifiers(activeCache.modifiers);
        pushToast('Backup darurat berhasil dipulihkan', 'success');
        return true;
      } catch {
        pushToast('Gagal membaca file JSON backup', 'error');
        return false;
      }
    },
    [pushToast]
  );

  // --- SHIFT SUMMARIES ---
  const shiftSummariesById = useMemo(() => {
    const map: Record<string, ShiftSummary> = {};
    for (const s of state.shifts) {
      map[s.id] = computeLocalShiftSummary(s, state.transactions, state.cashEntries, state.kasbonPayments);
    }
    return map;
  }, [state.shifts, state.transactions, state.cashEntries, state.kasbonPayments]);

  const getShiftSummary = useCallback(
    (shift: ShiftRecord): ShiftSummary =>
      shiftSummariesById[shift.id] ?? {
        openingCash: shift.openingCash,
        cashSales: 0,
        qrisSales: 0,
        kasbonSales: 0,
        kasbonPaidCash: 0,
        kasbonPaidQris: 0,
        cashIn: 0,
        cashExpense: 0,
        transferExpense: 0,
        expectedClosingCash: shift.openingCash,
        transactionCount: 0,
      },
    [shiftSummariesById]
  );

  const activeShift = useMemo(
    () => state.shifts.find((s) => s.id === state.activeShiftId && !s.closedAt) ?? null,
    [state.shifts, state.activeShiftId]
  );

  const activeShiftSummary = useMemo(
    () => (activeShift ? getShiftSummary(activeShift) : null),
    [activeShift, getShiftSummary]
  );

  // --- TRANSACTIONS & OPEN BILLS (Offline-First + Client UUID + Idempotency Key) ---
  const completeCheckout = useCallback(
    async (payload: CheckoutPayload): Promise<Transaction | null> => {
      if (isSubmitting) return null;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const status = payload.paymentMethod === 'kasbon' ? 'KASBON' : 'PAID';
        const nowIso = new Date().toISOString();
        const totals = calcCartTotals(payload.items, payload.discountType, payload.discountValue);
        const customerOrTable =
          payload.customerOrTable.trim() ||
          (payload.orderType === 'dine_in' ? 'Umum (Makan Sini)' : 'Umum (Bungkus)');
        const orderId = payload.sourceOpenBillId || generateUuid();
        const idempotencyKey = generateUuid();
        const existingBill = payload.sourceOpenBillId
          ? state.openBills.find((b) => b.id === payload.sourceOpenBillId)
          : undefined;
        const invoiceNo =
          existingBill && !existingBill.billCode.startsWith('BL-')
            ? existingBill.billCode
            : makeCode('PD28');
        const cashReceived =
          status === 'PAID' && payload.paymentMethod === 'tunai'
            ? Math.max(totals.total, Math.round(payload.cashReceived))
            : status === 'PAID'
              ? totals.total
              : 0;
        const changeAmount =
          status === 'PAID' && payload.paymentMethod === 'tunai'
            ? Math.max(0, cashReceived - totals.total)
            : 0;

        const lockedItems: OrderItem[] = payload.items.map((it) => {
          const up = it.basePrice + it.modifierPrice;
          const uh = it.baseHpp + it.modifierHpp;
          return {
            ...it,
            unitPriceSnapshot: up,
            unitHppSnapshot: uh,
            totalHppSnapshot: uh * it.qty,
          };
        });

        const localTx: Transaction = {
          id: orderId,
          invoiceNo,
          createdAt: nowIso,
          paidAt: status === 'PAID' ? nowIso : null,
          shiftId: activeShift?.id ?? null,
          orderType: payload.orderType,
          customerOrTable,
          customerPhone: payload.customerPhone?.trim() || undefined,
          items: lockedItems,
          subtotal: totals.subtotal,
          discountType: payload.discountType,
          discountValue: payload.discountValue,
          discountAmount: totals.discountAmount,
          total: totals.total,
          totalHpp: totals.totalHpp,
          paymentMethod: payload.paymentMethod,
          cashReceived,
          changeAmount,
          kasbonStatus: status === 'KASBON' ? 'unpaid' : 'none',
          paidAmount: status === 'PAID' ? totals.total : 0,
          note: payload.note?.trim() || undefined,
          isDemo,
        };

        // Optimistic local state update immediately
        setState((prev) => ({
          ...prev,
          openBills: payload.sourceOpenBillId
            ? prev.openBills.filter((b) => b.id !== payload.sourceOpenBillId)
            : prev.openBills,
          transactions: [localTx, ...prev.transactions.filter((t) => t.id !== localTx.id)],
        }));

        const apiItems = toApiOrderItems(lockedItems);
        const body = payload.sourceOpenBillId
          ? {
              status,
              shift_id: activeShift?.id ?? null,
              order_type: payload.orderType,
              customer_or_table: customerOrTable,
              customer_phone: payload.customerPhone?.trim() || '',
              discount_type: payload.discountType,
              discount_value: payload.discountValue,
              payment_method: payload.paymentMethod,
              cash_received: cashReceived,
              note: payload.note?.trim() || '',
              items: apiItems,
            }
          : {
              id: orderId,
              idempotency_key: idempotencyKey,
              invoice_no: invoiceNo,
              status,
              shift_id: activeShift?.id ?? null,
              order_type: payload.orderType,
              customer_or_table: customerOrTable,
              customer_phone: payload.customerPhone?.trim() || undefined,
              discount_type: payload.discountType,
              discount_value: payload.discountValue,
              payment_method: payload.paymentMethod,
              cash_received: cashReceived,
              note: payload.note?.trim() || undefined,
              is_demo: isDemo,
              created_at: nowIso,
              items: apiItems,
            };

        let synced = false;
        let finalTx: Transaction = localTx;
        if (isOnline) {
          try {
            const res = payload.sourceOpenBillId
              ? await apiClient.updateOrder(orderId, body as Parameters<typeof apiClient.updateOrder>[1])
              : await apiClient.createOrder(body as Parameters<typeof apiClient.createOrder>[0]);
            if (res?.order) {
              finalTx = mapApiOrderToTransaction(res.order);
              setState((prev) => ({
                ...prev,
                transactions: [finalTx, ...prev.transactions.filter((t) => t.id !== finalTx.id)],
              }));
            }
            synced = true;
          } catch (err) {
            if (err instanceof ApiError && err.status === 400) {
              setState((prev) => ({
                ...prev,
                transactions: prev.transactions.filter((t) => t.id !== localTx.id),
              }));
              pushToast('Gagal menyimpan transaksi', 'error', err.message);
              return null;
            }
            synced = false;
          }
        }

        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: payload.sourceOpenBillId ? 'UPDATE_ORDER' : 'CREATE_ORDER',
            entityId: orderId,
            label: `${customerOrTable} (${invoiceNo})`,
            amount: totals.total,
            createdAt: nowIso,
            isDemo,
            payload: body as unknown as Record<string, unknown>,
          });
        }

        setSyncVersion((v) => v + 1);
        pushToast(
          status === 'KASBON'
            ? `Kasbon atas nama ${customerOrTable} berhasil disimpan`
            : 'Transaksi berhasil',
          'success',
          synced
            ? `${finalTx.invoiceNo} · ${customerOrTable}`
            : `${finalTx.invoiceNo} · Disimpan offline (antre sync)`
        );
        return finalTx;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, activeShift, isOnline, state.openBills, queueMutation, pushToast]
  );

  const saveOpenBill = useCallback(
    async (payload: SaveOpenBillPayload): Promise<OpenBill | null> => {
      if (isSubmitting) return null;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const nowIso = new Date().toISOString();
        const billId = payload.existingBillId || generateUuid();
        const existing = payload.existingBillId
          ? state.openBills.find((b) => b.id === payload.existingBillId)
          : undefined;
        const billCode = existing?.billCode ?? makeCode('BL');
        const tableOrName = payload.tableOrName.trim() || 'Meja';
        const totals = calcCartTotals(payload.items, payload.discountType, payload.discountValue);

        const localBill: OpenBill = {
          id: billId,
          billCode,
          tableOrName,
          orderType: payload.orderType,
          items: payload.items.map((it) => ({
            ...it,
            unitPriceSnapshot: it.basePrice + it.modifierPrice,
            unitHppSnapshot: it.baseHpp + it.modifierHpp,
            totalHppSnapshot: (it.baseHpp + it.modifierHpp) * it.qty,
          })),
          discountType: payload.discountType,
          discountValue: payload.discountValue,
          note: payload.note.trim(),
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
          isDemo,
        };

        setState((prev) => ({
          ...prev,
          openBills: [localBill, ...prev.openBills.filter((b) => b.id !== billId)],
        }));

        const apiItems = toApiOrderItems(localBill.items);
        const body = payload.existingBillId
          ? {
              status: 'OPEN' as const,
              order_type: payload.orderType,
              customer_or_table: tableOrName,
              discount_type: payload.discountType,
              discount_value: payload.discountValue,
              note: payload.note.trim(),
              items: apiItems,
            }
          : {
              id: billId,
              idempotency_key: generateUuid(),
              invoice_no: billCode,
              status: 'OPEN' as const,
              shift_id: activeShift?.id ?? null,
              order_type: payload.orderType,
              customer_or_table: tableOrName,
              discount_type: payload.discountType,
              discount_value: payload.discountValue,
              payment_method: null,
              note: payload.note.trim(),
              is_demo: isDemo,
              created_at: nowIso,
              items: apiItems,
            };

        let synced = false;
        if (isOnline) {
          try {
            if (payload.existingBillId) {
              await apiClient.updateOrder(billId, body);
            } else {
              await apiClient.createOrder(body as Parameters<typeof apiClient.createOrder>[0]);
            }
            synced = true;
          } catch {
            synced = false;
          }
        }

        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: payload.existingBillId ? 'UPDATE_ORDER' : 'CREATE_ORDER',
            entityId: billId,
            label: `Open Bill ${tableOrName}`,
            amount: totals.total,
            createdAt: nowIso,
            isDemo,
            payload: body as unknown as Record<string, unknown>,
          });
        }

        pushToast(
          payload.existingBillId ? 'Open Bill diperbarui' : 'Open Bill disimpan',
          'warning',
          synced ? `${billCode} · ${tableOrName}` : `${billCode} · Antre sync offline`
        );
        return localBill;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, activeShift, isOnline, state.openBills, queueMutation, pushToast]
  );

  const deleteOpenBill = useCallback(
    async (billId: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const target = state.openBills.find((b) => b.id === billId);
        setState((prev) => ({
          ...prev,
          openBills: prev.openBills.filter((b) => b.id !== billId),
        }));
        let synced = false;
        if (isOnline) {
          try {
            await apiClient.deleteOrder(billId);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'DELETE_ORDER',
            entityId: billId,
            label: `Hapus Bill ${target?.tableOrName ?? ''}`,
            amount: 0,
            createdAt: new Date().toISOString(),
            isDemo,
            payload: { id: billId },
          });
        }
        pushToast('Open Bill dibatalkan', 'info');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [state.openBills, isOnline, queueMutation, pushToast]
  );

  const voidTransaction = useCallback(
    async (_txId: string): Promise<boolean> => {
      pushToast(
        'Transaksi bersifat permanen',
        'warning',
        'Riwayat transaksi tidak dapat dihapus demi keamanan pembukuan.'
      );
      return false;
    },
    [pushToast]
  );

  // --- KASBON ---
  const payKasbon = useCallback(
    async ({
      transactionId,
      amount,
      method,
      note,
    }: {
      transactionId: string;
      amount: number;
      method: 'tunai' | 'qris';
      note?: string;
    }): Promise<boolean> => {
      if (isSubmitting) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const tx = state.transactions.find((t) => t.id === transactionId);
        if (!tx) return false;
        const remaining = Math.max(0, tx.total - tx.paidAmount);
        const payVal = Math.min(remaining, Math.max(0, Math.round(amount)));
        if (payVal <= 0) return false;

        const nowIso = new Date().toISOString();
        const payId = generateUuid();
        const nextPaid = tx.paidAmount + payVal;
        const nextStatus = nextPaid >= tx.total ? 'paid' : 'partial';

        const localPayment: KasbonPayment = {
          id: payId,
          transactionId: tx.id,
          invoiceNo: tx.invoiceNo,
          customerName: tx.customerOrTable,
          amount: payVal,
          method,
          shiftId: activeShift?.id ?? null,
          createdAt: nowIso,
          note: note?.trim() || undefined,
          isDemo,
        };

        const paidAtIso = nextStatus === 'paid' ? nowIso : tx.paidAt ?? null;
        setState((prev) => ({
          ...prev,
          kasbonPayments: [localPayment, ...prev.kasbonPayments],
          transactions: prev.transactions.map((t) =>
            t.id === tx.id
              ? {
                  ...t,
                  paidAmount: nextPaid,
                  kasbonStatus: nextStatus,
                  paidAt: paidAtIso,
                  settlementMethod: method,
                }
              : t
          ),
        }));

        const body = {
          id: payId,
          idempotency_key: generateUuid(),
          order_id: tx.id,
          amount: payVal,
          method,
          shift_id: activeShift?.id ?? null,
          note: note?.trim() || '',
          is_demo: isDemo,
        };

        let synced = false;
        if (isOnline) {
          try {
            const res = await apiClient.createKasbonPayment(body);
            if (res?.payment) {
              const serverPayment = mapApiKasbonPayment(res.payment);
              setState((prev) => ({
                ...prev,
                kasbonPayments: [
                  serverPayment,
                  ...prev.kasbonPayments.filter((p) => p.id !== localPayment.id && p.id !== serverPayment.id),
                ],
                transactions: prev.transactions.map((t) =>
                  t.id === tx.id
                    ? {
                        ...t,
                        paidAmount: res.order_paid_amount ?? nextPaid,
                        kasbonStatus: res.order_kasbon_status ?? nextStatus,
                        paidAt: res.paid_at ?? paidAtIso,
                        settlementMethod: res.settlement_method ?? method,
                      }
                    : t
                ),
              }));
            }
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'KASBON_PAYMENT',
            entityId: payId,
            label: `Bayar Kasbon ${tx.customerOrTable}`,
            amount: payVal,
            createdAt: nowIso,
            isDemo,
            payload: body,
          });
        }

        setSyncVersion((v) => v + 1);
        pushToast(
          nextStatus === 'paid'
            ? `Kasbon ${tx.customerOrTable} lunas`
            : 'Cicilan kasbon tercatat',
          'success',
          synced ? `${tx.customerOrTable} · ${method.toUpperCase()}` : 'Disimpan offline (antre sync)'
        );
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, state.transactions, activeShift, isOnline, queueMutation, pushToast]
  );

  // --- SHIFTS & CASHBOOK ---
  const openShift = useCallback(
    async (cashierName: string, openingCash: number, shiftType?: ShiftType): Promise<boolean> => {
      if (isSubmitting) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const nowIso = new Date().toISOString();
        const shiftId = generateUuid();
        const resolvedType: ShiftType = shiftType ?? state.settings.defaultShiftType ?? 'Pagi';
        const safeOpening = Math.max(0, Math.round(openingCash));
        const safeName = cashierName.trim() || `Kasir Shift ${resolvedType}`;

        const localShift: ShiftRecord = {
          id: shiftId,
          cashierName: safeName,
          shiftType: resolvedType,
          openedAt: nowIso,
          closedAt: null,
          openingCash: safeOpening,
          expectedClosingCash: safeOpening,
          actualClosingCash: null,
          difference: null,
          notes: '',
          isDemo,
        };

        setState((prev) => ({
          ...prev,
          shifts: [localShift, ...prev.shifts],
          activeShiftId: shiftId,
        }));

        const body = {
          id: shiftId,
          cashier_name: safeName,
          shift_type: resolvedType,
          opening_cash: safeOpening,
          opened_at: nowIso,
          is_demo: isDemo,
        };

        let synced = false;
        if (isOnline) {
          try {
            await apiClient.openShift(body);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'OPEN_SHIFT',
            entityId: shiftId,
            label: `Buka Shift ${safeName}`,
            amount: safeOpening,
            createdAt: nowIso,
            isDemo,
            payload: body,
          });
        }

        pushToast('Shift dibuka', 'success', synced ? safeName : `${safeName} · Antre sync offline`);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, state.settings.defaultShiftType, isOnline, queueMutation, pushToast]
  );

  const closeShift = useCallback(
    async (actualClosingCash: number, notes: string): Promise<ShiftRecord | null> => {
      if (!activeShift || isSubmitting) return null;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const nowIso = new Date().toISOString();
        const summary = getShiftSummary(activeShift);
        const safeActual = Math.max(0, Math.round(actualClosingCash));
        const diff = safeActual - summary.expectedClosingCash;

        const closed: ShiftRecord = {
          ...activeShift,
          closedAt: nowIso,
          expectedClosingCash: summary.expectedClosingCash,
          actualClosingCash: safeActual,
          difference: diff,
          notes: notes.trim(),
        };

        setState((prev) => ({
          ...prev,
          shifts: prev.shifts.map((s) => (s.id === activeShift.id ? closed : s)),
          activeShiftId: null,
        }));

        const body = {
          actual_closing_cash: safeActual,
          notes: notes.trim(),
          closed_at: nowIso,
        };

        let synced = false;
        if (isOnline) {
          try {
            await apiClient.closeShift(activeShift.id, body);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'CLOSE_SHIFT',
            entityId: activeShift.id,
            label: `Tutup Shift ${activeShift.cashierName}`,
            amount: safeActual,
            createdAt: nowIso,
            isDemo,
            payload: body,
          });
        }

        pushToast(
          'Shift ditutup',
          diff === 0 ? 'success' : diff > 0 ? 'info' : 'warning',
          synced
            ? diff === 0
              ? 'Uang laci pas'
              : diff > 0
                ? 'Ada selisih lebih'
                : 'Ada selisih kurang'
            : 'Disimpan offline (antre sync)'
        );
        return closed;
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeShift, isSubmitting, getShiftSummary, isOnline, queueMutation, pushToast]
  );

  const addCashEntry = useCallback(
    async (entry: {
      type: 'expense' | 'cash_in';
      category: ExpenseCategory | 'Tambahan Modal' | 'Lainnya';
      description: string;
      amount: number;
      paymentSource: 'tunai' | 'transfer';
    }): Promise<boolean> => {
      if (isSubmitting) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const nowIso = new Date().toISOString();
        const id = generateUuid();
        const desc = entry.description.trim() || entry.category;
        const amount = Math.max(0, Math.round(entry.amount));

        const localEntry: CashEntry = {
          id,
          type: entry.type,
          category: entry.category,
          description: desc,
          amount,
          paymentSource: entry.paymentSource,
          shiftId: activeShift?.id ?? null,
          createdAt: nowIso,
          isDemo,
        };

        setState((prev) => ({
          ...prev,
          cashEntries: [localEntry, ...prev.cashEntries],
        }));

        const body = {
          id,
          idempotency_key: generateUuid(),
          type: entry.type,
          category: entry.category,
          description: desc,
          amount,
          payment_source: entry.paymentSource,
          shift_id: activeShift?.id ?? null,
          is_demo: isDemo,
          created_at: nowIso,
        };

        let synced = false;
        if (isOnline) {
          try {
            const res = await apiClient.createExpense(body);
            if (res?.expense) {
              const serverExp = mapApiExpense(res.expense);
              setState((prev) => ({
                ...prev,
                cashEntries: [
                  serverExp,
                  ...prev.cashEntries.filter((e) => e.id !== localEntry.id && e.id !== serverExp.id),
                ],
              }));
            }
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'CREATE_EXPENSE',
            entityId: id,
            label: `${entry.type === 'expense' ? 'Biaya' : 'Kas Masuk'}: ${desc}`,
            amount,
            createdAt: nowIso,
            isDemo,
            payload: body,
          });
        }

        setSyncVersion((v) => v + 1);
        pushToast(
          entry.type === 'expense' ? 'Pengeluaran dicatat' : 'Kas masuk dicatat',
          'success',
          synced ? desc : `${desc} · Antre sync offline`
        );
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, activeShift, isOnline, queueMutation, pushToast]
  );

  const deleteCashEntry = useCallback(
    async (_entryId: string): Promise<boolean> => {
      pushToast(
        'Catatan arus kas bersifat permanen',
        'warning',
        'Pengeluaran dan kas masuk tidak dapat dihapus. Catat entri penyeimbang jika ada koreksi.'
      );
      return false;
    },
    [pushToast]
  );

  // --- MENU & MODIFIER CRUD ---
  const upsertMenuItem = useCallback(
    async (item: Omit<MenuItem, 'id'> & { id?: string }): Promise<boolean> => {
      if (isSubmitting) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const id = item.id || generateUuid();
        const localItem: MenuItem = {
          ...item,
          id,
          isDemo,
        };

        setState((prev) => {
          const exists = prev.menu.some((m) => m.id === id);
          return {
            ...prev,
            menu: exists
              ? prev.menu.map((m) => (m.id === id ? localItem : m))
              : [...prev.menu, localItem],
          };
        });

        const payload: Omit<ApiMenu, 'created_at' | 'updated_at'> & { id: string } = {
          id,
          name: item.name,
          category: item.category,
          sort_order: item.sortOrder ?? 0,
          sell_price: item.sellPrice,
          hpp: item.hpp,
          modifier_type: item.modifierType,
          modifier_group: item.modifierType,
          image_key: item.imageKey,
          ...('imageUrl' in item ? { image_url: item.imageUrl ?? null } : {}),
          is_best_seller: Boolean(item.isBestSeller),
          is_available: item.isAvailable,
          is_quick_checkout: Boolean(item.isQuickCheckout),
          is_demo: isDemo,
        };

        let synced = false;
        if (isOnline) {
          try {
            await apiClient.createMenu(payload);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'UPSERT_MENU',
            entityId: id,
            label: `Menu: ${item.name}`,
            amount: item.sellPrice,
            createdAt: new Date().toISOString(),
            isDemo,
            payload,
          });
        }

        pushToast(item.id ? 'Menu diperbarui' : 'Menu ditambahkan', 'success', item.name);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, isOnline, queueMutation, pushToast]
  );

  const toggleMenuAvailability = useCallback(
    async (menuId: string): Promise<boolean> => {
      const target = state.menu.find((m) => m.id === menuId);
      if (!target) return false;
      return upsertMenuItem({ ...target, isAvailable: !target.isAvailable });
    },
    [state.menu, upsertMenuItem]
  );

  const toggleMenuFavorite = useCallback(
    async (menuId: string): Promise<boolean> => {
      const target = state.menu.find((m) => m.id === menuId);
      if (!target) return false;
      return upsertMenuItem({ ...target, isBestSeller: !target.isBestSeller });
    },
    [state.menu, upsertMenuItem]
  );

  const bulkImportMenus = useCallback(
    async ({
      rows,
      duplicateMode,
      newCategories,
    }: {
      rows: ParsedMenuImportRow[];
      duplicateMode: 'update' | 'skip';
      newCategories: string[];
    }): Promise<{ inserted: number; updated: number; skipped: number; quickCapped: boolean } | null> => {
      if (isSubmitting || rows.length === 0) return null;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const existingByKey = new Map<string, MenuItem>();
        for (const m of state.menu) {
          existingByKey.set(`${m.name.trim().toLowerCase()}::${m.category.trim().toLowerCase()}`, m);
        }

        const mergedCategories = [...state.settings.menuCategories];
        const catLower = new Set(mergedCategories.map((c) => c.trim().toLowerCase()));
        let addedCatCount = 0;
        for (const c of newCategories) {
          const clean = c.trim();
          if (clean && !catLower.has(clean.toLowerCase())) {
            mergedCategories.push(clean);
            catLower.add(clean.toLowerCase());
            addedCatCount += 1;
          }
        }

        let inserted = 0;
        let updated = 0;
        let skipped = 0;
        let quickCount = 0;
        let quickCapped = false;
        const newQuickIds: string[] = [];

        const nextMenusMap = new Map<string, MenuItem>(state.menu.map((m) => [m.id, m]));
        const apiItems: (Omit<ApiMenu, 'created_at' | 'updated_at'> & { id: string })[] = [];

        for (const row of rows) {
          if (row.status !== 'valid') continue;
          const matchKey = `${row.name.trim().toLowerCase()}::${row.category.trim().toLowerCase()}`;
          const existing = existingByKey.get(matchKey);

          let wantQuick = row.isQuickCheckout;
          if (wantQuick) {
            quickCount += 1;
            if (quickCount > 3) {
              wantQuick = false;
              quickCapped = true;
            }
          }

          if (existing) {
            if (duplicateMode === 'skip') {
              skipped += 1;
              continue;
            }
            const nextImageUrl =
              row.hasImageUrlColumn && row.imageUrl !== null ? row.imageUrl : existing.imageUrl ?? null;
            const updatedItem: MenuItem = {
              ...existing,
              name: row.name,
              category: row.category,
              sellPrice: row.sellPrice,
              hpp: row.hpp,
              modifierType: row.modifierGroup,
              imageKey: row.imageKey,
              imageUrl: nextImageUrl,
              isAvailable: row.isAvailable,
              isBestSeller: row.isBestSeller,
              isQuickCheckout: wantQuick,
              isDemo,
            };
            nextMenusMap.set(existing.id, updatedItem);
            if (wantQuick) newQuickIds.push(existing.id);
            apiItems.push({
              id: existing.id,
              name: updatedItem.name,
              category: updatedItem.category,
              sort_order: updatedItem.sortOrder ?? 0,
              sell_price: updatedItem.sellPrice,
              hpp: updatedItem.hpp,
              modifier_type: updatedItem.modifierType,
              modifier_group: updatedItem.modifierType,
              image_key: updatedItem.imageKey,
              ...(row.hasImageUrlColumn && row.imageUrl !== null ? { image_url: row.imageUrl } : {}),
              is_best_seller: Boolean(updatedItem.isBestSeller),
              is_available: updatedItem.isAvailable,
              is_quick_checkout: Boolean(updatedItem.isQuickCheckout),
              is_demo: isDemo,
            });
            updated += 1;
          } else {
            const newId = generateUuid();
            const createdItem: MenuItem = {
              id: newId,
              name: row.name,
              category: row.category,
              sortOrder: nextMenusMap.size,
              sellPrice: row.sellPrice,
              hpp: row.hpp,
              modifierType: row.modifierGroup,
              imageKey: row.imageKey,
              imageUrl: row.imageUrl ?? null,
              isAvailable: row.isAvailable,
              isBestSeller: row.isBestSeller,
              isQuickCheckout: wantQuick,
              isDemo,
            };
            existingByKey.set(matchKey, createdItem);
            nextMenusMap.set(newId, createdItem);
            if (wantQuick) newQuickIds.push(newId);
            apiItems.push({
              id: newId,
              name: createdItem.name,
              category: createdItem.category,
              sort_order: createdItem.sortOrder ?? 0,
              sell_price: createdItem.sellPrice,
              hpp: createdItem.hpp,
              modifier_type: createdItem.modifierType,
              modifier_group: createdItem.modifierType,
              image_key: createdItem.imageKey,
              image_url: createdItem.imageUrl ?? null,
              is_best_seller: Boolean(createdItem.isBestSeller),
              is_available: createdItem.isAvailable,
              is_quick_checkout: Boolean(createdItem.isQuickCheckout),
              is_demo: isDemo,
            });
            inserted += 1;
          }
        }

        // Keep existing quick checkout selections if Excel didn't specify any, otherwise merge capped to 3
        const finalQuickIds =
          newQuickIds.length > 0
            ? Array.from(new Set([...newQuickIds, ...state.settings.quickCheckoutMenuIds])).slice(0, 3)
            : state.settings.quickCheckoutMenuIds;

        const nextMenus = Array.from(nextMenusMap.values()).map((m) => ({
          ...m,
          isQuickCheckout: finalQuickIds.includes(m.id),
        }));

        const nextSettings: StoreSettings = {
          ...state.settings,
          menuCategories: mergedCategories,
          quickCheckoutMenuIds: finalQuickIds,
        };

        const settingsChanged =
          addedCatCount > 0 ||
          finalQuickIds.join(',') !== state.settings.quickCheckoutMenuIds.join(',');

        setState((prev) => ({
          ...prev,
          menu: nextMenus,
          settings: settingsChanged ? nextSettings : prev.settings,
        }));

        let synced = false;
        if (isOnline && apiItems.length > 0) {
          try {
            const res = await apiClient.bulkImportMenus({
              is_demo: isDemo,
              duplicate_mode: duplicateMode,
              items: apiItems,
            });
            if (res.menus?.length) {
              const serverMap = new Map(res.menus.map((m) => [m.id, mapApiMenu(m)]));
              setState((prev) => ({
                ...prev,
                menu: prev.menu.map((m) => serverMap.get(m.id) ?? m),
              }));
            }
            synced = true;
          } catch {
            synced = false;
          }
        }

        if (!synced && apiItems.length > 0) {
          for (const item of apiItems) {
            queueMutation({
              queueId: generateUuid(),
              action: 'UPSERT_MENU',
              entityId: item.id,
              label: `Menu: ${item.name}`,
              amount: item.sell_price,
              createdAt: new Date().toISOString(),
              isDemo,
              payload: item,
            });
          }
        }

        if (settingsChanged) {
          let settingsSynced = false;
          if (isOnline) {
            try {
              await apiClient.updateSettings(nextSettings);
              settingsSynced = true;
            } catch {
              settingsSynced = false;
            }
          }
          if (!settingsSynced) {
            queueMutation({
              queueId: generateUuid(),
              action: 'UPSERT_SETTINGS',
              entityId: 'default',
              label: 'Pengaturan Kategori & Quick Menu',
              amount: 0,
              createdAt: new Date().toISOString(),
              isDemo: false,
              payload: { settings: nextSettings },
            });
          }
        }

        const descParts = [
          addedCatCount > 0 ? `+${addedCatCount} kategori baru` : '',
          skipped > 0 ? `${skipped} dilewati` : '',
          quickCapped ? 'tombol cepat dibatasi 3 menu pertama' : '',
          !synced && apiItems.length > 0 ? 'masuk antrean offline' : '',
        ].filter(Boolean);

        pushToast(
          `Berhasil impor: ${inserted} menu baru, ${updated} menu diperbarui`,
          quickCapped ? 'warning' : 'success',
          descParts.join(' · ') || undefined
        );

        return { inserted, updated, skipped, quickCapped };
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, isOnline, state.menu, state.settings, queueMutation, pushToast]
  );

  const deleteMenuItem = useCallback(
    async (menuId: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const target = state.menu.find((m) => m.id === menuId);
        setState((prev) => ({
          ...prev,
          menu: prev.menu.filter((m) => m.id !== menuId),
          settings: {
            ...prev.settings,
            quickCheckoutMenuIds: prev.settings.quickCheckoutMenuIds.filter((id) => id !== menuId),
          },
        }));
        let synced = false;
        if (isOnline) {
          try {
            await apiClient.deleteMenu(menuId);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'DELETE_MENU',
            entityId: menuId,
            label: `Hapus Menu: ${target?.name ?? ''}`,
            amount: 0,
            createdAt: new Date().toISOString(),
            isDemo,
            payload: { id: menuId },
          });
        }
        pushToast('Menu dihapus', 'info');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [state.menu, isOnline, queueMutation, pushToast]
  );

  const createModifierItem = useCallback(
    async (input: {
      groupName: ModifierGroupName;
      modifierType: ModifierGroupType;
      label: string;
      priceDelta: number;
      hppDelta: number;
    }): Promise<boolean> => {
      if (isSubmitting || !input.label.trim()) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const id = generateUuid();
        const mod: ModifierOption = {
          id,
          groupName: input.groupName,
          modifierType: input.modifierType,
          label: input.label.trim(),
          priceDelta: Math.max(0, Math.round(input.priceDelta)),
          hppDelta: Math.max(0, Math.round(input.hppDelta)),
          sortOrder: modifiers.length + 1,
          isAvailable: true,
          isDemo,
        };
        setModifiers((prev) => [...prev, mod]);

        const payload = {
          id,
          group_name: mod.groupName,
          modifier_type: mod.modifierType,
          label: mod.label,
          price_delta: mod.priceDelta,
          hpp_delta: mod.hppDelta,
          sort_order: mod.sortOrder,
          is_available: true,
          is_demo: isDemo,
        };

        let synced = false;
        if (isOnline) {
          try {
            await apiClient.createModifier(payload);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'UPSERT_MODIFIER',
            entityId: id,
            label: `Topping: ${mod.label}`,
            amount: mod.priceDelta,
            createdAt: new Date().toISOString(),
            isDemo,
            payload,
          });
        }
        pushToast('Topping ditambahkan', 'success', mod.label);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, modifiers.length, isOnline, queueMutation, pushToast]
  );

  const updateModifierItem = useCallback(
    async (
      id: string,
      patch: {
        label?: string;
        groupName?: ModifierGroupName;
        priceDelta?: number;
        hppDelta?: number;
        isAvailable?: boolean;
      }
    ): Promise<boolean> => {
      const current = modifiers.find((m) => m.id === id);
      if (!current) return false;
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const updated: ModifierOption = {
          ...current,
          ...patch,
        };
        setModifiers((prev) => prev.map((m) => (m.id === id ? updated : m)));

        const payload = {
          id,
          group_name: updated.groupName ?? 'mie',
          modifier_type: updated.modifierType ?? 'mie_egg',
          label: updated.label,
          price_delta: updated.priceDelta,
          hpp_delta: updated.hppDelta,
          sort_order: updated.sortOrder ?? 0,
          is_available: updated.isAvailable !== false,
          is_demo: isDemo,
        };

        let synced = false;
        if (isOnline) {
          try {
            await apiClient.createModifier(payload);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'UPSERT_MODIFIER',
            entityId: id,
            label: `Topping: ${updated.label}`,
            amount: updated.priceDelta,
            createdAt: new Date().toISOString(),
            isDemo,
            payload,
          });
        }
        pushToast('Topping diperbarui', 'success');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [modifiers, isOnline, queueMutation, pushToast]
  );

  const deleteModifierItem = useCallback(
    async (id: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const target = modifiers.find((m) => m.id === id);
        setModifiers((prev) => prev.filter((m) => m.id !== id));
        let synced = false;
        if (isOnline) {
          try {
            await apiClient.deleteModifier(id);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'DELETE_MODIFIER',
            entityId: id,
            label: `Hapus Topping: ${target?.label ?? ''}`,
            amount: 0,
            createdAt: new Date().toISOString(),
            isDemo,
            payload: { id },
          });
        }
        pushToast('Topping dihapus', 'info');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [modifiers, isOnline, queueMutation, pushToast]
  );

  // --- LOCAL-MERGED REPORTING ---
  const fetchReportSummary = useCallback(
    async (params: {
      start?: string;
      end?: string;
      startKey?: string;
      endKey?: string;
      shift_id?: string;
    }): Promise<ApiReportSummary | null> => {
      const demo = isDemoRef.current;
      const startKey = params.startKey ?? '';
      const endKey = params.endKey ?? '';
      const pendingCount = loadQueue().filter((q) => q.isDemo === demo).length;

      // Always fetch fresh from Cloud SQL when online and queue is fully synced
      if (isOnline && pendingCount === 0) {
        try {
          const remote = await apiClient.getReportSummary({
            start: params.start,
            end: params.end,
            shift_id: params.shift_id,
            is_demo: demo,
          });
          saveReportSnapshot(demo, startKey, endKey, remote);
          return remote;
        } catch {
          // Fall through cleanly to local-merged report
        }
      }

      // Local-merged report: accurate real-time metrics from state (Cloud SQL snapshot + pending local mutations)
      const localSummary = buildLocalReportSummary({
        transactions: state.transactions,
        cashEntries: state.cashEntries,
        startKey,
        endKey,
        shiftId: params.shift_id,
        isDemo: demo,
      });

      // Keep cached snapshot if local state happens to be uninitialized while server snapshot existed
      const cached = loadReportSnapshot(demo, startKey, endKey);
      if (cached && state.transactions.length === 0 && state.cashEntries.length === 0 && pendingCount === 0) {
        return cached;
      }
      return localSummary;
    },
    [isOnline, state.transactions, state.cashEntries]
  );

  // --- SETTINGS (PUT /api/settings + local cache) ---
  const updateSettings = useCallback(
    async (partial: Partial<StoreSettings>) => {
      const merged: StoreSettings = {
        ...state.settings,
        ...partial,
      };
      setState((prev) => ({
        ...prev,
        settings: merged,
      }));

      let synced = false;
      if (isOnline) {
        try {
          await apiClient.updateSettings(merged);
          synced = true;
        } catch {
          synced = false;
        }
      }
      if (!synced) {
        queueMutation({
          queueId: generateUuid(),
          action: 'UPSERT_SETTINGS',
          entityId: 'default',
          label: 'Pengaturan Warung & Struk',
          amount: 0,
          createdAt: new Date().toISOString(),
          isDemo: false,
          payload: merged as unknown as Record<string, unknown>,
        });
      }
      pushToast(
        'Pengaturan disimpan',
        'success',
        synced ? 'Tersinkronisasi ke Cloud SQL.' : 'Tersimpan lokal (antre sync).'
      );
    },
    [state.settings, isOnline, queueMutation, pushToast]
  );

  const value = useMemo<WarkopContextValue>(
    () => ({
      state,
      modifiers,
      activeShift,
      activeShiftSummary,
      shiftSummariesById,
      toasts,
      isLoading,
      isSubmitting,
      isSyncing,
      isOnline,
      isDemoMode,
      authRequired,
      currentUser,
      loadError,
      syncQueue,
      connectionConfig,
      lastHealth,
      syncVersion,
      refreshAll,
      handleGoogleSignIn,
      handleSignOut,
      pushToast,
      dismissToast,
      setDemoMode,
      seedDemoData,
      deleteDemoData,
      updateConnectionConfig,
      testCloudSqlConnection,
      syncNow,
      retryQueueItem,
      removeQueueItem,
      exportEmergencyBackup,
      importEmergencyBackup,
      completeCheckout,
      saveOpenBill,
      deleteOpenBill,
      voidTransaction,
      payKasbon,
      openShift,
      closeShift,
      addCashEntry,
      deleteCashEntry,
      upsertMenuItem,
      toggleMenuAvailability,
      toggleMenuFavorite,
      deleteMenuItem,
      bulkImportMenus,
      createModifierItem,
      updateModifierItem,
      deleteModifierItem,
      fetchReportSummary,
      updateSettings,
      getShiftSummary,
    }),
    [
      state,
      modifiers,
      activeShift,
      activeShiftSummary,
      shiftSummariesById,
      toasts,
      isLoading,
      isSubmitting,
      isSyncing,
      isOnline,
      isDemoMode,
      authRequired,
      currentUser,
      loadError,
      syncQueue,
      connectionConfig,
      lastHealth,
      syncVersion,
      refreshAll,
      handleGoogleSignIn,
      handleSignOut,
      pushToast,
      dismissToast,
      setDemoMode,
      seedDemoData,
      deleteDemoData,
      updateConnectionConfig,
      testCloudSqlConnection,
      syncNow,
      retryQueueItem,
      removeQueueItem,
      exportEmergencyBackup,
      importEmergencyBackup,
      completeCheckout,
      saveOpenBill,
      deleteOpenBill,
      voidTransaction,
      payKasbon,
      openShift,
      closeShift,
      addCashEntry,
      deleteCashEntry,
      upsertMenuItem,
      toggleMenuAvailability,
      toggleMenuFavorite,
      deleteMenuItem,
      bulkImportMenus,
      createModifierItem,
      updateModifierItem,
      deleteModifierItem,
      fetchReportSummary,
      updateSettings,
      getShiftSummary,
    ]
  );

  return <WarkopContext.Provider value={value}>{children}</WarkopContext.Provider>;
}

export function useWarkop() {
  const ctx = useContext(WarkopContext);
  if (!ctx) {
    throw new Error('useWarkop harus digunakan di dalam WarkopProvider');
  }
  return ctx;
}
