import type {
  AppState,
  CashEntry,
  ExpenseCategory,
  ImageKey,
  MenuItem,
  ModifierOption,
  ShiftRecord,
  StoreSettings,
  Transaction,
} from '../types';

export const CATEGORY_IMAGES: Record<ImageKey, string> = {
  mie: '/src/assets/images/mie_telur_warkop_1798215883900.jpg',
  bubur: '/src/assets/images/bubur_ketan_warkop_1798215883679.jpg',
  roti: '/src/assets/images/roti_bakar_warkop_1798215884272.jpg',
  gorengan: '/src/assets/images/gorengan_warkop_1798215894375.jpg',
  kopi: '/src/assets/images/kopi_es_warkop_1798215886444.jpg',
};

export const MENU_CATEGORIES: string[] = [
  'Mie & Telur',
  'Bubur & Roti',
  'Gorengan & Camilan',
  'Kopi & Minuman Hangat',
  'Es & Minuman Dingin',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Bahan Baku',
  'Gas, Listrik & Air',
  'Kemasan',
  'Gaji & Uang Makan',
  'Kebersihan & Operasional',
  'Lainnya',
];

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'WARKOP PD 28 - WARMINDO',
  tagline: 'Mie, Bubur, Roti Bakar & Kopi',
  address: 'Jl. PD 28 · Buka Setiap Hari',
  phone: '0812-0000-0028',
  operatingHours: '07:00 - 02:00 WIB',
  indoorTableCount: 15,
  outdoorTableCount: 5,
  defaultShiftType: 'Pagi',
  defaultOpeningCash: 200000,
  receiptFooter: 'Terima kasih sudah mampir! Semoga rezekinya lancar terus.',
  paperWidth: '58mm',
  showPaymentInfoOnReceipt: false,
  receiptPaymentInfo: '',
  menuCategories: [...MENU_CATEGORIES],
  quickCheckoutMenuIds: [],
};

// Pure empty initial state (strictly zero dummy menus, modifiers, or transactions in Production)
export const createInitialState = (): AppState => ({
  version: 2,
  menu: [],
  transactions: [],
  openBills: [],
  cashEntries: [],
  kasbonPayments: [],
  shifts: [],
  activeShiftId: null,
  settings: { ...DEFAULT_SETTINGS, menuCategories: [...MENU_CATEGORIES], quickCheckoutMenuIds: [] },
  invoiceCounter: 1,
  billCounter: 1,
});

/**
 * Isolated Demo Data Pack — ONLY generated when the user explicitly clicks
 * "Muat Data Demo Warkop PD 28" inside Pengaturan > Data Demo.
 * Every record strictly carries isDemo: true.
 */
