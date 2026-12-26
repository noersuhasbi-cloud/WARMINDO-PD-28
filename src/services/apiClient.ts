import { auth } from '../lib/firebase';
import type { ConnectionConfig, StoreSettings } from '../types';

const CONFIG_STORAGE_KEY = 'warkop_pd28_connection_config_v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function loadConnectionConfig(): ConnectionConfig {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
      return {
        apiBaseUrl: typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl : '',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        autoSync: parsed.autoSync !== false,
      };
    }
  } catch {
    // ignore storage read error
  }
  return {
    apiBaseUrl: '',
    apiKey: '',
    autoSync: true,
  };
}

export function saveConnectionConfig(config: ConnectionConfig): void {
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage write error
  }
}

export function getEffectiveConnection() {
  const saved = loadConnectionConfig();
  const envUrl = String(import.meta.env.VITE_API_BASE_URL ?? '').trim();
  const envKey = String(import.meta.env.VITE_POS_API_KEY ?? '').trim();
  return {
    apiBaseUrl: (saved.apiBaseUrl.trim() || envUrl).replace(/\/$/, ''),
    apiKey: saved.apiKey.trim() || envKey,
    autoSync: saved.autoSync,
  };
}

export interface ApiMenu {
  id: string;
  name: string;
  category: string;
  sort_order?: number;
  sell_price: number;
  hpp: number;
  modifier_type: 'none' | 'mie' | 'roti' | 'minuman';
  modifier_group?: string;
  image_key: 'mie' | 'bubur' | 'roti' | 'gorengan' | 'kopi';
  image_url?: string | null;
  is_best_seller: boolean;
  is_available: boolean;
  is_quick_checkout?: boolean;
  is_demo?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ApiModifier {
  id: string;
  modifier_type: 'mie_spice' | 'mie_egg' | 'roti_flavor' | 'minuman';
  group_name?: 'mie' | 'roti' | 'minuman';
  label: string;
  price_delta: number;
  hpp_delta: number;
  sort_order: number;
  is_available: boolean;
  is_demo?: boolean;
}

export interface ApiShiftSummary {
  opening_cash: number;
  cash_sales: number;
  qris_sales: number;
  kasbon_sales: number;
  kasbon_paid_cash: number;
  kasbon_paid_qris: number;
  cash_in: number;
  cash_expense: number;
  transfer_expense: number;
  expected_closing_cash: number;
  transaction_count: number;
}

export interface ApiShift {
  id: string;
  cashier_name: string;
  shift_type?: 'Pagi' | 'Malam';
  status: 'OPEN' | 'CLOSED';
  opening_cash: number;
  expected_closing_cash: number;
  actual_closing_cash: number | null;
  difference: number | null;
  notes: string;
  is_demo?: boolean;
  opened_at: string;
  closed_at: string | null;
  summary?: ApiShiftSummary;
}

export interface ApiOrderItem {
  id?: string;
  menu_id?: string | null;
  name: string;
  category: string;
  qty: number;
  base_price: number;
  base_hpp: number;
  modifier_label: string;
  modifier_price: number;
  modifier_hpp: number;
  unit_price_snapshot: number;
  unit_hpp_snapshot: number;
  total_hpp_snapshot: number;
  note: string;
}

export interface ApiOrder {
  id: string;
  idempotency_key: string;
  invoice_no: string;
  status: 'OPEN' | 'PAID' | 'KASBON';
  shift_id: string | null;
  order_type: 'dine_in' | 'takeaway';
  customer_or_table: string;
  customer_phone: string | null;
  subtotal: number;
  discount_type: 'rp' | 'percent';
  discount_value: number;
  discount_amount: number;
  total: number;
  total_hpp: number;
  payment_method: 'tunai' | 'qris' | 'kasbon' | null;
  cash_received: number;
  change_amount: number;
  kasbon_status: 'none' | 'unpaid' | 'partial' | 'paid';
  paid_amount: number;
  settlement_method?: 'tunai' | 'qris' | null;
  payment_status?: 'OPEN' | 'UNPAID' | 'PARTIAL' | 'PAID';
  note: string;
  is_demo?: boolean;
  paid_at?: string | null;
  created_at: string;
  updated_at: string;
  items: ApiOrderItem[];
}

export interface ApiExpense {
  id: string;
  idempotency_key: string;
  type: 'expense' | 'cash_in';
  category: string;
  description: string;
  amount: number;
  payment_source: 'tunai' | 'transfer';
  shift_id: string | null;
  is_demo?: boolean;
  created_at: string;
}

export interface ApiKasbonPayment {
  id: string;
  idempotency_key: string | null;
  order_id: string;
  invoice_no: string;
  customer_name: string;
  amount: number;
  method: 'tunai' | 'qris';
  shift_id: string | null;
  note: string;
  is_demo?: boolean;
  created_at: string;
}

export interface ApiReportSummary {
  timezone: string;
  is_demo?: boolean;
  omzet: number;
  total_hpp: number;
  laba_kotor: number;
  total_expense: number;
  laba_bersih: number;
  unpaid_kasbon: number;
  tx_count: number;
  payment_breakdown: {
    tunai: number;
    qris: number;
    kasbon: number;
  };
  daily_series: { key: string; omzet: number; laba_bersih: number; biaya: number }[];
  hourly_traffic: { hour: number; count: number; omzet: number }[];
  menu_recap: { name: string; qty: number; revenue: number; profit: number }[];
  expenses: ApiExpense[];
  generated_at?: string;
}

export interface HealthResult {
  connected: boolean;
  database: 'connected' | 'disconnected' | 'offline';
  latencyMs: number;
  timestamp?: string;
  message: string;
}

const REQUEST_TIMEOUT_MS = 10000;

async function request<T>(path: string, init: RequestInit = {}, skipAuthBearer = false): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError('Perangkat sedang offline. Data disimpan di antrean lokal.', 0);
  }

  const { apiBaseUrl, apiKey } = getEffectiveConnection();
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (apiKey) {
    headers.set('x-api-key', apiKey);
  }

  if (!skipAuthBearer) {
    try {
      await auth.authStateReady();
      const user = auth.currentUser;
      if (user) {
        const token = await user.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Proceed without bearer token when signed out
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    throw new ApiError('Tidak dapat terhubung ke server Cloud SQL (timeout/offline).', 0);
  }
  clearTimeout(timer);

  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverMessage =
      typeof payload?.error === 'string'
        ? payload.error
        : `Permintaan gagal (HTTP ${response.status}).`;
    throw new ApiError(serverMessage, response.status);
  }

  return (payload ?? {}) as T;
}

