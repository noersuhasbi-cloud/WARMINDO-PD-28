export type TabKey = 'kasir' | 'bills' | 'shift' | 'keuangan' | 'settings';

export type MenuCategory = string;

export type ModifierType = 'none' | 'mie' | 'roti' | 'minuman';

export type ImageKey = 'mie' | 'bubur' | 'roti' | 'gorengan' | 'kopi';

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  sortOrder?: number;
  sellPrice: number;
  hpp: number;
  modifierType: ModifierType;
  imageKey: ImageKey;
  isBestSeller?: boolean;
  isAvailable: boolean;
  isQuickCheckout?: boolean;
  imageUrl?: string | null;
  isDemo?: boolean;
}

export type ModifierGroupType = 'mie_spice' | 'mie_egg' | 'roti_flavor' | 'minuman';
export type ModifierGroupName = 'mie' | 'roti' | 'minuman';

export interface ModifierOption {
  id: string;
  modifierType?: ModifierGroupType;
  groupName?: ModifierGroupName;
  label: string;
  priceDelta: number;
  hppDelta: number;
  sortOrder?: number;
  isAvailable?: boolean;
  isDemo?: boolean;
}

export interface OrderItem {
  lineId: string;
  menuId: string;
  name: string;
  category: MenuCategory;
  qty: number;
  basePrice: number;
  baseHpp: number;
  modifierLabel: string;
  modifierPrice: number;
  modifierHpp: number;
  unitPriceSnapshot?: number;
  unitHppSnapshot?: number;
  totalHppSnapshot?: number;
  note: string;
}

export type OrderType = 'dine_in' | 'takeaway';

export type PaymentMethod = 'tunai' | 'qris' | 'kasbon';

export type KasbonStatus = 'none' | 'unpaid' | 'partial' | 'paid';

export interface Transaction {
  id: string;
  invoiceNo: string;
  createdAt: string;
  paidAt?: string | null;
  shiftId: string | null;
  orderType: OrderType;
  customerOrTable: string;
  customerPhone?: string;
  items: OrderItem[];
  subtotal: number;
  discountType: 'rp' | 'percent';
  discountValue: number;
  discountAmount: number;
  total: number;
  totalHpp: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  changeAmount: number;
  kasbonStatus: KasbonStatus;
  paidAmount: number;
  settlementMethod?: 'tunai' | 'qris' | null;
  note?: string;
  isDemo?: boolean;
}

export interface OpenBill {
  id: string;
  billCode: string;
  tableOrName: string;
  orderType: OrderType;
  items: OrderItem[];
  discountType: 'rp' | 'percent';
  discountValue: number;
  note: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export type CashEntryType = 'expense' | 'cash_in';

export type ExpenseCategory =
  | 'Bahan Baku'
  | 'Gas, Listrik & Air'
  | 'Kemasan'
  | 'Gaji & Uang Makan'
  | 'Kebersihan & Operasional'
  | 'Lainnya';

export interface CashEntry {
  id: string;
  type: CashEntryType;
  category: ExpenseCategory | 'Tambahan Modal' | 'Lainnya';
  description: string;
  amount: number;
  paymentSource: 'tunai' | 'transfer';
  shiftId: string | null;
  createdAt: string;
  isDemo?: boolean;
}

export interface KasbonPayment {
  id: string;
  transactionId: string;
  invoiceNo: string;
  customerName: string;
  amount: number;
  method: 'tunai' | 'qris';
  shiftId: string | null;
  createdAt: string;
  note?: string;
  isDemo?: boolean;
}

export type ShiftType = 'Pagi' | 'Malam';

export interface ShiftRecord {
  id: string;
  cashierName: string;
  shiftType?: ShiftType;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedClosingCash: number;
  actualClosingCash: number | null;
  difference: number | null;
  notes: string;
  isDemo?: boolean;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  address: string;
  phone: string;
  operatingHours: string;
  indoorTableCount: number;
  outdoorTableCount: number;
  defaultShiftType: ShiftType;
  defaultOpeningCash: number;
  receiptFooter: string;
  paperWidth: '58mm' | '80mm';
  showPaymentInfoOnReceipt: boolean;
  receiptPaymentInfo: string;
  menuCategories: string[];
  quickCheckoutMenuIds: string[];
}

export interface AppState {
  version: number;
  menu: MenuItem[];
  transactions: Transaction[];
  openBills: OpenBill[];
  cashEntries: CashEntry[];
  kasbonPayments: KasbonPayment[];
  shifts: ShiftRecord[];
  activeShiftId: string | null;
  settings: StoreSettings;
  invoiceCounter: number;
  billCounter: number;
}

export type SyncActionType =
  | 'OPEN_SHIFT'
  | 'UPSERT_SHIFT'
  | 'UPSERT_SETTINGS'
  | 'UPSERT_CATEGORY'
  | 'UPSERT_MENU'
  | 'DELETE_MENU'
  | 'UPSERT_MODIFIER'
  | 'DELETE_MODIFIER'
  | 'CREATE_ORDER'
  | 'UPDATE_ORDER'
  | 'DELETE_ORDER'
  | 'CREATE_CASH_FLOW'
  | 'CREATE_EXPENSE'
  | 'DELETE_EXPENSE'
  | 'SETTLE_KASBON'
  | 'KASBON_PAYMENT'
  | 'CLOSE_SHIFT';

export interface OfflineQueueItem {
  queueId: string;
  action: SyncActionType;
  entityId: string;
  label: string;
  amount: number;
  createdAt: string;
  isDemo: boolean;
  status: 'pending' | 'failed';
  errorMessage?: string;
  attempts: number;
  payload: Record<string, unknown>;
}

export interface ConnectionConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  autoSync: boolean;
  /** Legacy fields retained solely for backward-compatible localStorage reads */
  apiBaseUrl?: string;
  apiKey?: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'error' | 'info' | 'warning';
}
