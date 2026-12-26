import { apiClient, ApiError, type ApiReportSummary } from './apiClient';
import type {
  AppState,
  CashEntry,
  ModifierOption,
  OfflineQueueItem,
  StoreSettings,
  SyncActionType,
  Transaction,
} from '../types';
import { createInitialState, DEFAULT_SETTINGS } from '../data/seed';
import { toLocalDateKey, wibHourFromIso } from '../utils/format';

const QUEUE_KEY = 'warkop_pd28_offline_sync_queue_v1';
const DEMO_MODE_KEY = 'warkop_pd28_is_demo_mode_v1';
const CACHE_PROD_KEY = 'warkop_pd28_cache_prod_v1';
const CACHE_DEMO_KEY = 'warkop_pd28_cache_demo_v1';
const REPORT_CACHE_PREFIX = 'warkop_pd28_report_cache_v1_';

export interface ModeLocalCache {
  state: AppState;
  modifiers: ModifierOption[];
  updatedAt: string;
}

const ACTION_PRIORITY: Record<SyncActionType, number> = {
  OPEN_SHIFT: 10,
  UPSERT_SETTINGS: 20,
  UPSERT_MENU: 30,
  DELETE_MENU: 35,
  UPSERT_MODIFIER: 40,
  DELETE_MODIFIER: 45,
  CREATE_ORDER: 50,
  UPDATE_ORDER: 55,
  DELETE_ORDER: 58,
  CREATE_EXPENSE: 60,
  DELETE_EXPENSE: 65,
  KASBON_PAYMENT: 70,
  CLOSE_SHIFT: 80,
};

