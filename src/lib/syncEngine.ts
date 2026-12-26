import { DEFAULT_SETTINGS, createInitialState } from '../data/seed';
import type { ApiReportSummary } from '../services/apiClient';
import type {
  AppState,
  CashEntry,
  ExpenseCategory,
  ImageKey,
  KasbonPayment,
  KasbonStatus,
  MenuCategory,
  MenuItem,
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
  SyncActionType,
  Transaction,
} from '../types';
import { calcCartTotals, generateId, toLocalDateKey, wibHourFromIso } from '../utils/format';
import {
  formatSupabaseError,
  getEffectiveSupabaseConfig,
  getSupabaseClient,
  isNetworkOfflineError,
} from './supabaseClient';

export const AUTO_SYNC_INTERVAL_MS = 120_000; // Tepat setiap 2 menit

const QUEUE_KEY = 'warkop_pd28_offline_queue_v1';
const CACHE_PROD_KEY = 'warkop_pd28_cache_prod_v1';
const CACHE_DEMO_KEY = 'warkop_pd28_cache_demo_v1';
const DEMO_FLAG_KEY = 'warkop_pd28_demo_mode_v1';
const REPORT_CACHE_PREFIX = 'warkop_pd28_report_cache_v1_';
const LAST_SYNC_KEY = 'warkop_pd28_last_synced_at_v1';

/** Strict FIFO relational dependency priority */
const ACTION_PRIORITY: Record<SyncActionType, number> = {
  UPSERT_SETTINGS: 1,
  UPSERT_CATEGORY: 2,
  UPSERT_MENU: 3,
  DELETE_MENU: 3,
  UPSERT_MODIFIER: 3,
  DELETE_MODIFIER: 3,
  OPEN_SHIFT: 4,
  UPSERT_SHIFT: 4,
  CREATE_ORDER: 5,
  UPDATE_ORDER: 5,
  DELETE_ORDER: 5,
  SETTLE_KASBON: 6,
  KASBON_PAYMENT: 6,
  CREATE_CASH_FLOW: 7,
  CREATE_EXPENSE: 7,
  DELETE_EXPENSE: 7,
  CLOSE_SHIFT: 8,
};

export interface CachedModeBundle {
  state: AppState;
  modifiers: ModifierOption[];
  updatedAt: string;
}

export function loadLastSyncedAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY) || null;
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(iso: string): void {
  try {
    window.localStorage.setItem(LAST_SYNC_KEY, iso);
  } catch {
    // ignore
  }
}