export const apiClient = {
  checkHealth: async (): Promise<HealthResult> => {
    const started = performance.now();
    try {
      const res = await request<{ status: string; database: string; timestamp?: string }>(
        '/api/health',
        { method: 'GET' },
        true
      );
      return {
        connected: res.database === 'connected',
        database: res.database === 'connected' ? 'connected' : 'disconnected',
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        timestamp: res.timestamp,
        message: 'Terhubung ke PostgreSQL Cloud SQL',
      };
    } catch (err) {
      const latency = Math.max(1, Math.round(performance.now() - started));
      return {
        connected: false,
        database: err instanceof ApiError && err.status === 0 ? 'offline' : 'disconnected',
        latencyMs: latency,
        message:
          err instanceof Error
            ? `Mode Lokal Offline (${err.message})`
            : 'Mode Lokal Offline',
      };
    }
  },

  // Settings
  getSettings: () => request<{ settings: Partial<StoreSettings>; updated_at: string | null }>('/api/settings'),
  updateSettings: (settings: StoreSettings) =>
    request<{ settings: StoreSettings; updated_at: string }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),

  // Master Menu & Modifier
  getMenus: (isDemo = false) =>
    request<{ menus: ApiMenu[] }>(`/api/menus?is_demo=${isDemo ? 'true' : 'false'}`),
  createMenu: (body: Omit<ApiMenu, 'created_at' | 'updated_at'> & { id?: string }) =>
    request<{ menu: ApiMenu }>('/api/menus', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateMenu: (id: string, body: Partial<Omit<ApiMenu, 'id' | 'created_at' | 'updated_at'>>) =>
    request<{ menu: ApiMenu }>(`/api/menus/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteMenu: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/menus/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  bulkImportMenus: (body: {
    is_demo: boolean;
    duplicate_mode: 'update' | 'skip';
    items: (Omit<ApiMenu, 'created_at' | 'updated_at'> & { id?: string })[];
  }) =>
    request<{ inserted: number; updated: number; skipped: number; menus: ApiMenu[] }>(
      '/api/menus/bulk-import',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getModifiers: (isDemo = false) =>
    request<{ modifiers: ApiModifier[] }>(`/api/modifiers?is_demo=${isDemo ? 'true' : 'false'}`),
  createModifier: (body: Partial<ApiModifier> & { label: string }) =>
    request<{ modifier: ApiModifier }>('/api/modifiers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateModifier: (id: string, body: Partial<Omit<ApiModifier, 'id'>>) =>
    request<{ modifier: ApiModifier }>(`/api/modifiers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteModifier: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/modifiers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Shifts
  getShifts: (isDemo = false) =>
    request<{ shifts: ApiShift[] }>(`/api/shifts?is_demo=${isDemo ? 'true' : 'false'}`),
  getActiveShift: (isDemo = false) =>
    request<{ shift: ApiShift | null; summary: ApiShiftSummary | null }>(
      `/api/shifts/active?is_demo=${isDemo ? 'true' : 'false'}`
    ),
  openShift: (body: {
    id?: string;
    cashier_name: string;
    shift_type?: 'Pagi' | 'Malam';
    opening_cash: number;
    opened_at?: string;
    is_demo?: boolean;
  }) =>
    request<{ shift: ApiShift; summary: ApiShiftSummary }>('/api/shifts/open', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  closeShift: (id: string, body: { actual_closing_cash: number; notes?: string; closed_at?: string }) =>
    request<{ shift: ApiShift; summary: ApiShiftSummary }>(
      `/api/shifts/${encodeURIComponent(id)}/close`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  // Orders
  getOrders: (status?: string, isDemo = false) => {
    const sp = new URLSearchParams();
    if (status) sp.set('status', status);
    sp.set('is_demo', isDemo ? 'true' : 'false');
    return request<{ orders: ApiOrder[] }>(`/api/orders?${sp.toString()}`);
  },
  createOrder: (body: {
    id?: string;
    idempotency_key: string;
    invoice_no?: string;
    status: 'OPEN' | 'PAID' | 'KASBON';
    shift_id?: string | null;
    order_type: 'dine_in' | 'takeaway';
    customer_or_table: string;
    customer_phone?: string;
    discount_type: 'rp' | 'percent';
    discount_value: number;
    payment_method?: 'tunai' | 'qris' | 'kasbon' | null;
    cash_received?: number;
    note?: string;
    is_demo?: boolean;
    created_at?: string;
    items: ApiOrderItem[];
  }) =>
    request<{ order: ApiOrder; deduplicated?: boolean }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateOrder: (
    id: string,
    body: Partial<{
      status: 'OPEN' | 'PAID' | 'KASBON';
      shift_id: string | null;
      order_type: 'dine_in' | 'takeaway';
      customer_or_table: string;
      customer_phone: string;
      discount_type: 'rp' | 'percent';
      discount_value: number;
      payment_method: 'tunai' | 'qris' | 'kasbon' | null;
      cash_received: number;
      note: string;
      items: ApiOrderItem[];
    }>
  ) =>
    request<{ order: ApiOrder }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteOrder: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Expenses & Kasbon Payments
  getExpenses: (shiftId?: string, isDemo = false) => {
    const sp = new URLSearchParams();
    if (shiftId) sp.set('shift_id', shiftId);
    sp.set('is_demo', isDemo ? 'true' : 'false');
    return request<{ expenses: ApiExpense[] }>(`/api/expenses?${sp.toString()}`);
  },
  createExpense: (body: {
    id?: string;
    idempotency_key: string;
    type: 'expense' | 'cash_in';
    category: string;
    description: string;
    amount: number;
    payment_source: 'tunai' | 'transfer';
    shift_id?: string | null;
    is_demo?: boolean;
    created_at?: string;
  }) =>
    request<{ expense: ApiExpense; deduplicated?: boolean }>('/api/expenses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteExpense: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/expenses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getKasbonPayments: (isDemo = false) =>
    request<{ payments: ApiKasbonPayment[] }>(
      `/api/kasbon-payments?is_demo=${isDemo ? 'true' : 'false'}`
    ),
  createKasbonPayment: (body: {
    id?: string;
    idempotency_key: string;
    order_id: string;
    amount: number;
    method: 'tunai' | 'qris';
    shift_id?: string | null;
    note?: string;
    is_demo?: boolean;
  }) =>
    request<{
      payment: ApiKasbonPayment;
      order_kasbon_status: 'unpaid' | 'partial' | 'paid';
      order_paid_amount: number;
      settlement_method?: 'tunai' | 'qris' | null;
      paid_at?: string | null;
      deduplicated?: boolean;
    }>('/api/kasbon-payments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Demo Data Controls
  seedDemoData: () =>
    request<{
      seeded: boolean;
      counts?: { menus: number; modifiers: number; transactions: number; expenses: number };
      quick_checkout_menu_ids?: string[];
    }>('/api/demo-data/seed', { method: 'POST' }),
  deleteDemoData: () =>
    request<{ deleted: boolean; counts?: Record<string, number> }>('/api/demo-data', {
      method: 'DELETE',
    }),

  // Reports Summary (WIB)
  getReportSummary: (params: {
    start?: string;
    end?: string;
    shift_id?: string;
    is_demo?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params.start) sp.set('start', params.start);
    if (params.end) sp.set('end', params.end);
    if (params.shift_id) sp.set('shift_id', params.shift_id);
    sp.set('is_demo', params.is_demo ? 'true' : 'false');
    return request<ApiReportSummary>(`/api/reports/summary?${sp.toString()}`);
  },
};