export function buildDemoPack(makeId: () => string): {
  menus: MenuItem[];
  modifiers: ModifierOption[];
  shift: ShiftRecord;
  transactions: Transaction[];
  cashEntries: CashEntry[];
  quickCheckoutMenuIds: string[];
} {
  const now = new Date();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();

  const demoMenus: MenuItem[] = [
    { id: makeId(), name: 'Indomie Goreng', category: 'Mie & Telur', sortOrder: 1, sellPrice: 10000, hpp: 4200, modifierType: 'mie', imageKey: 'mie', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Indomie Rebus', category: 'Mie & Telur', sortOrder: 2, sellPrice: 10000, hpp: 4200, modifierType: 'mie', imageKey: 'mie', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Indomie Double', category: 'Mie & Telur', sortOrder: 3, sellPrice: 16000, hpp: 7800, modifierType: 'mie', imageKey: 'mie', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Telur 1/2 Matang', category: 'Mie & Telur', sortOrder: 4, sellPrice: 10000, hpp: 4800, modifierType: 'none', imageKey: 'mie', isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Nasi Putih', category: 'Mie & Telur', sortOrder: 5, sellPrice: 5000, hpp: 2000, modifierType: 'none', imageKey: 'mie', isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Bubur Kacang Hijau', category: 'Bubur & Roti', sortOrder: 6, sellPrice: 10000, hpp: 4000, modifierType: 'none', imageKey: 'bubur', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Ketan Hitam', category: 'Bubur & Roti', sortOrder: 7, sellPrice: 10000, hpp: 4200, modifierType: 'none', imageKey: 'bubur', isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Roti Bakar', category: 'Bubur & Roti', sortOrder: 8, sellPrice: 12000, hpp: 4500, modifierType: 'roti', imageKey: 'roti', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Gorengan', category: 'Gorengan & Camilan', sortOrder: 9, sellPrice: 2000, hpp: 900, modifierType: 'none', imageKey: 'gorengan', isQuickCheckout: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Kerupuk', category: 'Gorengan & Camilan', sortOrder: 10, sellPrice: 2000, hpp: 800, modifierType: 'none', imageKey: 'gorengan', isQuickCheckout: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Kopi', category: 'Kopi & Minuman Hangat', sortOrder: 11, sellPrice: 6000, hpp: 2000, modifierType: 'minuman', imageKey: 'kopi', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Es Teh Manis', category: 'Es & Minuman Dingin', sortOrder: 12, sellPrice: 5000, hpp: 1200, modifierType: 'minuman', imageKey: 'kopi', isBestSeller: true, isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Es Jeruk', category: 'Es & Minuman Dingin', sortOrder: 13, sellPrice: 7000, hpp: 2500, modifierType: 'minuman', imageKey: 'kopi', isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Es Soda Susu', category: 'Es & Minuman Dingin', sortOrder: 14, sellPrice: 12000, hpp: 5500, modifierType: 'minuman', imageKey: 'kopi', isAvailable: true, isDemo: true },
    { id: makeId(), name: 'Es Temu Lawak', category: 'Es & Minuman Dingin', sortOrder: 15, sellPrice: 8000, hpp: 3200, modifierType: 'minuman', imageKey: 'kopi', isAvailable: true, isDemo: true },
  ];

  const demoModifiers: ModifierOption[] = [
    { id: makeId(), modifierType: 'mie_spice', groupName: 'mie', label: 'Normal', priceDelta: 0, hppDelta: 0, sortOrder: 1, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'mie_spice', groupName: 'mie', label: 'Pedas Sedang', priceDelta: 0, hppDelta: 300, sortOrder: 2, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'mie_spice', groupName: 'mie', label: 'Pedas Mampus', priceDelta: 1000, hppDelta: 600, sortOrder: 3, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'mie_egg', groupName: 'mie', label: 'Tanpa Telur', priceDelta: 0, hppDelta: 0, sortOrder: 1, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'mie_egg', groupName: 'mie', label: 'Telur Ceplok', priceDelta: 4000, hppDelta: 2200, sortOrder: 2, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'mie_egg', groupName: 'mie', label: 'Telur Orak-Arik', priceDelta: 4000, hppDelta: 2200, sortOrder: 3, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'roti_flavor', groupName: 'roti', label: 'Cokelat Keju', priceDelta: 2000, hppDelta: 1000, sortOrder: 1, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'roti_flavor', groupName: 'roti', label: 'Susu Keju', priceDelta: 2000, hppDelta: 900, sortOrder: 2, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'roti_flavor', groupName: 'roti', label: 'Nanas / Strawberry', priceDelta: 0, hppDelta: 500, sortOrder: 3, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'minuman', groupName: 'minuman', label: 'Gelas Jumbo', priceDelta: 3000, hppDelta: 1000, sortOrder: 1, isAvailable: true, isDemo: true },
    { id: makeId(), modifierType: 'minuman', groupName: 'minuman', label: 'Less Sugar', priceDelta: 0, hppDelta: 0, sortOrder: 2, isAvailable: true, isDemo: true },
  ];

  const byName = (name: string) => demoMenus.find((m) => m.name === name)!;
  const shiftId = makeId();
  const demoShift: ShiftRecord = {
    id: shiftId,
    cashierName: 'Demo Kasir (Shift Pagi)',
    shiftType: 'Pagi',
    openedAt: minutesAgo(240),
    closedAt: null,
    openingCash: 200000,
    expectedClosingCash: 200000,
    actualClosingCash: null,
    difference: null,
    notes: 'Data simulasi demo',
    isDemo: true,
  };

  const makeTx = (
    idx: number,
    ago: number,
    customer: string,
    method: 'tunai' | 'qris' | 'kasbon',
    lines: { menu: MenuItem; qty: number; modLabel?: string; modPrice?: number; modHpp?: number }[]
  ): Transaction => {
    const items = lines.map((l) => {
      const modPrice = l.modPrice ?? 0;
      const modHpp = l.modHpp ?? 0;
      const unitPrice = l.menu.sellPrice + modPrice;
      const unitHpp = l.menu.hpp + modHpp;
      return {
        lineId: makeId(),
        menuId: l.menu.id,
        name: l.menu.name,
        category: l.menu.category,
        qty: l.qty,
        basePrice: l.menu.sellPrice,
        baseHpp: l.menu.hpp,
        modifierLabel: l.modLabel ?? '',
        modifierPrice: modPrice,
        modifierHpp: modHpp,
        unitPriceSnapshot: unitPrice,
        unitHppSnapshot: unitHpp,
        totalHppSnapshot: unitHpp * l.qty,
        note: '',
      };
    });
    const subtotal = items.reduce((s, i) => s + (i.unitPriceSnapshot ?? 0) * i.qty, 0);
    const totalHpp = items.reduce((s, i) => s + (i.totalHppSnapshot ?? 0), 0);
    return {
      id: makeId(),
      invoiceNo: `DEMO-${String(idx).padStart(3, '0')}`,
      createdAt: minutesAgo(ago),
      paidAt: method === 'kasbon' ? null : minutesAgo(ago),
      shiftId,
      orderType: idx % 2 === 0 ? 'takeaway' : 'dine_in',
      customerOrTable: customer,
      items,
      subtotal,
      discountType: 'rp',
      discountValue: 0,
      discountAmount: 0,
      total: subtotal,
      totalHpp,
      paymentMethod: method,
      cashReceived: method === 'tunai' ? subtotal : method === 'qris' ? subtotal : 0,
      changeAmount: 0,
      kasbonStatus: method === 'kasbon' ? 'unpaid' : 'none',
      paidAmount: method === 'kasbon' ? 0 : subtotal,
      note: 'Transaksi contoh demo',
      isDemo: true,
    };
  };

  const demoTransactions: Transaction[] = [
    makeTx(1, 180, 'Meja 2', 'tunai', [
      { menu: byName('Indomie Goreng'), qty: 2, modLabel: 'Pedas Sedang, Telur Ceplok', modPrice: 4000, modHpp: 2500 },
      { menu: byName('Es Teh Manis'), qty: 2 },
    ]),
    makeTx(2, 130, 'Meja 5', 'qris', [
      { menu: byName('Indomie Double'), qty: 1, modLabel: 'Pedas Mampus, Telur Orak-Arik', modPrice: 5000, modHpp: 2800 },
      { menu: byName('Es Soda Susu'), qty: 1 },
      { menu: byName('Gorengan'), qty: 4 },
    ]),
    makeTx(3, 95, 'Luar 1', 'tunai', [
      { menu: byName('Bubur Kacang Hijau'), qty: 2 },
      { menu: byName('Kopi'), qty: 2 },
      { menu: byName('Kerupuk'), qty: 3 },
    ]),
    makeTx(4, 55, 'Mas Budi (Demo)', 'kasbon', [
      { menu: byName('Roti Bakar'), qty: 1, modLabel: 'Cokelat Keju', modPrice: 2000, modHpp: 1000 },
      { menu: byName('Es Jeruk'), qty: 1 },
      { menu: byName('Indomie Rebus'), qty: 1 },
    ]),
    makeTx(5, 25, 'Meja 1', 'qris', [
      { menu: byName('Ketan Hitam'), qty: 1 },
      { menu: byName('Telur 1/2 Matang'), qty: 1 },
      { menu: byName('Es Temu Lawak'), qty: 1 },
    ]),
  ];

  const demoExpenses: CashEntry[] = [
    {
      id: makeId(),
      type: 'expense',
      category: 'Gas, Listrik & Air',
      description: 'Isi ulang gas LPG 3kg (Demo)',
      amount: 22000,
      paymentSource: 'tunai',
      shiftId,
      createdAt: minutesAgo(150),
      isDemo: true,
    },
    {
      id: makeId(),
      type: 'expense',
      category: 'Bahan Baku',
      description: 'Beli es batu & galon air (Demo)',
      amount: 15000,
      paymentSource: 'tunai',
      shiftId,
      createdAt: minutesAgo(70),
      isDemo: true,
    },
  ];

  const quickCheckoutMenuIds = [byName('Gorengan').id, byName('Kerupuk').id];

  return {
    menus: demoMenus,
    modifiers: demoModifiers,
    shift: demoShift,
    transactions: demoTransactions,
    cashEntries: demoExpenses,
    quickCheckoutMenuIds,
  };
}