export function loadDemoModeFlag(): boolean {
  try {
    return window.localStorage.getItem(DEMO_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveDemoModeFlag(enabled: boolean): void {
  try {
    window.localStorage.setItem(DEMO_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

function cacheKey(isDemo: boolean): string {
  return isDemo ? CACHE_DEMO_KEY : CACHE_PROD_KEY;
}

export function loadModeCache(isDemo: boolean): ModeLocalCache {
  try {
    const raw = window.localStorage.getItem(cacheKey(isDemo));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ModeLocalCache>;
      const base = createInitialState();
      return {
        state: {
          ...base,
          ...(parsed.state ?? {}),
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.state?.settings ?? {}),
          },
        },
        modifiers: Array.isArray(parsed.modifiers) ? parsed.modifiers : [],
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // ignore
  }
  return {
    state: createInitialState(),
    modifiers: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveModeCache(isDemo: boolean, state: AppState, modifiers: ModifierOption[]): void {
  try {
    const payload: ModeLocalCache = {
      state,
      modifiers,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(cacheKey(isDemo), JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function clearDemoLocalCache(): void {
  try {
    window.localStorage.removeItem(CACHE_DEMO_KEY);
    // Clear demo report snapshots
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(`${REPORT_CACHE_PREFIX}demo_`)) {
        window.localStorage.removeItem(k);
      }
    }
    // Remove queued items belonging to demo mode only
    const remaining = loadQueue().filter((q) => !q.isDemo);
    saveQueue(remaining);
  } catch {
    // ignore
  }
}

export function loadQueue(): OfflineQueueItem[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(queue: OfflineQueueItem[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

export function enqueueItem(item: Omit<OfflineQueueItem, 'status' | 'attempts'>): OfflineQueueItem[] {
  const existing = loadQueue();
  // Deduplicate exact entity updates for UPSERT_SETTINGS to keep queue compact
  const filtered =
    item.action === 'UPSERT_SETTINGS'
      ? existing.filter((q) => !(q.action === 'UPSERT_SETTINGS' && q.isDemo === item.isDemo))
      : existing;
  const next: OfflineQueueItem[] = [
    ...filtered,
    { ...item, status: 'pending', attempts: 0 },
  ];
  saveQueue(next);
  return next;
}

export function sortQueueFifo(queue: OfflineQueueItem[]): OfflineQueueItem[] {
  return [...queue].sort((a, b) => {
    const pa = ACTION_PRIORITY[a.action] ?? 99;
    const pb = ACTION_PRIORITY[b.action] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

async function dispatchQueueItem(item: OfflineQueueItem): Promise<void> {
  const p = item.payload;
  switch (item.action) {
    case 'OPEN_SHIFT':
      await apiClient.openShift(p as Parameters<typeof apiClient.openShift>[0]);
      break;
    case 'UPSERT_SETTINGS':
      await apiClient.updateSettings(p as unknown as StoreSettings);
      break;
    case 'UPSERT_MENU':
      await apiClient.createMenu(p as Parameters<typeof apiClient.createMenu>[0]);
      break;
    case 'DELETE_MENU':
      await apiClient.deleteMenu(item.entityId);
      break;
    case 'UPSERT_MODIFIER':
      await apiClient.createModifier(p as Parameters<typeof apiClient.createModifier>[0]);
      break;
    case 'DELETE_MODIFIER':
      await apiClient.deleteModifier(item.entityId);
      break;
    case 'CREATE_ORDER':
      await apiClient.createOrder(p as Parameters<typeof apiClient.createOrder>[0]);
      break;
    case 'UPDATE_ORDER':
      await apiClient.updateOrder(item.entityId, p as Parameters<typeof apiClient.updateOrder>[1]);
      break;
    case 'DELETE_ORDER':
      await apiClient.deleteOrder(item.entityId);
      break;
    case 'CREATE_EXPENSE':
      await apiClient.createExpense(p as Parameters<typeof apiClient.createExpense>[0]);
      break;
    case 'DELETE_EXPENSE':
      // Immutable ledger: ignore any legacy queued expense deletions safely
      break;
    case 'KASBON_PAYMENT':
      await apiClient.createKasbonPayment(p as Parameters<typeof apiClient.createKasbonPayment>[0]);
      break;
    case 'CLOSE_SHIFT':
      await apiClient.closeShift(item.entityId, p as Parameters<typeof apiClient.closeShift>[1]);
      break;
  }
}

export interface SyncFlushResult {
  syncedCount: number;
  failedCount: number;
  remainingQueue: OfflineQueueItem[];
  stoppedOffline: boolean;
}

/**
 * Processes offline_sync_queue strictly ONE BY ONE in dependency + FIFO order.
 * Only removes an item on HTTP 200 / 201 / 409 (already recorded / conflict safe).
 */
export async function flushOfflineQueue(
  onProgress?: (queue: OfflineQueueItem[]) => void
): Promise<SyncFlushResult> {
  const ordered = sortQueueFifo(loadQueue());
  if (ordered.length === 0) {
    return { syncedCount: 0, failedCount: 0, remainingQueue: [], stoppedOffline: false };
  }

  let syncedCount = 0;
  let failedCount = 0;
  let stoppedOffline = false;
  const remaining: OfflineQueueItem[] = [];

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (stoppedOffline) {
      remaining.push(item);
      continue;
    }

    try {
      await dispatchQueueItem(item);
      syncedCount += 1;
    } catch (err) {
      // HTTP 409 means server already has this record safely (idempotent)
      if (err instanceof ApiError && err.status === 409) {
        syncedCount += 1;
        continue;
      }

      const isNetworkDown =
        err instanceof ApiError && (err.status === 0 || err.status === 502 || err.status === 503);

      failedCount += 1;
      remaining.push({
        ...item,
        status: 'failed',
        attempts: item.attempts + 1,
        errorMessage: err instanceof Error ? err.message : 'Gagal mengirim ke Cloud SQL.',
      });

      if (isNetworkDown) {
        stoppedOffline = true;
      }
    }

    const snapshot = [...remaining, ...ordered.slice(i + 1)];
    saveQueue(snapshot);
    onProgress?.(snapshot);
  }

  saveQueue(remaining);
  onProgress?.(remaining);

  return { syncedCount, failedCount, remainingQueue: remaining, stoppedOffline };
}

function reportCacheKey(isDemo: boolean, startKey: string, endKey: string): string {
  return `${REPORT_CACHE_PREFIX}${isDemo ? 'demo_' : 'prod_'}${startKey || 'all'}_${endKey || 'all'}`;
}

export function saveReportSnapshot(
  isDemo: boolean,
  startKey: string,
  endKey: string,
  summary: ApiReportSummary
): void {
  try {
    window.localStorage.setItem(
      reportCacheKey(isDemo, startKey, endKey),
      JSON.stringify(summary)
    );
  } catch {
    // ignore
  }
}

export function loadReportSnapshot(
  isDemo: boolean,
  startKey: string,
  endKey: string
): ApiReportSummary | null {
  try {
    const raw = window.localStorage.getItem(reportCacheKey(isDemo, startKey, endKey));
    if (!raw) return null;
    return JSON.parse(raw) as ApiReportSummary;
  } catch {
    return null;
  }
}

/**
 * Local-Merged Financial Report computation:
 * Produces accurate WIB-aligned metrics directly from current local state
 * (which already reflects Cloud SQL snapshot + optimistic offline mutations).
 */
export function buildLocalReportSummary(params: {
  transactions: Transaction[];
  cashEntries: CashEntry[];
  startKey: string;
  endKey: string;
  shiftId?: string;
  isDemo: boolean;
}): ApiReportSummary {
  const { transactions, cashEntries, startKey, endKey, shiftId, isDemo } = params;

  const filteredTx = transactions.filter((t) => {
    if (shiftId && t.shiftId !== shiftId) return false;
    const key = toLocalDateKey(t.createdAt);
    if (!key) return false;
    if (startKey && key < startKey) return false;
    if (endKey && key > endKey) return false;
    return true;
  });

  const filteredExp = cashEntries.filter((e) => {
    if (e.type !== 'expense') return false;
    if (shiftId && e.shiftId !== shiftId) return false;
    const key = toLocalDateKey(e.createdAt);
    if (!key) return false;
    if (startKey && key < startKey) return false;
    if (endKey && key > endKey) return false;
    return true;
  });

  const omzet = filteredTx.reduce((s, o) => s + o.total, 0);
  const totalHpp = filteredTx.reduce((s, o) => s + o.totalHpp, 0);
  const labaKotor = omzet - totalHpp;
  const totalExpense = filteredExp.reduce((s, e) => s + e.amount, 0);
  const labaBersih = labaKotor - totalExpense;
  const unpaidKasbon = transactions
    .filter((o) => o.paymentMethod === 'kasbon')
    .reduce((s, o) => s + Math.max(0, o.total - o.paidAmount), 0);

  const paymentBreakdown = { tunai: 0, qris: 0, kasbon: 0 };
  const dailyMap: Record<string, { key: string; omzet: number; laba_bersih: number; biaya: number }> = {};
  const hourlyMap: Record<number, { hour: number; count: number; omzet: number }> = {};
  const menuMap: Record<string, { name: string; qty: number; revenue: number; profit: number }> = {};

  for (const o of filteredTx) {
    if (o.paymentMethod === 'tunai') paymentBreakdown.tunai += o.total;
    else if (o.paymentMethod === 'qris') paymentBreakdown.qris += o.total;
    else if (o.paymentMethod === 'kasbon') paymentBreakdown.kasbon += o.total;

    const dk = toLocalDateKey(o.createdAt);
    if (!dailyMap[dk]) dailyMap[dk] = { key: dk, omzet: 0, laba_bersih: 0, biaya: 0 };
    dailyMap[dk].omzet += o.total;
    dailyMap[dk].laba_bersih += o.total - o.totalHpp;

    const hour = wibHourFromIso(o.createdAt);
    if (!hourlyMap[hour]) hourlyMap[hour] = { hour, count: 0, omzet: 0 };
    hourlyMap[hour].count += 1;
    hourlyMap[hour].omzet += o.total;

    for (const it of o.items) {
      if (!menuMap[it.name]) menuMap[it.name] = { name: it.name, qty: 0, revenue: 0, profit: 0 };
      const unitPrice = it.unitPriceSnapshot ?? it.basePrice + it.modifierPrice;
      const lineRev = unitPrice * it.qty;
      const lineHpp = it.totalHppSnapshot ?? (it.baseHpp + it.modifierHpp) * it.qty;
      menuMap[it.name].qty += it.qty;
      menuMap[it.name].revenue += lineRev;
      menuMap[it.name].profit += lineRev - lineHpp;
    }
  }

  for (const e of filteredExp) {
    const dk = toLocalDateKey(e.createdAt);
    if (!dailyMap[dk]) dailyMap[dk] = { key: dk, omzet: 0, laba_bersih: 0, biaya: 0 };
    dailyMap[dk].biaya += e.amount;
    dailyMap[dk].laba_bersih -= e.amount;
  }

  return {
    timezone: 'Asia/Jakarta',
    is_demo: isDemo,
    omzet,
    total_hpp: totalHpp,
    laba_kotor: labaKotor,
    total_expense: totalExpense,
    laba_bersih: labaBersih,
    unpaid_kasbon: unpaidKasbon,
    tx_count: filteredTx.length,
    payment_breakdown: paymentBreakdown,
    daily_series: Object.values(dailyMap).sort((a, b) => a.key.localeCompare(b.key)),
    hourly_traffic: Object.values(hourlyMap).sort((a, b) => a.hour - b.hour),
    menu_recap: Object.values(menuMap).sort((a, b) => b.qty - a.qty),
    expenses: filteredExp.map((e) => ({
      id: e.id,
      idempotency_key: `local-${e.id}`,
      type: e.type,
      category: e.category,
      description: e.description,
      amount: e.amount,
      payment_source: e.paymentSource,
      shift_id: e.shiftId,
      is_demo: isDemo,
      created_at: e.createdAt,
    })),
    generated_at: new Date().toISOString(),
  };
}
