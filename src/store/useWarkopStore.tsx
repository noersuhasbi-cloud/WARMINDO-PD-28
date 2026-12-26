import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { buildDemoPack, createInitialState } from '../data/seed';
import {
  getEffectiveSupabaseConfig,
  loadConnectionConfig,
  saveConnectionConfig,
  testSupabaseConnection,
  type SupabaseHealthResult,
} from '../lib/supabaseClient';
import {
  AUTO_SYNC_INTERVAL_MS,
  buildCashFlowRow,
  buildLocalReportSummary,
  buildOrderRowFromOpenBill,
  buildOrderRowFromTransaction,
  cancelOpenBillInSupabase,
  clearDemoLocalCache,
  deleteDemoDataInSupabase,
  deleteMenuInSupabase,
  enqueueItem,
  flushOfflineQueue,
  isSyncLocked,
  loadDemoModeFlag,
  loadLastSyncedAt,
  loadModeCache,
  loadQueue,
  loadReportSnapshot,
  pullCloudSnapshot,
  pushCashFlowToSupabase,
  pushKasbonSettlementToSupabase,
  pushMenusToSupabase,
  pushOrderRowToSupabase,
  pushSettingsToSupabase,
  pushShiftToSupabase,
  retrySingleQueueItem,
  saveDemoModeFlag,
  saveLastSyncedAt,
  saveModeCache,
  saveQueue,
  saveReportSnapshot,
} from '../lib/syncEngine';
import type { ApiReportSummary } from '../services/apiClient';
import type {
  AppState,
  CashEntry,
  ConnectionConfig,
  ExpenseCategory,
  KasbonPayment,
  MenuItem,
  ModifierGroupName,
  ModifierGroupType,
  ModifierOption,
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
  loadError: string | null;
  syncQueue: OfflineQueueItem[];
  connectionConfig: ConnectionConfig;
  lastHealth: SupabaseHealthResult | null;
  lastSyncedAt: string | null;
  nextSyncAt: number | null;
  syncVersion: number;

  refreshAll: (modeOverride?: boolean) => Promise<void>;
  pushToast: (title: string, variant?: ToastMessage['variant'], description?: string) => void;
  dismissToast: (id: string) => void;

  // Demo Mode controls
  setDemoMode: (enabled: boolean) => Promise<void>;
  seedDemoData: () => Promise<boolean>;
  deleteDemoData: () => Promise<boolean>;

  // Offline Sync & Supabase Connection controls (ZERO-DELETE queue)
  updateConnectionConfig: (config: ConnectionConfig, options?: { silent?: boolean }) => void;
  testDatabaseConnection: () => Promise<SupabaseHealthResult>;
  syncNow: (options?: { silent?: boolean }) => Promise<void>;
  retryQueueItem: (queueId: string) => Promise<void>;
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

  // Reports Summary (Real-time synced state + WIB aggregation)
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

function canPushToSupabaseNow(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return getEffectiveSupabaseConfig().configured;
}

export function WarkopProvider({ children }: { children: React.ReactNode }) {
  const initialDemo = useMemo(() => loadDemoModeFlag(), []);
  const initialCache = useMemo(() => loadModeCache(initialDemo), [initialDemo]);
  const initialConfig = useMemo(() => loadConnectionConfig(), []);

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncQueue, setSyncQueue] = useState<OfflineQueueItem[]>(() => loadQueue());
  const [connectionConfig, setConnectionConfig] = useState<ConnectionConfig>(initialConfig);
  const [lastHealth, setLastHealth] = useState<SupabaseHealthResult | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [nextSyncAt, setNextSyncAt] = useState<number | null>(() =>
    initialConfig.autoSync ? Date.now() + AUTO_SYNC_INTERVAL_MS : null
  );
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const isDemoRef = useRef(isDemoMode);
  isDemoRef.current = isDemoMode;

  const isSyncingRef = useRef(false);
  const autoSyncRef = useRef(connectionConfig.autoSync);
  autoSyncRef.current = connectionConfig.autoSync;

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

  const markSyncedTimestamp = useCallback((iso?: string) => {
    const ts = iso ?? new Date().toISOString();
    saveLastSyncedAt(ts);
    setLastSyncedAt(ts);
  }, []);

  /**
   * Loads local cache immediately, then pulls latest snapshot directly from Supabase PostgreSQL.
   */
  const refreshAll = useCallback(async (modeOverride?: boolean) => {
    const demo = modeOverride ?? isDemoRef.current;
    const cached = loadModeCache(demo);
    setState(cached.state);
    setModifiers(cached.modifiers);

    if (!canPushToSupabaseNow()) {
      setLoadError(null);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const started = performance.now();
      const pulled = await pullCloudSnapshot(demo);
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      if (pulled) {
        if (isDemoRef.current === demo) {
          setState(pulled.state);
          setModifiers(pulled.modifiers);
        }
        setLastSyncedAt(pulled.syncedAt);
        setLastHealth({
          connected: true,
          database: 'connected',
          latencyMs,
          timestamp: pulled.syncedAt,
          message: `Terhubung ke PostgreSQL Cloud • ${latencyMs} ms`,
        });
        setSyncVersion((v) => v + 1);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menarik data dari PostgreSQL.';
      setLoadError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Two-Way Sync Cycle:
   * 1. Push pending offline queue strictly in FIFO dependency order (auto-migrating legacy payloads).
   * 2. Pull fresh cloud state from Supabase PostgreSQL so multi-device changes appear seamlessly.
   */
  const syncNow = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (isSyncingRef.current || isSyncLocked()) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silent) {
          pushToast(
            'Perangkat sedang offline',
            'warning',
            'Data tetap aman di antrean lokal dan akan terkirim otomatis saat online.'
          );
        }
        if (autoSyncRef.current) setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
        return;
      }

      const cfg = getEffectiveSupabaseConfig();
      if (!cfg.configured) {
        if (!silent) {
          pushToast(
            'Kredensial Supabase belum diisi',
            'warning',
            'Masukkan Supabase Project URL dan Anon Public Key di Pengaturan → Database & Sync.'
          );
        }
        if (autoSyncRef.current) setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        // Step A: PUSH pending offline queue (FIFO + idempotent UPSERT)
        const pushRes = await flushOfflineQueue((q) => setSyncQueue(q));

        // Step B: PULL latest cloud snapshot when connection is healthy
        let pullError: string | null = null;
        if (!pushRes.stoppedOffline && !pushRes.notConfigured) {
          try {
            const started = performance.now();
            const pulled = await pullCloudSnapshot(isDemoRef.current);
            const latencyMs = Math.max(1, Math.round(performance.now() - started));
            if (pulled) {
              setState(pulled.state);
              setModifiers(pulled.modifiers);
              setLastSyncedAt(pulled.syncedAt);
              setLastHealth({
                connected: true,
                database: 'connected',
                latencyMs,
                timestamp: pulled.syncedAt,
                message: `Terhubung ke PostgreSQL Cloud • ${latencyMs} ms`,
              });
              setSyncVersion((v) => v + 1);
            }
          } catch (err) {
            pullError = err instanceof Error ? err.message : 'Gagal menarik data terbaru dari Supabase.';
          }
        }

        if (autoSyncRef.current) {
          setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
        }

        if (!silent) {
          if (pushRes.remainingQueue.length === 0 && !pullError) {
            if (pushRes.syncedCount > 0) {
              pushToast(
                'Sinkronisasi selesai',
                'success',
                `${pushRes.syncedCount} perubahan terkirim ke PostgreSQL Cloud.`
              );
            } else {
              pushToast(
                'Data sudah sinkron',
                'success',
                'Data terbaru berhasil diperbarui dari PostgreSQL Cloud.'
              );
            }
          } else if (pushRes.stoppedOffline) {
            pushToast(
              'Koneksi terputus saat sinkron',
              'warning',
              `${pushRes.syncedCount} terkirim · ${pushRes.remainingQueue.length} tetap aman di antrean.`
            );
          } else if (pushRes.remainingQueue.length > 0) {
            pushToast(
              'Sebagian item gagal dikirim',
              'error',
              `${pushRes.syncedCount} terkirim · ${pushRes.remainingQueue.length} item perlu diperiksa di Monitor Sinkronisasi.`
            );
          } else if (pullError) {
            pushToast('Gagal menarik data terbaru', 'warning', pullError);
          }
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [pushToast]
  );

  const retryQueueItem = useCallback(
    async (queueId: string) => {
      if (isSyncingRef.current || isSyncLocked()) return;
      isSyncingRef.current = true;
      setIsSyncing(true);
      try {
        const res = await retrySingleQueueItem(queueId, (q) => setSyncQueue(q));
        if (res.ok) {
          const nowIso = new Date().toISOString();
          markSyncedTimestamp(nowIso);
          if (res.remainingQueue.length === 0 && canPushToSupabaseNow()) {
            try {
              const pulled = await pullCloudSnapshot(isDemoRef.current);
              if (pulled) {
                setState(pulled.state);
                setModifiers(pulled.modifiers);
                setLastSyncedAt(pulled.syncedAt);
              }
            } catch {
              // keep pushed success state
            }
          }
          setSyncVersion((v) => v + 1);
          pushToast('Item berhasil disinkronkan', 'success', 'Data sudah tersimpan di PostgreSQL Cloud.');
        } else {
          pushToast(
            'Gagal mengirim item',
            'error',
            res.errorMessage ?? 'Periksa koneksi Supabase dan coba lagi.'
          );
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [markSyncedTimestamp, pushToast]
  );

  // Scheduled Two-Way Auto-Sync every 2 minutes (120,000 ms)
  useEffect(() => {
    if (!connectionConfig.autoSync) {
      setNextSyncAt(null);
      return;
    }

    setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
    const intervalId = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
        return;
      }
      if (!getEffectiveSupabaseConfig().configured) {
        setNextSyncAt(Date.now() + AUTO_SYNC_INTERVAL_MS);
        return;
      }
      void syncNow({ silent: true });
    }, AUTO_SYNC_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [connectionConfig.autoSync, syncNow]);

  // Initial load: test connection + flush any pending queue + pull latest cloud snapshot
  useEffect(() => {
    let active = true;
    const boot = async () => {
      const cfg = getEffectiveSupabaseConfig();
      if (!cfg.configured) {
        if (active) {
          setLastHealth({
            connected: false,
            database: 'disconnected',
            latencyMs: 0,
            timestamp: new Date().toISOString(),
            message: 'Kredensial Supabase belum diisi',
          });
        }
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (active) {
          setLastHealth({
            connected: false,
            database: 'offline',
            latencyMs: 0,
            timestamp: new Date().toISOString(),
            message: 'Perangkat sedang offline. Mode lokal aktif.',
          });
        }
        return;
      }

      const health = await testSupabaseConnection();
      if (!active) return;
      setLastHealth(health);
      if (health.connected) {
        await syncNow({ silent: true });
      }
    };
    void boot();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Online / Offline listeners: recover & flush immediately when internet returns
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (getEffectiveSupabaseConfig().configured) {
        void syncNow({ silent: true });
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
  }, [syncNow]);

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
      const pack = buildDemoPack(generateUuid);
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
          quickCheckoutMenuIds: pack.quickCheckoutMenuIds,
        },
      };

      saveModeCache(true, demoState, pack.modifiers);
      saveDemoModeFlag(true);
      setIsDemoModeState(true);
      isDemoRef.current = true;
      setState(demoState);
      setModifiers(pack.modifiers);

      let savedOnline = false;
      if (canPushToSupabaseNow()) {
        try {
          await pushSettingsToSupabase(demoState.settings, undefined, pack.modifiers);
          await pushMenusToSupabase(pack.menus, true);
          await pushShiftToSupabase(pack.shift, true);
          for (const tx of pack.transactions) {
            await pushOrderRowToSupabase(buildOrderRowFromTransaction(tx, []));
          }
          for (const cf of pack.cashEntries) {
            await pushCashFlowToSupabase(cf, true);
          }
          markSyncedTimestamp();
          savedOnline = true;
        } catch {
          savedOnline = false;
        }
      }

      setSyncVersion((v) => v + 1);
      pushToast(
        'Data Demo Warkop PD 28 dimuat',
        'success',
        savedOnline
          ? 'Tersimpan terisolasi di PostgreSQL Supabase (is_demo = true).'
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
  }, [isSubmitting, state.settings, markSyncedTimestamp, pushToast]);

  const deleteDemoData = useCallback(async (): Promise<boolean> => {
    if (isSubmitting) return false;
    setIsSubmitting(true);
    try {
      if (canPushToSupabaseNow()) {
        try {
          await deleteDemoDataInSupabase();
        } catch {
          // Proceed clearing isolated local demo cache even if offline/unreachable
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
  }, [isSubmitting, state.settings, pushToast]);

  // --- CONNECTION & BACKUP CONTROLS ---
  const updateConnectionConfig = useCallback(
    (config: ConnectionConfig, options?: { silent?: boolean }) => {
      saveConnectionConfig(config);
      setConnectionConfig(config);
      if (!options?.silent) {
        pushToast('Konfigurasi Supabase disimpan', 'success');
      }
    },
    [pushToast]
  );

  const testDatabaseConnection = useCallback(async (): Promise<SupabaseHealthResult> => {
    const res = await testSupabaseConnection();
    setLastHealth(res);
    if (res.connected) {
      pushToast('Terhubung ke PostgreSQL Cloud', 'success', `${res.latencyMs} ms`);
      // Trigger immediate two-way sync so any queued items flush right away
      void syncNow({ silent: true });
    } else {
      pushToast('Koneksi Database Belum Terhubung', 'warning', res.message);
    }
    return res;
  }, [pushToast, syncNow]);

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

  // --- TRANSACTIONS & OPEN BILLS (Direct Supabase + Resilient Offline Queue) ---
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

        const orderRow = buildOrderRowFromTransaction(localTx, []);
        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushOrderRowToSupabase(orderRow);
            markSyncedTimestamp(nowIso);
            synced = true;
          } catch {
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
            payload: orderRow as unknown as Record<string, unknown>,
          });
        }

        setSyncVersion((v) => v + 1);
        pushToast(
          status === 'KASBON'
            ? `Kasbon atas nama ${customerOrTable} berhasil disimpan`
            : 'Transaksi berhasil',
          'success',
          synced
            ? `${localTx.invoiceNo} · Tersimpan di PostgreSQL`
            : `${localTx.invoiceNo} · Disimpan offline (antre sync)`
        );
        return localTx;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, activeShift, state.openBills, markSyncedTimestamp, queueMutation, pushToast]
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

        const orderRow = buildOrderRowFromOpenBill(localBill, activeShift?.id ?? null);
        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushOrderRowToSupabase(orderRow);
            markSyncedTimestamp(nowIso);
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
            payload: orderRow as unknown as Record<string, unknown>,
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
    [isSubmitting, activeShift, state.openBills, markSyncedTimestamp, queueMutation, pushToast]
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
        if (canPushToSupabaseNow()) {
          try {
            await cancelOpenBillInSupabase(billId);
            markSyncedTimestamp();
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
            label: `Batalkan Open Bill ${target?.tableOrName ?? ''}`,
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
    [state.openBills, markSyncedTimestamp, queueMutation, pushToast]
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
        const paidAtIso = nextStatus === 'paid' ? nowIso : tx.paidAt ?? null;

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

        const updatedTx: Transaction = {
          ...tx,
          paidAmount: nextPaid,
          kasbonStatus: nextStatus,
          paidAt: paidAtIso,
          settlementMethod: method,
        };

        const allPaymentsForTx = [
          localPayment,
          ...state.kasbonPayments.filter((p) => p.transactionId === tx.id),
        ];

        setState((prev) => ({
          ...prev,
          kasbonPayments: [localPayment, ...prev.kasbonPayments],
          transactions: prev.transactions.map((t) => (t.id === tx.id ? updatedTx : t)),
        }));

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushKasbonSettlementToSupabase({
              payment: localPayment,
              updatedTransaction: updatedTx,
              allPaymentsForTx,
            });
            markSyncedTimestamp(nowIso);
            synced = true;
          } catch {
            synced = false;
          }
        }

        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'SETTLE_KASBON',
            entityId: payId,
            label: `Bayar Kasbon ${tx.customerOrTable}`,
            amount: payVal,
            createdAt: nowIso,
            isDemo,
            payload: {
              ...localPayment,
              order_id: tx.id,
            } as unknown as Record<string, unknown>,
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
    [
      isSubmitting,
      state.transactions,
      state.kasbonPayments,
      activeShift,
      markSyncedTimestamp,
      queueMutation,
      pushToast,
    ]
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

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushShiftToSupabase(localShift, isDemo);
            markSyncedTimestamp(nowIso);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'UPSERT_SHIFT',
            entityId: shiftId,
            label: `Buka Shift ${safeName}`,
            amount: safeOpening,
            createdAt: nowIso,
            isDemo,
            payload: {
              id: shiftId,
              cashier_name: safeName,
              shift_type: resolvedType,
              opening_cash: safeOpening,
              opened_at: nowIso,
              is_demo: isDemo,
            },
          });
        }

        pushToast('Shift dibuka', 'success', synced ? safeName : `${safeName} · Antre sync offline`);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, state.settings.defaultShiftType, markSyncedTimestamp, queueMutation, pushToast]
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

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushShiftToSupabase(closed, isDemo);
            markSyncedTimestamp(nowIso);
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
            payload: {
              actual_closing_cash: safeActual,
              expected_closing_cash: summary.expectedClosingCash,
              difference: diff,
              notes: notes.trim(),
              closed_at: nowIso,
            },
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
    [activeShift, isSubmitting, getShiftSummary, markSyncedTimestamp, queueMutation, pushToast]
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

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushCashFlowToSupabase(localEntry, isDemo);
            markSyncedTimestamp(nowIso);
            synced = true;
          } catch {
            synced = false;
          }
        }
        if (!synced) {
          queueMutation({
            queueId: generateUuid(),
            action: 'CREATE_CASH_FLOW',
            entityId: id,
            label: `${entry.type === 'expense' ? 'Biaya' : 'Kas Masuk'}: ${desc}`,
            amount,
            createdAt: nowIso,
            isDemo,
            payload: buildCashFlowRow(localEntry, isDemo) as unknown as Record<string, unknown>,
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
    [isSubmitting, activeShift, markSyncedTimestamp, queueMutation, pushToast]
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

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushMenusToSupabase([localItem], isDemo);
            markSyncedTimestamp();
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
            payload: localItem as unknown as Record<string, unknown>,
          });
        }

        pushToast(item.id ? 'Menu diperbarui' : 'Menu ditambahkan', 'success', item.name);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, markSyncedTimestamp, queueMutation, pushToast]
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
        const changedMenus: MenuItem[] = [];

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
            changedMenus.push(updatedItem);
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
            changedMenus.push(createdItem);
            inserted += 1;
          }
        }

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
        if (canPushToSupabaseNow() && changedMenus.length > 0) {
          try {
            if (settingsChanged) {
              await pushSettingsToSupabase(nextSettings);
            }
            await pushMenusToSupabase(changedMenus, isDemo);
            markSyncedTimestamp();
            synced = true;
          } catch {
            synced = false;
          }
        }

        if (!synced && changedMenus.length > 0) {
          for (const item of changedMenus) {
            queueMutation({
              queueId: generateUuid(),
              action: 'UPSERT_MENU',
              entityId: item.id,
              label: `Menu: ${item.name}`,
              amount: item.sellPrice,
              createdAt: new Date().toISOString(),
              isDemo,
              payload: item as unknown as Record<string, unknown>,
            });
          }
        }

        if (settingsChanged && !synced) {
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

        const descParts = [
          addedCatCount > 0 ? `+${addedCatCount} kategori baru` : '',
          skipped > 0 ? `${skipped} dilewati` : '',
          quickCapped ? 'tombol cepat dibatasi 3 menu pertama' : '',
          !synced && changedMenus.length > 0 ? 'masuk antrean offline' : '',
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
    [isSubmitting, state.menu, state.settings, markSyncedTimestamp, queueMutation, pushToast]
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
        if (canPushToSupabaseNow()) {
          try {
            await deleteMenuInSupabase(menuId);
            markSyncedTimestamp();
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
    [state.menu, markSyncedTimestamp, queueMutation, pushToast]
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
        const nextMods = [...modifiers, mod];
        setModifiers(nextMods);

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushSettingsToSupabase(
              state.settings,
              isDemo ? undefined : nextMods,
              isDemo ? nextMods : undefined
            );
            markSyncedTimestamp();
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
            payload: mod as unknown as Record<string, unknown>,
          });
        }
        pushToast('Topping ditambahkan', 'success', mod.label);
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, modifiers, state.settings, markSyncedTimestamp, queueMutation, pushToast]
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
        const nextMods = modifiers.map((m) => (m.id === id ? updated : m));
        setModifiers(nextMods);

        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushSettingsToSupabase(
              state.settings,
              isDemo ? undefined : nextMods,
              isDemo ? nextMods : undefined
            );
            markSyncedTimestamp();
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
            payload: updated as unknown as Record<string, unknown>,
          });
        }
        pushToast('Topping diperbarui', 'success');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [modifiers, state.settings, markSyncedTimestamp, queueMutation, pushToast]
  );

  const deleteModifierItem = useCallback(
    async (id: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const isDemo = isDemoRef.current;
        const target = modifiers.find((m) => m.id === id);
        const nextMods = modifiers.filter((m) => m.id !== id);
        setModifiers(nextMods);
        let synced = false;
        if (canPushToSupabaseNow()) {
          try {
            await pushSettingsToSupabase(
              state.settings,
              isDemo ? undefined : nextMods,
              isDemo ? nextMods : undefined
            );
            markSyncedTimestamp();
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
    [modifiers, state.settings, markSyncedTimestamp, queueMutation, pushToast]
  );

  // --- REAL-TIME WIB REPORTING (Directly from synced Supabase + local state) ---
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

      const localSummary = buildLocalReportSummary({
        transactions: state.transactions,
        cashEntries: state.cashEntries,
        startKey,
        endKey,
        shiftId: params.shift_id,
        isDemo: demo,
      });

      if (state.transactions.length > 0 || state.cashEntries.length > 0) {
        saveReportSnapshot(demo, startKey, endKey, localSummary);
        return localSummary;
      }

      const cached = loadReportSnapshot(demo, startKey, endKey);
      return cached ?? localSummary;
    },
    [state.transactions, state.cashEntries]
  );

  // --- SETTINGS (Direct Supabase UPSERT to store_settings + categories) ---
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
      if (canPushToSupabaseNow()) {
        try {
          await pushSettingsToSupabase(merged);
          markSyncedTimestamp();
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
        synced ? 'Tersinkronisasi ke PostgreSQL Cloud.' : 'Tersimpan lokal (antre sync).'
      );
    },
    [state.settings, markSyncedTimestamp, queueMutation, pushToast]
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
      loadError,
      syncQueue,
      connectionConfig,
      lastHealth,
      lastSyncedAt,
      nextSyncAt,
      syncVersion,
      refreshAll,
      pushToast,
      dismissToast,
      setDemoMode,
      seedDemoData,
      deleteDemoData,
      updateConnectionConfig,
      testDatabaseConnection,
      syncNow,
      retryQueueItem,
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
      loadError,
      syncQueue,
      connectionConfig,
      lastHealth,
      lastSyncedAt,
      nextSyncAt,
      syncVersion,
      refreshAll,
      pushToast,
      dismissToast,
      setDemoMode,
      seedDemoData,
      deleteDemoData,
      updateConnectionConfig,
      testDatabaseConnection,
      syncNow,
      retryQueueItem,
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