export function loadDemoModeFlag(): boolean {
  try {
    return window.localStorage.getItem(DEMO_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveDemoModeFlag(isDemo: boolean): void {
  try {
    window.localStorage.setItem(DEMO_FLAG_KEY, isDemo ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function loadModeCache(isDemo: boolean): CachedModeBundle {
  const key = isDemo ? CACHE_DEMO_KEY : CACHE_PROD_KEY;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CachedModeBundle>;
      if (parsed.state) {
        return {
          state: {
            ...createInitialState(),
            ...parsed.state,
            settings: {
              ...DEFAULT_SETTINGS,
              ...(parsed.state.settings ?? {}),
            },
          },
          modifiers: Array.isArray(parsed.modifiers) ? parsed.modifiers : [],
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        };
      }
    }
  } catch {
    // ignore cache corruption
  }
  return {
    state: createInitialState(),
    modifiers: [],
    updatedAt: new Date(0).toISOString(),
  };
}

export function saveModeCache(isDemo: boolean, state: AppState, modifiers: ModifierOption[]): void {
  const key = isDemo ? CACHE_DEMO_KEY : CACHE_PROD_KEY;
  try {
    const bundle: CachedModeBundle = {
      state,
      modifiers,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(bundle));
  } catch {
    // ignore quota error
  }
}

export function clearDemoLocalCache(): void {
  try {
    window.localStorage.removeItem(CACHE_DEMO_KEY);
    // Only demo items (isDemo === true) may be cleared during Demo Reset
    const remaining = loadQueue().filter((item) => !item.isDemo);
    saveQueue(remaining);
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(`${REPORT_CACHE_PREFIX}demo_`)) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export function loadQueue(): OfflineQueueItem[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineQueueItem[];
    return Array.isArray(parsed) ? parsed : [];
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
  // Deduplicate exact UPSERT_SETTINGS updates to keep queue clean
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

// ============================================================================
// SUPABASE ROW MAPPERS (Direct PostgreSQL <-> POS Domain Models)
// ============================================================================

function makeCategoryId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `cat-${slug || 'umum'}`;
}

export function buildSettingsRow(
  settings: StoreSettings,
  modifiersProd?: ModifierOption[],
  modifiersDemo?: ModifierOption[]
) {
  const prodMods = modifiersProd ?? loadModeCache(false).modifiers;
  const demoMods = modifiersDemo ?? loadModeCache(true).modifiers;
  return {
    id: 'default',
    store_name: settings.storeName,
    address: settings.address,
    phone: settings.phone,
    receipt_footer: settings.receiptFooter,
    tables_json: {
      tagline: settings.tagline,
      operatingHours: settings.operatingHours,
      indoorTableCount: settings.indoorTableCount,
      outdoorTableCount: settings.outdoorTableCount,
      defaultShiftType: settings.defaultShiftType,
      defaultOpeningCash: settings.defaultOpeningCash,
      paperWidth: settings.paperWidth,
      showPaymentInfoOnReceipt: settings.showPaymentInfoOnReceipt,
      receiptPaymentInfo: settings.receiptPaymentInfo,
      menuCategories: settings.menuCategories,
      quickCheckoutMenuIds: settings.quickCheckoutMenuIds,
      modifiers_prod: prodMods,
      modifiers_demo: demoMods,
    },
    updated_at: new Date().toISOString(),
  };
}

export function buildCategoryRows(menuCategories: string[]) {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const rows: {
    id: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    updated_at: string;
  }[] = [];

  menuCategories.forEach((rawName, idx) => {
    const name = rawName.trim();
    if (!name) return;
    let id = makeCategoryId(name);
    if (seen.has(id)) id = `${id}-${idx}`;
    seen.add(id);
    rows.push({
      id,
      name,
      sort_order: idx,
      is_active: true,
      updated_at: now,
    });
  });
  return rows;
}

export function buildMenuRow(item: MenuItem, isDemo: boolean) {
  return {
    id: item.id,
    category_id: makeCategoryId(item.category),
    name: item.name,
    price: Math.max(0, Math.round(item.sellPrice)),
    hpp: Math.max(0, Math.round(item.hpp)),
    image_url: item.imageUrl ?? null,
    is_available: item.isAvailable !== false,
    modifiers_json: {
      category: item.category,
      sort_order: item.sortOrder ?? 0,
      modifier_type: item.modifierType ?? 'none',
      image_key: item.imageKey ?? 'mie',
      is_best_seller: Boolean(item.isBestSeller),
      is_quick_checkout: Boolean(item.isQuickCheckout),
    },
    is_demo: Boolean(isDemo),
    updated_at: new Date().toISOString(),
  };
}

export function buildShiftRow(shift: ShiftRecord, isDemo: boolean) {
  return {
    id: shift.id,
    cashier_name: shift.cashierName,
    shift_label: shift.shiftType ?? 'Pagi',
    opening_cash: Math.max(0, Math.round(shift.openingCash)),
    status: shift.closedAt ? 'CLOSED' : 'OPEN',
    opened_at: shift.openedAt,
    closed_at: shift.closedAt,
    closing_summary_json: {
      expected_closing_cash: Math.round(shift.expectedClosingCash),
      actual_closing_cash: shift.actualClosingCash !== null ? Math.round(shift.actualClosingCash) : null,
      difference: shift.difference !== null ? Math.round(shift.difference) : null,
      notes: shift.notes ?? '',
    },
    is_demo: Boolean(isDemo),
  };
}

export function buildOrderRowFromTransaction(
  tx: Transaction,
  kasbonPaymentsForTx: KasbonPayment[] = []
) {
  const isKasbon = tx.paymentMethod === 'kasbon';
  const remaining = Math.max(0, tx.total - tx.paidAmount);
  const paymentStatus = isKasbon
    ? remaining === 0 || tx.kasbonStatus === 'paid'
      ? 'PAID'
      : tx.paidAmount > 0 || tx.kasbonStatus === 'partial'
        ? 'PARTIAL'
        : 'UNPAID'
    : 'PAID';

  return {
    id: tx.id,
    receipt_no: tx.invoiceNo,
    shift_id: tx.shiftId ?? null,
    customer_name: tx.customerOrTable,
    service_type: tx.orderType,
    table_label: tx.orderType === 'dine_in' ? tx.customerOrTable : '',
    subtotal: Math.round(tx.subtotal),
    discount: Math.round(tx.discountAmount),
    total: Math.round(tx.total),
    total_hpp: Math.round(tx.totalHpp),
    gross_profit: Math.round(tx.total - tx.totalHpp),
    payment_method: tx.paymentMethod,
    payment_status: paymentStatus,
    cash_received: Math.round(tx.cashReceived),
    change_amount: Math.round(tx.changeAmount),
    settlement_method: tx.settlementMethod ?? null,
    paid_at: tx.paidAt ?? null,
    items_json: {
      items: tx.items,
      status: isKasbon ? 'KASBON' : 'PAID',
      discount_type: tx.discountType,
      discount_value: tx.discountValue,
      customer_phone: tx.customerPhone ?? null,
      note: tx.note ?? '',
      kasbon_status: tx.kasbonStatus,
      paid_amount: Math.round(tx.paidAmount),
      kasbon_payments: kasbonPaymentsForTx,
    },
    is_demo: Boolean(tx.isDemo),
    created_at: tx.createdAt,
    updated_at: new Date().toISOString(),
  };
}

export function buildOrderRowFromOpenBill(bill: OpenBill, shiftId: string | null) {
  const totals = calcCartTotals(bill.items, bill.discountType, bill.discountValue);
  return {
    id: bill.id,
    receipt_no: bill.billCode,
    shift_id: shiftId,
    customer_name: bill.tableOrName,
    service_type: bill.orderType,
    table_label: bill.orderType === 'dine_in' ? bill.tableOrName : '',
    subtotal: Math.round(totals.subtotal),
    discount: Math.round(totals.discountAmount),
    total: Math.round(totals.total),
    total_hpp: Math.round(totals.totalHpp),
    gross_profit: Math.round(totals.total - totals.totalHpp),
    payment_method: null,
    payment_status: 'OPEN',
    cash_received: 0,
    change_amount: 0,
    settlement_method: null,
    paid_at: null,
    items_json: {
      items: bill.items,
      status: 'OPEN',
      discount_type: bill.discountType,
      discount_value: bill.discountValue,
      customer_phone: null,
      note: bill.note ?? '',
      kasbon_status: 'none',
      paid_amount: 0,
      kasbon_payments: [],
    },
    is_demo: Boolean(bill.isDemo),
    created_at: bill.createdAt,
    updated_at: bill.updatedAt || new Date().toISOString(),
  };
}

export function buildCashFlowRow(entry: CashEntry, isDemo: boolean) {
  return {
    id: entry.id,
    shift_id: entry.shiftId ?? null,
    type: entry.type,
    category: entry.category,
    description: entry.description,
    amount: Math.max(0, Math.round(entry.amount)),
    fund_source: entry.paymentSource,
    is_demo: Boolean(isDemo),
    created_at: entry.createdAt,
  };
}

// ============================================================================
// DIRECT SUPABASE WRITE OPERATIONS (Idempotent UPSERT onConflict: 'id')
// ============================================================================

export async function pushSettingsToSupabase(
  settings: StoreSettings,
  modifiersProd?: ModifierOption[],
  modifiersDemo?: ModifierOption[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const settingsRow = buildSettingsRow(settings, modifiersProd, modifiersDemo);
  const { error: settingsErr } = await client
    .from('store_settings')
    .upsert(settingsRow, { onConflict: 'id' });
  if (settingsErr) throw new Error(formatSupabaseError(settingsErr));

  const catRows = buildCategoryRows(settings.menuCategories);
  if (catRows.length > 0) {
    const { error: catErr } = await client
      .from('categories')
      .upsert(catRows, { onConflict: 'id' });
    if (catErr) throw new Error(formatSupabaseError(catErr));
  }
}

export async function pushMenusToSupabase(items: MenuItem[], isDemo: boolean): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');
  if (items.length === 0) return;

  const rows = items.map((it) => buildMenuRow(it, isDemo));
  const { error } = await client.from('menus').upsert(rows, { onConflict: 'id' });
  if (error) throw new Error(formatSupabaseError(error));
}

export async function deleteMenuInSupabase(menuId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const { error } = await client.from('menus').delete().eq('id', menuId);
  if (error) throw new Error(formatSupabaseError(error));
}

export async function pushShiftToSupabase(shift: ShiftRecord, isDemo: boolean): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const row = buildShiftRow(shift, isDemo);
  const { error } = await client.from('shifts').upsert(row, { onConflict: 'id' });
  if (error) throw new Error(formatSupabaseError(error));
}

export async function pushOrderRowToSupabase(row: Record<string, unknown>): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const { error } = await client.from('orders').upsert(row, { onConflict: 'id' });
  if (error) throw new Error(formatSupabaseError(error));
}

export async function cancelOpenBillInSupabase(billId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  // Strict immutable RLS: mark open bill as CANCELLED via UPDATE (no DELETE on orders!)
  const { error } = await client
    .from('orders')
    .update({
      payment_status: 'CANCELLED',
      updated_at: new Date().toISOString(),
    })
    .eq('id', billId)
    .eq('payment_status', 'OPEN');
  if (error) throw new Error(formatSupabaseError(error));
}

export async function pushCashFlowToSupabase(entry: CashEntry, isDemo: boolean): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const row = buildCashFlowRow(entry, isDemo);
  const { error } = await client.from('cash_flows').upsert(row, { onConflict: 'id' });
  if (error) throw new Error(formatSupabaseError(error));
}

export async function pushKasbonSettlementToSupabase(params: {
  payment: KasbonPayment;
  updatedTransaction?: Transaction;
  allPaymentsForTx?: KasbonPayment[];
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const { payment, updatedTransaction, allPaymentsForTx } = params;

  // Read current order row from Supabase to merge payments idempotently
  const { data: existing, error: readErr } = await client
    .from('orders')
    .select('*')
    .eq('id', payment.transactionId)
    .maybeSingle();

  if (readErr) throw new Error(formatSupabaseError(readErr));

  if (existing) {
    const rawItemsJson: Record<string, unknown> =
      existing.items_json && typeof existing.items_json === 'object' && !Array.isArray(existing.items_json)
        ? (existing.items_json as Record<string, unknown>)
        : { items: Array.isArray(existing.items_json) ? existing.items_json : [] };

    const existingPayments: KasbonPayment[] = Array.isArray(rawItemsJson.kasbon_payments)
      ? (rawItemsJson.kasbon_payments as KasbonPayment[])
      : [];

    const mergedPaymentsMap = new Map<string, KasbonPayment>();
    for (const kp of existingPayments) mergedPaymentsMap.set(kp.id, kp);
    for (const kp of allPaymentsForTx ?? []) mergedPaymentsMap.set(kp.id, kp);
    mergedPaymentsMap.set(payment.id, payment);

    const mergedPayments = Array.from(mergedPaymentsMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    const totalVal = Number(existing.total ?? updatedTransaction?.total ?? 0);
    const paidFromPayments = mergedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const nextPaid = Math.min(totalVal, Math.max(paidFromPayments, Number(rawItemsJson.paid_amount ?? 0)));
    const nextKasbonStatus: KasbonStatus =
      nextPaid >= totalVal && totalVal > 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';
    const nextPaymentStatus =
      nextKasbonStatus === 'paid' ? 'PAID' : nextKasbonStatus === 'partial' ? 'PARTIAL' : 'UNPAID';
    const nextPaidAt =
      nextKasbonStatus === 'paid'
        ? (existing.paid_at as string | null) ?? payment.createdAt
        : (existing.paid_at as string | null) ?? null;

    const { error: updErr } = await client
      .from('orders')
      .update({
        payment_status: nextPaymentStatus,
        settlement_method: payment.method,
        paid_at: nextPaidAt,
        items_json: {
          ...rawItemsJson,
          status: 'KASBON',
          kasbon_status: nextKasbonStatus,
          paid_amount: nextPaid,
          kasbon_payments: mergedPayments,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', payment.transactionId);

    if (updErr) throw new Error(formatSupabaseError(updErr));
    return;
  }

  // If the parent order doesn't exist yet on Supabase, upsert full transaction snapshot if available
  if (updatedTransaction) {
    const row = buildOrderRowFromTransaction(
      updatedTransaction,
      allPaymentsForTx?.length ? allPaymentsForTx : [payment]
    );
    const { error: upsertErr } = await client
      .from('orders')
      .upsert(row, { onConflict: 'id' });
    if (upsertErr) throw new Error(formatSupabaseError(upsertErr));
    return;
  }

  throw new Error(`Transaksi kasbon (${payment.transactionId}) belum ditemukan di Supabase.`);
}

export async function deleteDemoDataInSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Kredensial Supabase belum diisi');

  const [r1, r2, r3, r4] = await Promise.all([
    client.from('orders').delete().eq('is_demo', true),
    client.from('cash_flows').delete().eq('is_demo', true),
    client.from('shifts').delete().eq('is_demo', true),
    client.from('menus').delete().eq('is_demo', true),
  ]);

  const firstErr = r1.error || r2.error || r3.error || r4.error;
  if (firstErr) throw new Error(formatSupabaseError(firstErr));
}

// ============================================================================
// LEGACY + MODERN QUEUE DISPATCHER (Auto-Migrates Old /api Payloads!)
// ============================================================================

function normalizeOrderItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((it) => {
    const r = it as Record<string, unknown>;
    const basePrice = Number(r.basePrice ?? r.base_price ?? 0);
    const baseHpp = Number(r.baseHpp ?? r.base_hpp ?? 0);
    const modifierPrice = Number(r.modifierPrice ?? r.modifier_price ?? 0);
    const modifierHpp = Number(r.modifierHpp ?? r.modifier_hpp ?? 0);
    const qty = Math.max(1, Number(r.qty ?? 1));
    return {
      lineId: String(r.lineId ?? r.id ?? generateId('line')),
      menuId: String(r.menuId ?? r.menu_id ?? ''),
      name: String(r.name ?? 'Menu'),
      category: String(r.category ?? 'Mie & Telur') as MenuCategory,
      qty,
      basePrice,
      baseHpp,
      modifierLabel: String(r.modifierLabel ?? r.modifier_label ?? ''),
      modifierPrice,
      modifierHpp,
      unitPriceSnapshot: Number(r.unitPriceSnapshot ?? r.unit_price_snapshot ?? basePrice + modifierPrice),
      unitHppSnapshot: Number(r.unitHppSnapshot ?? r.unit_hpp_snapshot ?? baseHpp + modifierHpp),
      totalHppSnapshot: Number(
        r.totalHppSnapshot ?? r.total_hpp_snapshot ?? (baseHpp + modifierHpp) * qty
      ),
      note: String(r.note ?? ''),
    };
  });
}

function normalizeLegacyOrderPayloadToRow(
  item: OfflineQueueItem,
  p: Record<string, unknown>
): Record<string, unknown> {
  // Already in exact Supabase row format?
  if (typeof p.receipt_no === 'string' && 'items_json' in p && 'payment_status' in p) {
    return {
      ...p,
      id: String(p.id ?? item.entityId),
      is_demo: Boolean(p.is_demo ?? item.isDemo),
      updated_at: new Date().toISOString(),
    };
  }

  // Legacy /api/orders payload format -> convert cleanly to Supabase `orders` row
  const items = normalizeOrderItems(p.items);
  const discountType = (p.discount_type === 'percent' ? 'percent' : 'rp') as 'rp' | 'percent';
  const discountValue = Number(p.discount_value ?? 0);
  const totals = calcCartTotals(items, discountType, discountValue);
  const legacyStatus = String(p.status ?? 'PAID').toUpperCase();
  const paymentMethod = (p.payment_method ?? null) as PaymentMethod | null;
  const isOpen = legacyStatus === 'OPEN';
  const isKasbon = !isOpen && (legacyStatus === 'KASBON' || paymentMethod === 'kasbon');

  const cashReceived = Number(
    p.cash_received ?? (isOpen || isKasbon ? 0 : totals.total)
  );
  const changeAmount =
    !isOpen && paymentMethod === 'tunai' ? Math.max(0, cashReceived - totals.total) : 0;

  // Check if local cache already has richer info (like invoiceNo / paidAmount / kasbonPayments)
  const localCache = loadModeCache(item.isDemo);
  const cachedTx = localCache.state.transactions.find((t) => t.id === item.entityId);
  const cachedBill = localCache.state.openBills.find((b) => b.id === item.entityId);
  if (cachedTx && !isOpen) {
    const kps = localCache.state.kasbonPayments.filter((kp) => kp.transactionId === cachedTx.id);
    return buildOrderRowFromTransaction(cachedTx, kps);
  }
  if (cachedBill && isOpen) {
    return buildOrderRowFromOpenBill(cachedBill, (p.shift_id as string | null) ?? null);
  }

  const receiptNo = String(p.invoice_no ?? p.receipt_no ?? `PD28-${item.entityId.slice(0, 6).toUpperCase()}`);
  const customerName = String(p.customer_or_table ?? p.customer_name ?? 'Umum');
  const orderType = (p.order_type === 'takeaway' ? 'takeaway' : 'dine_in') as OrderType;
  const createdAt = String(p.created_at ?? item.createdAt);

  return {
    id: String(p.id ?? item.entityId),
    receipt_no: receiptNo,
    shift_id: (p.shift_id as string | null) ?? null,
    customer_name: customerName,
    service_type: orderType,
    table_label: orderType === 'dine_in' ? customerName : '',
    subtotal: Math.round(totals.subtotal),
    discount: Math.round(totals.discountAmount),
    total: Math.round(totals.total || item.amount),
    total_hpp: Math.round(totals.totalHpp),
    gross_profit: Math.round((totals.total || item.amount) - totals.totalHpp),
    payment_method: isOpen ? null : paymentMethod ?? 'tunai',
    payment_status: isOpen ? 'OPEN' : isKasbon ? 'UNPAID' : 'PAID',
    cash_received: Math.round(cashReceived),
    change_amount: Math.round(changeAmount),
    settlement_method: null,
    paid_at: !isOpen && !isKasbon ? createdAt : null,
    items_json: {
      items,
      status: isOpen ? 'OPEN' : isKasbon ? 'KASBON' : 'PAID',
      discount_type: discountType,
      discount_value: discountValue,
      customer_phone: p.customer_phone ? String(p.customer_phone) : null,
      note: String(p.note ?? ''),
      kasbon_status: isKasbon ? 'unpaid' : 'none',
      paid_amount: !isOpen && !isKasbon ? Math.round(totals.total || item.amount) : 0,
      kasbon_payments: [],
    },
    is_demo: Boolean(p.is_demo ?? item.isDemo),
    created_at: createdAt,
    updated_at: new Date().toISOString(),
  };
}

async function dispatchQueueItemToSupabase(item: OfflineQueueItem): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Kredensial Supabase belum diisi');
  }

  const p = item.payload ?? {};

  switch (item.action) {
    case 'UPSERT_SETTINGS': {
      const candidate =
        p.settings && typeof p.settings === 'object'
          ? (p.settings as Partial<StoreSettings>)
          : (p as Partial<StoreSettings>);
      const merged: StoreSettings = {
        ...DEFAULT_SETTINGS,
        ...loadModeCache(false).state.settings,
        ...candidate,
      };
      await pushSettingsToSupabase(merged);
      break;
    }

    case 'UPSERT_CATEGORY': {
      const cats = Array.isArray(p.menuCategories)
        ? (p.menuCategories as string[])
        : loadModeCache(false).state.settings.menuCategories;
      const rows = buildCategoryRows(cats);
      if (rows.length > 0) {
        const { error } = await client.from('categories').upsert(rows, { onConflict: 'id' });
        if (error) throw new Error(formatSupabaseError(error));
      }
      break;
    }

    case 'UPSERT_MENU': {
      const menuItem: MenuItem = {
        id: String(p.id ?? item.entityId),
        name: String(p.name ?? 'Menu'),
        category: String(p.category ?? 'Mie & Telur') as MenuCategory,
        sortOrder: Number(p.sortOrder ?? p.sort_order ?? 0),
        sellPrice: Number(p.sellPrice ?? p.sell_price ?? p.price ?? item.amount ?? 0),
        hpp: Number(p.hpp ?? 0),
        modifierType: String(p.modifierType ?? p.modifier_type ?? 'none') as ModifierType,
        imageKey: String(p.imageKey ?? p.image_key ?? 'mie') as ImageKey,
        imageUrl: (p.imageUrl ?? p.image_url ?? null) as string | null,
        isBestSeller: Boolean(p.isBestSeller ?? p.is_best_seller),
        isAvailable: (p.isAvailable ?? p.is_available) !== false,
        isQuickCheckout: Boolean(p.isQuickCheckout ?? p.is_quick_checkout),
        isDemo: Boolean(p.isDemo ?? p.is_demo ?? item.isDemo),
      };
      await pushMenusToSupabase([menuItem], Boolean(menuItem.isDemo));
      break;
    }

    case 'DELETE_MENU': {
      await deleteMenuInSupabase(item.entityId);
      break;
    }

    case 'UPSERT_MODIFIER':
    case 'DELETE_MODIFIER': {
      // Modifiers are stored cleanly inside store_settings.tables_json
      const prodCache = loadModeCache(false);
      const demoCache = loadModeCache(true);
      await pushSettingsToSupabase(prodCache.state.settings, prodCache.modifiers, demoCache.modifiers);
      break;
    }

    case 'OPEN_SHIFT':
    case 'UPSERT_SHIFT': {
      const localShift = loadModeCache(item.isDemo).state.shifts.find((s) => s.id === item.entityId);
      const shift: ShiftRecord = localShift ?? {
        id: String(p.id ?? item.entityId),
        cashierName: String(p.cashier_name ?? p.cashierName ?? 'Kasir'),
        shiftType: ((p.shift_type ?? p.shift_label ?? p.shiftType ?? 'Pagi') as ShiftType),
        openedAt: String(p.opened_at ?? p.openedAt ?? item.createdAt),
        closedAt: (p.closed_at ?? p.closedAt ?? null) as string | null,
        openingCash: Number(p.opening_cash ?? p.openingCash ?? item.amount ?? 0),
        expectedClosingCash: Number(
          p.expected_closing_cash ?? p.expectedClosingCash ?? p.opening_cash ?? item.amount ?? 0
        ),
        actualClosingCash:
          p.actual_closing_cash !== undefined && p.actual_closing_cash !== null
            ? Number(p.actual_closing_cash)
            : null,
        difference:
          p.difference !== undefined && p.difference !== null ? Number(p.difference) : null,
        notes: String(p.notes ?? ''),
        isDemo: Boolean(p.is_demo ?? p.isDemo ?? item.isDemo),
      };
      await pushShiftToSupabase(shift, Boolean(shift.isDemo));
      break;
    }

    case 'CLOSE_SHIFT': {
      const localShift = loadModeCache(item.isDemo).state.shifts.find((s) => s.id === item.entityId);
      if (localShift) {
        await pushShiftToSupabase(
          {
            ...localShift,
            closedAt: String(p.closed_at ?? localShift.closedAt ?? item.createdAt),
            actualClosingCash: Number(p.actual_closing_cash ?? localShift.actualClosingCash ?? item.amount),
            notes: String(p.notes ?? localShift.notes ?? ''),
          },
          item.isDemo
        );
      } else {
        const { error } = await client
          .from('shifts')
          .update({
            status: 'CLOSED',
            closed_at: String(p.closed_at ?? item.createdAt),
            closing_summary_json: {
              expected_closing_cash: Number(p.expected_closing_cash ?? item.amount),
              actual_closing_cash: Number(p.actual_closing_cash ?? item.amount),
              difference: Number(p.difference ?? 0),
              notes: String(p.notes ?? ''),
            },
          })
          .eq('id', item.entityId);
        if (error) throw new Error(formatSupabaseError(error));
      }
      break;
    }

    case 'CREATE_ORDER':
    case 'UPDATE_ORDER': {
      const row = normalizeLegacyOrderPayloadToRow(item, p);
      await pushOrderRowToSupabase(row);
      break;
    }

    case 'DELETE_ORDER': {
      await cancelOpenBillInSupabase(item.entityId);
      break;
    }

    case 'SETTLE_KASBON':
    case 'KASBON_PAYMENT': {
      const txId = String(p.transactionId ?? p.order_id ?? p.transaction_id ?? '');
      const localCache = loadModeCache(item.isDemo);
      const localTx = localCache.state.transactions.find((t) => t.id === txId);
      const payment: KasbonPayment = {
        id: String(p.id ?? item.entityId),
        transactionId: txId,
        invoiceNo: String(p.invoiceNo ?? p.invoice_no ?? localTx?.invoiceNo ?? ''),
        customerName: String(p.customerName ?? p.customer_name ?? localTx?.customerOrTable ?? item.label),
        amount: Number(p.amount ?? item.amount ?? 0),
        method: p.method === 'qris' ? 'qris' : 'tunai',
        shiftId: (p.shiftId ?? p.shift_id ?? null) as string | null,
        createdAt: String(p.createdAt ?? p.created_at ?? item.createdAt),
        note: p.note ? String(p.note) : undefined,
        isDemo: Boolean(p.isDemo ?? p.is_demo ?? item.isDemo),
      };
      const allPayments = localCache.state.kasbonPayments.filter(
        (kp) => kp.transactionId === txId
      );
      await pushKasbonSettlementToSupabase({
        payment,
        updatedTransaction: localTx,
        allPaymentsForTx: allPayments,
      });
      break;
    }

    case 'CREATE_CASH_FLOW':
    case 'CREATE_EXPENSE': {
      const entry: CashEntry = {
        id: String(p.id ?? item.entityId),
        type: p.type === 'cash_in' ? 'cash_in' : 'expense',
        category: String(p.category ?? 'Lainnya') as ExpenseCategory | 'Tambahan Modal' | 'Lainnya',
        description: String(p.description ?? item.label),
        amount: Number(p.amount ?? item.amount ?? 0),
        paymentSource:
          p.fund_source === 'transfer' || p.payment_source === 'transfer' || p.paymentSource === 'transfer'
            ? 'transfer'
            : 'tunai',
        shiftId: (p.shift_id ?? p.shiftId ?? null) as string | null,
        createdAt: String(p.created_at ?? p.createdAt ?? item.createdAt),
        isDemo: Boolean(p.is_demo ?? p.isDemo ?? item.isDemo),
      };
      await pushCashFlowToSupabase(entry, Boolean(entry.isDemo));
      break;
    }

    case 'DELETE_EXPENSE': {
      // Immutable ledger: safely ignore any legacy queued expense deletions
      break;
    }
  }
}

// ============================================================================
// RESILIENT FIFO QUEUE FLUSH + SINGLE-ITEM RETRY (WITH SYNC LOCK)
// ============================================================================

let syncInFlight = false;

export function isSyncLocked(): boolean {
  return syncInFlight;
}

export interface SyncFlushResult {
  syncedCount: number;
  failedCount: number;
  remainingQueue: OfflineQueueItem[];
  stoppedOffline: boolean;
  skippedLocked?: boolean;
  notConfigured?: boolean;
}

/**
 * Processes offline queue strictly in FIFO + relational dependency order.
 * Resilient: if 1 item fails due to bad/legacy data, logs its exact error and
 * CONTINUES syncing all other valid items so nothing blocks cashier orders!
 * Only removes an item automatically once confirmed saved in Supabase.
 */
export async function flushOfflineQueue(
  onProgress?: (queue: OfflineQueueItem[]) => void
): Promise<SyncFlushResult> {
  if (syncInFlight) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingQueue: loadQueue(),
      stoppedOffline: false,
      skippedLocked: true,
    };
  }

  const ordered = sortQueueFifo(loadQueue());
  if (ordered.length === 0) {
    return { syncedCount: 0, failedCount: 0, remainingQueue: [], stoppedOffline: false };
  }

  const cfg = getEffectiveSupabaseConfig();
  if (!cfg.configured) {
    const annotated: OfflineQueueItem[] = ordered.map((item) => ({
      ...item,
      status: 'failed',
      errorMessage: 'Kredensial Supabase belum diisi di Pengaturan → Database & Sync.',
    }));
    saveQueue(annotated);
    onProgress?.(annotated);
    return {
      syncedCount: 0,
      failedCount: annotated.length,
      remainingQueue: annotated,
      stoppedOffline: false,
      notConfigured: true,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingQueue: ordered,
      stoppedOffline: true,
    };
  }

  syncInFlight = true;
  let syncedCount = 0;
  let failedCount = 0;
  let stoppedOffline = false;
  const remaining: OfflineQueueItem[] = [];

  try {
    for (let i = 0; i < ordered.length; i++) {
      const item = ordered[i];
      if (stoppedOffline) {
        remaining.push(item);
        continue;
      }

      try {
        await dispatchQueueItemToSupabase(item);
        syncedCount += 1;
      } catch (err) {
        const isNetDown = isNetworkOfflineError(err);
        failedCount += 1;
        remaining.push({
          ...item,
          status: 'failed',
          attempts: item.attempts + 1,
          errorMessage: formatSupabaseError(err),
        });
        if (isNetDown) {
          stoppedOffline = true;
        }
        // Resilient: on non-network error, keep going to sync all other valid items!
      }

      const snapshot = [...remaining, ...ordered.slice(i + 1)];
      saveQueue(snapshot);
      onProgress?.(snapshot);
    }

    saveQueue(remaining);
    onProgress?.(remaining);
    if (syncedCount > 0 && remaining.length === 0) {
      saveLastSyncedAt(new Date().toISOString());
    }

    return { syncedCount, failedCount, remainingQueue: remaining, stoppedOffline };
  } finally {
    syncInFlight = false;
  }
}

export async function retrySingleQueueItem(
  queueId: string,
  onProgress?: (queue: OfflineQueueItem[]) => void
): Promise<{ ok: boolean; errorMessage?: string; remainingQueue: OfflineQueueItem[] }> {
  if (syncInFlight) {
    return { ok: false, errorMessage: 'Sinkronisasi sedang berjalan.', remainingQueue: loadQueue() };
  }

  const queue = loadQueue();
  const target = queue.find((q) => q.queueId === queueId);
  if (!target) {
    return { ok: true, remainingQueue: queue };
  }

  syncInFlight = true;
  try {
    await dispatchQueueItemToSupabase(target);
    const next = loadQueue().filter((q) => q.queueId !== queueId);
    saveQueue(next);
    onProgress?.(next);
    if (next.length === 0) {
      saveLastSyncedAt(new Date().toISOString());
    }
    return { ok: true, remainingQueue: next };
  } catch (err) {
    const errMsg = formatSupabaseError(err);
    const next: OfflineQueueItem[] = loadQueue().map((q) =>
      q.queueId === queueId
        ? { ...q, status: 'failed', attempts: q.attempts + 1, errorMessage: errMsg }
        : q
    );
    saveQueue(next);
    onProgress?.(next);
    return { ok: false, errorMessage: errMsg, remainingQueue: next };
  } finally {
    syncInFlight = false;
  }
}

// ============================================================================
// TWO-WAY PULL FROM SUPABASE POSTGRESQL (Cross-Device Sync)
// ============================================================================

export interface CloudPullResult {
  state: AppState;
  modifiers: ModifierOption[];
  syncedAt: string;
}

export async function pullCloudSnapshot(isDemo: boolean): Promise<CloudPullResult | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const cached = loadModeCache(isDemo);

  const [settingsRes, categoriesRes, menusRes, shiftsRes, ordersRes, cashFlowsRes] =
    await Promise.all([
      client.from('store_settings').select('*').eq('id', 'default').maybeSingle(),
      client.from('categories').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      client.from('menus').select('*').eq('is_demo', isDemo).order('updated_at', { ascending: true }),
      client.from('shifts').select('*').eq('is_demo', isDemo).order('opened_at', { ascending: false }),
      client.from('orders').select('*').eq('is_demo', isDemo).order('created_at', { ascending: false }),
      client.from('cash_flows').select('*').eq('is_demo', isDemo).order('created_at', { ascending: false }),
    ]);

  const firstErr =
    settingsRes.error ||
    categoriesRes.error ||
    menusRes.error ||
    shiftsRes.error ||
    ordersRes.error ||
    cashFlowsRes.error;
  if (firstErr) {
    throw new Error(formatSupabaseError(firstErr));
  }

  // 1. Settings & Modifiers
  const sRow = settingsRes.data as Record<string, unknown> | null;
  const tJson =
    sRow?.tables_json && typeof sRow.tables_json === 'object'
      ? (sRow.tables_json as Record<string, unknown>)
      : {};

  const catNamesFromTable = (categoriesRes.data ?? [])
    .map((c) => String((c as Record<string, unknown>).name ?? '').trim())
    .filter(Boolean);

  const catNamesFromJson = Array.isArray(tJson.menuCategories)
    ? (tJson.menuCategories as unknown[]).map((v) => String(v).trim()).filter(Boolean)
    : [];

  const resolvedCategories =
    catNamesFromTable.length > 0
      ? catNamesFromTable
      : catNamesFromJson.length > 0
        ? catNamesFromJson
        : cached.state.settings.menuCategories.length > 0
          ? cached.state.settings.menuCategories
          : DEFAULT_SETTINGS.menuCategories;

  const nextSettings: StoreSettings = {
    ...DEFAULT_SETTINGS,
    ...cached.state.settings,
    ...(sRow
      ? {
          storeName: String(sRow.store_name ?? cached.state.settings.storeName),
          address: String(sRow.address ?? cached.state.settings.address),
          phone: String(sRow.phone ?? cached.state.settings.phone),
          receiptFooter: String(sRow.receipt_footer ?? cached.state.settings.receiptFooter),
        }
      : {}),
    ...(typeof tJson.tagline === 'string' ? { tagline: tJson.tagline } : {}),
    ...(typeof tJson.operatingHours === 'string' ? { operatingHours: tJson.operatingHours } : {}),
    ...(typeof tJson.indoorTableCount === 'number' ? { indoorTableCount: tJson.indoorTableCount } : {}),
    ...(typeof tJson.outdoorTableCount === 'number' ? { outdoorTableCount: tJson.outdoorTableCount } : {}),
    ...(tJson.defaultShiftType === 'Pagi' || tJson.defaultShiftType === 'Malam'
      ? { defaultShiftType: tJson.defaultShiftType }
      : {}),
    ...(typeof tJson.defaultOpeningCash === 'number'
      ? { defaultOpeningCash: tJson.defaultOpeningCash }
      : {}),
    ...(tJson.paperWidth === '58mm' || tJson.paperWidth === '80mm'
      ? { paperWidth: tJson.paperWidth }
      : {}),
    ...(typeof tJson.showPaymentInfoOnReceipt === 'boolean'
      ? { showPaymentInfoOnReceipt: tJson.showPaymentInfoOnReceipt }
      : {}),
    ...(typeof tJson.receiptPaymentInfo === 'string'
      ? { receiptPaymentInfo: tJson.receiptPaymentInfo }
      : {}),
    ...(Array.isArray(tJson.quickCheckoutMenuIds)
      ? { quickCheckoutMenuIds: tJson.quickCheckoutMenuIds.map(String) }
      : {}),
    menuCategories: resolvedCategories,
  };

  const remoteModsRaw = isDemo ? tJson.modifiers_demo : tJson.modifiers_prod;
  const remoteModifiers: ModifierOption[] = Array.isArray(remoteModsRaw)
    ? (remoteModsRaw as ModifierOption[])
    : cached.modifiers;

  // 2. Menus
  const categoryNameById = new Map<string, string>();
  for (const c of categoriesRes.data ?? []) {
    const cr = c as Record<string, unknown>;
    categoryNameById.set(String(cr.id), String(cr.name));
  }

  const remoteMenus: MenuItem[] = (menusRes.data ?? [])
    .map((raw) => {
      const m = raw as Record<string, unknown>;
      const mj =
        m.modifiers_json && typeof m.modifiers_json === 'object'
          ? (m.modifiers_json as Record<string, unknown>)
          : {};
      const catName =
        String(mj.category ?? categoryNameById.get(String(m.category_id ?? '')) ?? resolvedCategories[0] ?? 'Mie & Telur');
      return {
        id: String(m.id),
        name: String(m.name ?? ''),
        category: catName as MenuCategory,
        sortOrder: Number(mj.sort_order ?? 0),
        sellPrice: Number(m.price ?? 0),
        hpp: Number(m.hpp ?? 0),
        modifierType: String(mj.modifier_type ?? 'none') as ModifierType,
        imageKey: String(mj.image_key ?? 'mie') as ImageKey,
        imageUrl: (m.image_url as string | null) ?? null,
        isBestSeller: Boolean(mj.is_best_seller),
        isAvailable: m.is_available !== false,
        isQuickCheckout: Boolean(mj.is_quick_checkout),
        isDemo: Boolean(m.is_demo),
      };
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  // 3. Shifts
  const remoteShifts: ShiftRecord[] = (shiftsRes.data ?? []).map((raw) => {
    const s = raw as Record<string, unknown>;
    const cj =
      s.closing_summary_json && typeof s.closing_summary_json === 'object'
        ? (s.closing_summary_json as Record<string, unknown>)
        : {};
    const opening = Number(s.opening_cash ?? 0);
    return {
      id: String(s.id),
      cashierName: String(s.cashier_name ?? 'Kasir'),
      shiftType: (s.shift_label === 'Malam' ? 'Malam' : 'Pagi') as ShiftType,
      openedAt: String(s.opened_at ?? new Date().toISOString()),
      closedAt: (s.closed_at as string | null) ?? null,
      openingCash: opening,
      expectedClosingCash: Number(cj.expected_closing_cash ?? opening),
      actualClosingCash:
        cj.actual_closing_cash !== undefined && cj.actual_closing_cash !== null
          ? Number(cj.actual_closing_cash)
          : null,
      difference:
        cj.difference !== undefined && cj.difference !== null ? Number(cj.difference) : null,
      notes: String(cj.notes ?? ''),
      isDemo: Boolean(s.is_demo),
    };
  });

  // 4. Orders (Transactions + Open Bills + Embedded Kasbon Payments)
  const remoteOpenBills: OpenBill[] = [];
  const remoteTransactions: Transaction[] = [];
  const remoteKasbonPaymentsMap = new Map<string, KasbonPayment>();

  for (const raw of ordersRes.data ?? []) {
    const o = raw as Record<string, unknown>;
    const payStatus = String(o.payment_status ?? 'PAID').toUpperCase();
    if (payStatus === 'CANCELLED') continue;

    const ij: Record<string, unknown> =
      o.items_json && typeof o.items_json === 'object' && !Array.isArray(o.items_json)
        ? (o.items_json as Record<string, unknown>)
        : { items: Array.isArray(o.items_json) ? o.items_json : [] };

    const items = normalizeOrderItems(ij.items);
    const discountType = (ij.discount_type === 'percent' ? 'percent' : 'rp') as 'rp' | 'percent';
    const discountValue = Number(ij.discount_value ?? o.discount ?? 0);
    const note = String(ij.note ?? '');
    const orderType = (o.service_type === 'takeaway' ? 'takeaway' : 'dine_in') as OrderType;
    const customerOrTable = String(o.customer_name || o.table_label || 'Umum');

    if (payStatus === 'OPEN' || String(ij.status ?? '').toUpperCase() === 'OPEN') {
      remoteOpenBills.push({
        id: String(o.id),
        billCode: String(o.receipt_no ?? ''),
        tableOrName: customerOrTable,
        orderType,
        items,
        discountType,
        discountValue,
        note,
        createdAt: String(o.created_at ?? new Date().toISOString()),
        updatedAt: String(o.updated_at ?? o.created_at ?? new Date().toISOString()),
        isDemo: Boolean(o.is_demo),
      });
      continue;
    }

    const method = (o.payment_method ?? 'tunai') as PaymentMethod;
    const isKasbon = method === 'kasbon';
    const total = Number(o.total ?? 0);
    const paidAmount =
      ij.paid_amount !== undefined
        ? Number(ij.paid_amount)
        : isKasbon
          ? payStatus === 'PAID'
            ? total
            : 0
          : total;
    const kasbonStatus: KasbonStatus = isKasbon
      ? ((ij.kasbon_status as KasbonStatus | undefined) ??
        (payStatus === 'PAID' ? 'paid' : payStatus === 'PARTIAL' ? 'partial' : 'unpaid'))
      : 'none';

    remoteTransactions.push({
      id: String(o.id),
      invoiceNo: String(o.receipt_no ?? ''),
      createdAt: String(o.created_at ?? new Date().toISOString()),
      paidAt: (o.paid_at as string | null) ?? null,
      shiftId: (o.shift_id as string | null) ?? null,
      orderType,
      customerOrTable,
      customerPhone: ij.customer_phone ? String(ij.customer_phone) : undefined,
      items,
      subtotal: Number(o.subtotal ?? total),
      discountType,
      discountValue,
      discountAmount: Number(o.discount ?? 0),
      total,
      totalHpp: Number(o.total_hpp ?? 0),
      paymentMethod: method,
      cashReceived: Number(o.cash_received ?? 0),
      changeAmount: Number(o.change_amount ?? 0),
      kasbonStatus,
      paidAmount,
      settlementMethod: (o.settlement_method as 'tunai' | 'qris' | null) ?? null,
      note: note || undefined,
      isDemo: Boolean(o.is_demo),
    });

    if (Array.isArray(ij.kasbon_payments)) {
      for (const kpRaw of ij.kasbon_payments) {
        const kp = kpRaw as KasbonPayment;
        if (kp?.id) {
          remoteKasbonPaymentsMap.set(kp.id, {
            ...kp,
            transactionId: kp.transactionId || String(o.id),
            isDemo: Boolean(o.is_demo),
          });
        }
      }
    }
  }

  const remoteKasbonPayments = Array.from(remoteKasbonPaymentsMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  // 5. Cash Flows
  const remoteCashEntries: CashEntry[] = (cashFlowsRes.data ?? []).map((raw) => {
    const e = raw as Record<string, unknown>;
    return {
      id: String(e.id),
      type: e.type === 'cash_in' ? 'cash_in' : 'expense',
      category: String(e.category ?? 'Lainnya') as ExpenseCategory | 'Tambahan Modal' | 'Lainnya',
      description: String(e.description ?? ''),
      amount: Number(e.amount ?? 0),
      paymentSource: e.fund_source === 'transfer' ? 'transfer' : 'tunai',
      shiftId: (e.shift_id as string | null) ?? null,
      createdAt: String(e.created_at ?? new Date().toISOString()),
      isDemo: Boolean(e.is_demo),
    };
  });

  // 6. Safe Merge: Preserve any still-pending local queue items so nothing is lost if 1 item failed
  const pendingModeIds = new Set(
    loadQueue()
      .filter((q) => q.isDemo === isDemo)
      .map((q) => q.entityId)
  );

  const mergedTransactions = [
    ...cached.state.transactions.filter((t) => pendingModeIds.has(t.id)),
    ...remoteTransactions.filter((t) => !pendingModeIds.has(t.id)),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const mergedOpenBills = [
    ...cached.state.openBills.filter((b) => pendingModeIds.has(b.id)),
    ...remoteOpenBills.filter((b) => !pendingModeIds.has(b.id)),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const mergedCashEntries = [
    ...cached.state.cashEntries.filter((e) => pendingModeIds.has(e.id)),
    ...remoteCashEntries.filter((e) => !pendingModeIds.has(e.id)),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const mergedShifts = [
    ...cached.state.shifts.filter((s) => pendingModeIds.has(s.id)),
    ...remoteShifts.filter((s) => !pendingModeIds.has(s.id)),
  ].sort((a, b) => b.openedAt.localeCompare(a.openedAt));

  const mergedMenus = [
    ...cached.state.menu.filter((m) => pendingModeIds.has(m.id)),
    ...remoteMenus.filter((m) => !pendingModeIds.has(m.id)),
  ];

  const mergedKasbonPaymentsMap = new Map<string, KasbonPayment>();
  for (const kp of remoteKasbonPayments) mergedKasbonPaymentsMap.set(kp.id, kp);
  for (const kp of cached.state.kasbonPayments) {
    if (pendingModeIds.has(kp.id) || pendingModeIds.has(kp.transactionId)) {
      mergedKasbonPaymentsMap.set(kp.id, kp);
    }
  }
  const mergedKasbonPayments = Array.from(mergedKasbonPaymentsMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const activeShift = mergedShifts.find((s) => s.closedAt === null) ?? null;

  const syncedAt = new Date().toISOString();
  saveLastSyncedAt(syncedAt);

  const nextState: AppState = {
    ...cached.state,
    menu: mergedMenus,
    openBills: mergedOpenBills,
    transactions: mergedTransactions,
    cashEntries: mergedCashEntries,
    kasbonPayments: mergedKasbonPayments,
    shifts: mergedShifts,
    activeShiftId: activeShift?.id ?? null,
    settings: nextSettings,
  };

  saveModeCache(isDemo, nextState, remoteModifiers);

  return {
    state: nextState,
    modifiers: remoteModifiers,
    syncedAt,
  };
}

// ============================================================================
// REPORT SNAPSHOT & WIB FINANCIAL SUMMARY COMPUTATION
// ============================================================================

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
 * Computes accurate WIB-aligned financial metrics directly from synced PostgreSQL + local state.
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
