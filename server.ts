import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { createPool, db } from './src/db/index.ts';
import { autoMigrateDatabase } from './src/db/migrate.ts';
import {
  appSettings,
  expenses,
  kasbonPayments,
  menus,
  modifiers,
  orderItems,
  orders,
  shifts,
} from './src/db/schema.ts';
import { requireAuth } from './src/middleware/auth.ts';
import { buildDemoPack, DEFAULT_SETTINGS } from './src/data/seed.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WIB_TZ = 'Asia/Jakarta';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function toInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.round(n));
}

function parseBoolQuery(value: unknown, fallback = false): boolean {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return fallback;
}

function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450_000 ? trimmed : null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.length <= 2048 ? trimmed : null;
  }
  return null;
}

function wibDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: WIB_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: Number(pick('hour')),
    dateKey: `${pick('year')}-${pick('month')}-${pick('day')}`,
  };
}

function formatInvoiceWib(prefix: 'PD28' | 'BL', suffix: string): string {
  const { year, month, day } = wibDateParts(new Date());
  return `${prefix}-${year.slice(-2)}${month}${day}-${suffix}`;
}

async function computeShiftTotals(shiftId: string, openingCash: number) {
  const [shiftOrders, shiftExpenses, shiftPayments] = await Promise.all([
    db.select().from(orders).where(eq(orders.shiftId, shiftId)),
    db.select().from(expenses).where(eq(expenses.shiftId, shiftId)),
    db.select().from(kasbonPayments).where(eq(kasbonPayments.shiftId, shiftId)),
  ]);

  const cashSales = shiftOrders
    .filter((o) => o.status === 'PAID' && o.paymentMethod === 'tunai')
    .reduce((s, o) => s + o.total, 0);
  const qrisSales = shiftOrders
    .filter((o) => o.status === 'PAID' && o.paymentMethod === 'qris')
    .reduce((s, o) => s + o.total, 0);
  const kasbonSales = shiftOrders
    .filter((o) => o.status === 'KASBON')
    .reduce((s, o) => s + o.total, 0);

  const kasbonPaidCash = shiftPayments
    .filter((p) => p.method === 'tunai')
    .reduce((s, p) => s + p.amount, 0);
  const kasbonPaidQris = shiftPayments
    .filter((p) => p.method === 'qris')
    .reduce((s, p) => s + p.amount, 0);

  const cashIn = shiftExpenses
    .filter((e) => e.type === 'cash_in' && e.paymentSource === 'tunai')
    .reduce((s, e) => s + e.amount, 0);
  const cashExpense = shiftExpenses
    .filter((e) => e.type === 'expense' && e.paymentSource === 'tunai')
    .reduce((s, e) => s + e.amount, 0);
  const transferExpense = shiftExpenses
    .filter((e) => e.type === 'expense' && e.paymentSource === 'transfer')
    .reduce((s, e) => s + e.amount, 0);

  const expectedClosingCash =
    openingCash + cashSales + kasbonPaidCash + cashIn - cashExpense;

  return {
    opening_cash: openingCash,
    cash_sales: cashSales,
    qris_sales: qrisSales,
    kasbon_sales: kasbonSales,
    kasbon_paid_cash: kasbonPaidCash,
    kasbon_paid_qris: kasbonPaidQris,
    cash_in: cashIn,
    cash_expense: cashExpense,
    transfer_expense: transferExpense,
    expected_closing_cash: expectedClosingCash,
    transaction_count: shiftOrders.filter((o) => o.status !== 'OPEN').length,
  };
}

function mapMenuRow(row: typeof menus.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    sort_order: row.sortOrder,
    sell_price: row.sellPrice,
    hpp: row.hpp,
    modifier_type: row.modifierType,
    modifier_group: row.modifierGroup,
    image_key: row.imageKey,
    image_url: row.imageUrl ?? null,
    is_best_seller: row.isBestSeller,
    is_available: row.isAvailable,
    is_quick_checkout: row.isQuickCheckout,
    is_demo: row.isDemo,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function mapModifierRow(row: typeof modifiers.$inferSelect) {
  return {
    id: row.id,
    modifier_type: row.modifierType,
    group_name: row.groupName,
    label: row.label,
    price_delta: row.priceDelta,
    hpp_delta: row.hppDelta,
    sort_order: row.sortOrder,
    is_available: row.isAvailable,
    is_demo: row.isDemo,
  };
}

function mapShiftRow(row: typeof shifts.$inferSelect) {
  return {
    id: row.id,
    cashier_name: row.cashierName,
    shift_type: row.shiftType,
    status: row.status,
    opening_cash: row.openingCash,
    expected_closing_cash: row.expectedClosingCash,
    actual_closing_cash: row.actualClosingCash,
    difference: row.difference,
    notes: row.notes,
    is_demo: row.isDemo,
    opened_at: row.openedAt.toISOString(),
    closed_at: row.closedAt ? row.closedAt.toISOString() : null,
  };
}

function mapExpenseRow(row: typeof expenses.$inferSelect) {
  return {
    id: row.id,
    idempotency_key: row.idempotencyKey,
    type: row.type,
    category: row.category,
    description: row.description,
    amount: row.amount,
    payment_source: row.paymentSource,
    shift_id: row.shiftId,
    is_demo: row.isDemo,
    created_at: row.createdAt.toISOString(),
  };
}

function mapKasbonPaymentRow(row: typeof kasbonPayments.$inferSelect) {
  return {
    id: row.id,
    idempotency_key: row.idempotencyKey,
    order_id: row.orderId,
    invoice_no: row.invoiceNo,
    customer_name: row.customerName,
    amount: row.amount,
    method: row.method,
    shift_id: row.shiftId,
    note: row.note,
    is_demo: row.isDemo,
    created_at: row.createdAt.toISOString(),
  };
}

function mapOrderRow(
  row: typeof orders.$inferSelect,
  items: (typeof orderItems.$inferSelect)[]
) {
  return {
    id: row.id,
    idempotency_key: row.idempotencyKey,
    invoice_no: row.invoiceNo,
    status: row.status,
    shift_id: row.shiftId,
    order_type: row.orderType,
    customer_or_table: row.customerOrTable,
    customer_phone: row.customerPhone,
    subtotal: row.subtotal,
    discount_type: row.discountType,
    discount_value: row.discountValue,
    discount_amount: row.discountAmount,
    total: row.total,
    total_hpp: row.totalHpp,
    payment_method: row.paymentMethod,
    cash_received: row.cashReceived,
    change_amount: row.changeAmount,
    kasbon_status: row.kasbonStatus,
    paid_amount: row.paidAmount,
    settlement_method: row.settlementMethod ?? null,
    payment_status:
      row.status === 'OPEN'
        ? 'OPEN'
        : row.status === 'KASBON'
          ? row.kasbonStatus === 'paid'
            ? 'PAID'
            : row.kasbonStatus === 'partial'
              ? 'PARTIAL'
              : 'UNPAID'
          : 'PAID',
    note: row.note,
    is_demo: row.isDemo,
    paid_at: row.paidAt ? row.paidAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    items: items.map((it) => ({
      id: it.id,
      menu_id: it.menuId,
      name: it.name,
      category: it.category,
      qty: it.qty,
      base_price: it.basePrice,
      base_hpp: it.baseHpp,
      modifier_label: it.modifierLabel,
      modifier_price: it.modifierPrice,
      modifier_hpp: it.modifierHpp,
      unit_price_snapshot: it.unitPriceSnapshot,
      unit_hpp_snapshot: it.unitHppSnapshot,
      total_hpp_snapshot: it.totalHppSnapshot,
      note: it.note,
    })),
  };
}

interface IncomingOrderItem {
  menu_id?: string | null;
  name?: string;
  category?: string;
  qty?: number;
  base_price?: number;
  base_hpp?: number;
  modifier_label?: string;
  modifier_price?: number;
  modifier_hpp?: number;
  unit_price_snapshot?: number;
  unit_hpp_snapshot?: number;
  total_hpp_snapshot?: number;
  note?: string;
}

function normalizeOrderItems(rawItems: IncomingOrderItem[]) {
  return rawItems.map((it) => {
    const qty = Math.max(1, toInt(it.qty, 1));
    const basePrice = toInt(it.base_price, 0);
    const baseHpp = toInt(it.base_hpp, 0);
    const modifierPrice = toInt(it.modifier_price, 0);
    const modifierHpp = toInt(it.modifier_hpp, 0);
    const unitPriceSnapshot =
      it.unit_price_snapshot !== undefined
        ? toInt(it.unit_price_snapshot, basePrice + modifierPrice)
        : basePrice + modifierPrice;
    const unitHppSnapshot =
      it.unit_hpp_snapshot !== undefined
        ? toInt(it.unit_hpp_snapshot, baseHpp + modifierHpp)
        : baseHpp + modifierHpp;
    const totalHppSnapshot =
      it.total_hpp_snapshot !== undefined
        ? toInt(it.total_hpp_snapshot, unitHppSnapshot * qty)
        : unitHppSnapshot * qty;

    return {
      menuId: isUuid(it.menu_id) ? it.menu_id : null,
      name: String(it.name ?? 'Menu').trim() || 'Menu',
      category: String(it.category ?? '').trim(),
      qty,
      basePrice,
      baseHpp,
      modifierLabel: String(it.modifier_label ?? '').trim(),
      modifierPrice,
      modifierHpp,
      modifiersJson: {
        label: String(it.modifier_label ?? '').trim(),
        price: modifierPrice,
        hpp: modifierHpp,
      },
      unitPriceSnapshot,
      unitHppSnapshot,
      totalHppSnapshot,
      note: String(it.note ?? '').trim(),
    };
  });
}

function computeOrderTotals(
  items: ReturnType<typeof normalizeOrderItems>,
  discountType: string,
  discountValueRaw: number
) {
  const subtotal = items.reduce((s, it) => s + it.unitPriceSnapshot * it.qty, 0);
  const totalHpp = items.reduce((s, it) => s + it.totalHppSnapshot, 0);
  const dType = discountType === 'percent' ? 'percent' : 'rp';
  const dVal = Math.max(0, toInt(discountValueRaw, 0));
  const discountAmount =
    dType === 'percent'
      ? Math.round((subtotal * Math.min(100, dVal)) / 100)
      : Math.min(subtotal, dVal);
  const total = Math.max(0, subtotal - discountAmount);
  return { subtotal, totalHpp, discountType: dType, discountValue: dVal, discountAmount, total };
}

function handleDbError(res: Response, label: string, error: unknown) {
  console.error(`[API Error] ${label}:`, error);
  res.status(500).json({ error: 'Terjadi gangguan pada server database. Silakan coba lagi.' });
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// CORS headers for cross-origin POS clients
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// --- PUBLIC HEALTH CHECK ---
app.get('/api/health', async (_req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const pool = createPool();
    const result = await pool.query('SELECT NOW() AS now, 1 AS ok');
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: result.rows[0]?.now ?? new Date().toISOString(),
      latency_ms: Date.now() - startedAt,
    });
  } catch (error) {
    console.error('[Health Check] DB unavailable:', error);
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      error: 'Database Cloud SQL tidak dapat dijangkau.',
      latency_ms: Date.now() - startedAt,
    });
  }
});

// Protect all other /api/* routes via Firebase Auth ID token or configured x-api-key
app.use('/api', requireAuth);

// --- SETTINGS ---
app.get('/api/settings', async (_req: Request, res: Response) => {
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, 'default'))
      .limit(1);
    const merged = {
      ...DEFAULT_SETTINGS,
      ...(row?.data ?? {}),
    };
    res.json({ settings: merged, updated_at: row?.updatedAt?.toISOString() ?? null });
  } catch (error) {
    handleDbError(res, 'GET /api/settings', error);
  }
});

app.put('/api/settings', async (req: Request, res: Response) => {
  try {
    const incoming = req.body?.settings ?? req.body ?? {};
    const sanitized = {
      storeName: String(incoming.storeName ?? DEFAULT_SETTINGS.storeName).trim() || DEFAULT_SETTINGS.storeName,
      tagline: String(incoming.tagline ?? DEFAULT_SETTINGS.tagline).trim(),
      address: String(incoming.address ?? DEFAULT_SETTINGS.address).trim(),
      phone: String(incoming.phone ?? DEFAULT_SETTINGS.phone).trim(),
      operatingHours: String(incoming.operatingHours ?? DEFAULT_SETTINGS.operatingHours).trim() || DEFAULT_SETTINGS.operatingHours,
      indoorTableCount: Math.max(1, Math.min(100, toInt(incoming.indoorTableCount, 15))),
      outdoorTableCount: Math.max(0, Math.min(100, toInt(incoming.outdoorTableCount, 5))),
      defaultShiftType: incoming.defaultShiftType === 'Malam' ? 'Malam' : 'Pagi',
      defaultOpeningCash: toInt(incoming.defaultOpeningCash, 200000),
      receiptFooter: String(incoming.receiptFooter ?? DEFAULT_SETTINGS.receiptFooter).trim(),
      paperWidth: incoming.paperWidth === '80mm' ? '80mm' : '58mm',
      showPaymentInfoOnReceipt: Boolean(incoming.showPaymentInfoOnReceipt),
      receiptPaymentInfo: String(incoming.receiptPaymentInfo ?? '').trim(),
      menuCategories: (() => {
        const cleaned = Array.isArray(incoming.menuCategories)
          ? incoming.menuCategories.map((c: unknown) => String(c).trim()).filter(Boolean)
          : [];
        return cleaned.length > 0 ? cleaned : DEFAULT_SETTINGS.menuCategories;
      })(),
      quickCheckoutMenuIds: Array.isArray(incoming.quickCheckoutMenuIds)
        ? incoming.quickCheckoutMenuIds.filter((id: unknown) => typeof id === 'string').slice(0, 3)
        : [],
    };

    const [saved] = await db
      .insert(appSettings)
      .values({ id: 'default', data: sanitized, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.id,
        set: { data: sanitized, updatedAt: new Date() },
      })
      .returning();

    res.json({ settings: saved.data, updated_at: saved.updatedAt.toISOString() });
  } catch (error) {
    handleDbError(res, 'PUT /api/settings', error);
  }
});

// --- MENUS ---
app.get('/api/menus', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const rows = await db
      .select()
      .from(menus)
      .where(eq(menus.isDemo, isDemo))
      .orderBy(asc(menus.sortOrder), asc(menus.category), asc(menus.name));
    res.json({ menus: rows.map(mapMenuRow) });
  } catch (error) {
    handleDbError(res, 'GET /api/menus', error);
  }
});

app.post('/api/menus', async (req: Request, res: Response) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const category = String(req.body?.category ?? '').trim();
    if (!name || !category) {
      res.status(400).json({ error: 'Nama menu dan kategori wajib diisi.' });
      return;
    }
    const mtRaw = String(req.body?.modifier_type ?? req.body?.modifierType ?? 'none');
    const modifierType = ['none', 'mie', 'roti', 'minuman'].includes(mtRaw) ? mtRaw : 'none';
    const ikRaw = String(req.body?.image_key ?? req.body?.imageKey ?? 'mie');
    const imageKey = ['mie', 'bubur', 'roti', 'gorengan', 'kopi'].includes(ikRaw) ? ikRaw : 'mie';
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    const hasImageUrlField =
      req.body !== null &&
      typeof req.body === 'object' &&
      ('image_url' in req.body || 'imageUrl' in req.body);
    const imageUrl = hasImageUrlField
      ? sanitizeImageUrl(req.body?.image_url ?? req.body?.imageUrl)
      : null;

    const values = {
      ...(clientId ? { id: clientId } : {}),
      name,
      category,
      sortOrder: toInt(req.body?.sort_order ?? req.body?.sortOrder, 0),
      sellPrice: toInt(req.body?.sell_price ?? req.body?.sellPrice, 0),
      hpp: toInt(req.body?.hpp, 0),
      modifierType,
      modifierGroup: String(req.body?.modifier_group ?? modifierType),
      imageKey,
      ...(hasImageUrlField ? { imageUrl } : {}),
      isBestSeller: Boolean(req.body?.is_best_seller ?? req.body?.isBestSeller),
      isAvailable: req.body?.is_available ?? req.body?.isAvailable ?? true,
      isQuickCheckout: Boolean(req.body?.is_quick_checkout ?? req.body?.isQuickCheckout),
      isDemo,
      updatedAt: new Date(),
    };

    const [created] = await db
      .insert(menus)
      .values(values)
      .onConflictDoUpdate({
        target: menus.id,
        set: {
          name: values.name,
          category: values.category,
          sortOrder: values.sortOrder,
          sellPrice: values.sellPrice,
          hpp: values.hpp,
          modifierType: values.modifierType,
          modifierGroup: values.modifierGroup,
          imageKey: values.imageKey,
          ...(hasImageUrlField ? { imageUrl } : {}),
          isBestSeller: values.isBestSeller,
          isAvailable: values.isAvailable,
          isQuickCheckout: values.isQuickCheckout,
          isDemo: values.isDemo,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.status(201).json({ menu: mapMenuRow(created) });
  } catch (error) {
    handleDbError(res, 'POST /api/menus', error);
  }
});

app.post('/api/menus/bulk-import', async (req: Request, res: Response) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris menu valid untuk diimpor.' });
      return;
    }
    if (rawItems.length > 500) {
      res.status(400).json({ error: 'Maksimal 500 menu per sekali impor.' });
      return;
    }
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const duplicateMode = req.body?.duplicate_mode === 'skip' ? 'skip' : 'update';

    const pool = createPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query(
        `SELECT id, name, category FROM menus WHERE is_demo = $1`,
        [isDemo]
      );
      const existingByKey = new Map<string, string>();
      for (const row of existingRes.rows) {
        const key = `${String(row.name).trim().toLowerCase()}::${String(row.category).trim().toLowerCase()}`;
        existingByKey.set(key, String(row.id));
      }

      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      const savedMenus: Record<string, unknown>[] = [];

      for (const item of rawItems) {
        const name = String(item?.name ?? '').trim();
        const category = String(item?.category ?? '').trim();
        const sellPrice = toInt(item?.sell_price ?? item?.sellPrice, 0);
        const hpp = toInt(item?.hpp, 0);
        if (!name || !category || sellPrice <= 0) {
          skipped += 1;
          continue;
        }
        const mtRaw = String(item?.modifier_group ?? item?.modifier_type ?? 'none').toLowerCase();
        const modifierType = ['none', 'mie', 'roti', 'minuman'].includes(mtRaw) ? mtRaw : 'none';
        const ikRaw = String(item?.image_key ?? item?.imageKey ?? 'mie');
        const imageKey = ['mie', 'bubur', 'roti', 'gorengan', 'kopi'].includes(ikRaw) ? ikRaw : 'mie';
        const hasImageUrl = item !== null && typeof item === 'object' && ('image_url' in item || 'imageUrl' in item);
        const imageUrl = hasImageUrl ? sanitizeImageUrl(item?.image_url ?? item?.imageUrl) : null;
        const isAvailable = item?.is_available ?? item?.isAvailable ?? true;
        const isBestSeller = Boolean(item?.is_best_seller ?? item?.isBestSeller);
        const isQuickCheckout = Boolean(item?.is_quick_checkout ?? item?.isQuickCheckout);
        const sortOrder = toInt(item?.sort_order ?? item?.sortOrder, 0);

        const matchKey = `${name.toLowerCase()}::${category.toLowerCase()}`;
        const existingId = existingByKey.get(matchKey);

        if (existingId) {
          if (duplicateMode === 'skip') {
            skipped += 1;
            continue;
          }
          const updRes = await client.query(
            `UPDATE menus SET
               sell_price = $2,
               hpp = $3,
               modifier_type = $4,
               modifier_group = $4,
               image_key = $5,
               image_url = CASE WHEN $6::boolean THEN $7 ELSE image_url END,
               is_available = $8,
               is_best_seller = $9,
               is_quick_checkout = $10,
               updated_at = NOW()
             WHERE id = $1 AND is_demo = $11
             RETURNING id, name, category, sort_order, sell_price, hpp, modifier_type, modifier_group,
                       image_key, image_url, is_best_seller, is_available, is_quick_checkout, is_demo,
                       created_at, updated_at`,
            [
              existingId,
              sellPrice,
              hpp,
              modifierType,
              imageKey,
              hasImageUrl && imageUrl !== null,
              imageUrl,
              Boolean(isAvailable),
              isBestSeller,
              isQuickCheckout,
              isDemo,
            ]
          );
          if (updRes.rows[0]) {
            savedMenus.push(updRes.rows[0]);
            updated += 1;
          }
        } else {
          const newId = isUuid(item?.id) ? item.id : crypto.randomUUID();
          const insRes = await client.query(
            `INSERT INTO menus (
               id, name, category, sort_order, sell_price, hpp, modifier_type, modifier_group,
               image_key, image_url, is_best_seller, is_available, is_quick_checkout, is_demo, updated_at
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,$12,$13,NOW())
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name,
               category = EXCLUDED.category,
               sell_price = EXCLUDED.sell_price,
               hpp = EXCLUDED.hpp,
               modifier_type = EXCLUDED.modifier_type,
               modifier_group = EXCLUDED.modifier_group,
               image_key = EXCLUDED.image_key,
               image_url = COALESCE(EXCLUDED.image_url, menus.image_url),
               is_best_seller = EXCLUDED.is_best_seller,
               is_available = EXCLUDED.is_available,
               is_quick_checkout = EXCLUDED.is_quick_checkout,
               updated_at = NOW()
             RETURNING id, name, category, sort_order, sell_price, hpp, modifier_type, modifier_group,
                       image_key, image_url, is_best_seller, is_available, is_quick_checkout, is_demo,
                       created_at, updated_at`,
            [
              newId,
              name,
              category,
              sortOrder,
              sellPrice,
              hpp,
              modifierType,
              imageKey,
              imageUrl,
              isBestSeller,
              Boolean(isAvailable),
              isQuickCheckout,
              isDemo,
            ]
          );
          if (insRes.rows[0]) {
            existingByKey.set(matchKey, String(insRes.rows[0].id));
            savedMenus.push(insRes.rows[0]);
            inserted += 1;
          }
        }
      }

      await client.query('COMMIT');
      res.status(200).json({ inserted, updated, skipped, menus: savedMenus });
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (error) {
    handleDbError(res, 'POST /api/menus/bulk-import', error);
  }
});

app.put('/api/menus/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID menu tidak valid.' });
      return;
    }
    const updates: Partial<typeof menus.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body?.category !== undefined) updates.category = String(req.body.category).trim();
    if (req.body?.sort_order !== undefined || req.body?.sortOrder !== undefined) {
      updates.sortOrder = toInt(req.body.sort_order ?? req.body.sortOrder, 0);
    }
    if (req.body?.sell_price !== undefined || req.body?.sellPrice !== undefined) {
      updates.sellPrice = toInt(req.body.sell_price ?? req.body.sellPrice, 0);
    }
    if (req.body?.hpp !== undefined) updates.hpp = toInt(req.body.hpp, 0);
    if (req.body?.modifier_type !== undefined || req.body?.modifierType !== undefined) {
      const mt = String(req.body.modifier_type ?? req.body.modifierType);
      if (['none', 'mie', 'roti', 'minuman'].includes(mt)) {
        updates.modifierType = mt;
        updates.modifierGroup = mt;
      }
    }
    if (req.body?.image_key !== undefined || req.body?.imageKey !== undefined) {
      const ik = String(req.body.image_key ?? req.body.imageKey);
      if (['mie', 'bubur', 'roti', 'gorengan', 'kopi'].includes(ik)) updates.imageKey = ik;
    }
    if ('image_url' in (req.body ?? {}) || 'imageUrl' in (req.body ?? {})) {
      updates.imageUrl = sanitizeImageUrl(req.body?.image_url ?? req.body?.imageUrl);
    }
    if (req.body?.is_best_seller !== undefined || req.body?.isBestSeller !== undefined) {
      updates.isBestSeller = Boolean(req.body.is_best_seller ?? req.body.isBestSeller);
    }
    if (req.body?.is_available !== undefined || req.body?.isAvailable !== undefined) {
      updates.isAvailable = Boolean(req.body.is_available ?? req.body.isAvailable);
    }
    if (req.body?.is_quick_checkout !== undefined || req.body?.isQuickCheckout !== undefined) {
      updates.isQuickCheckout = Boolean(req.body.is_quick_checkout ?? req.body.isQuickCheckout);
    }

    const [updated] = await db.update(menus).set(updates).where(eq(menus.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Menu tidak ditemukan.' });
      return;
    }
    res.json({ menu: mapMenuRow(updated) });
  } catch (error) {
    handleDbError(res, 'PUT /api/menus/:id', error);
  }
});

app.delete('/api/menus/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID menu tidak valid.' });
      return;
    }
    const [deleted] = await db.delete(menus).where(eq(menus.id, id)).returning();
    if (!deleted) {
      res.json({ deleted: true, id, alreadyGone: true });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error) {
    handleDbError(res, 'DELETE /api/menus/:id', error);
  }
});

// --- MODIFIERS ---
app.get('/api/modifiers', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const rows = await db
      .select()
      .from(modifiers)
      .where(eq(modifiers.isDemo, isDemo))
      .orderBy(asc(modifiers.groupName), asc(modifiers.modifierType), asc(modifiers.sortOrder), asc(modifiers.label));
    res.json({ modifiers: rows.map(mapModifierRow) });
  } catch (error) {
    handleDbError(res, 'GET /api/modifiers', error);
  }
});

app.post('/api/modifiers', async (req: Request, res: Response) => {
  try {
    const label = String(req.body?.label ?? '').trim();
    if (!label) {
      res.status(400).json({ error: 'Nama topping/modifier wajib diisi.' });
      return;
    }
    const groupRaw = String(req.body?.group_name ?? req.body?.groupName ?? 'mie');
    const groupName = ['mie', 'roti', 'minuman'].includes(groupRaw) ? groupRaw : 'mie';
    const mtRaw = String(
      req.body?.modifier_type ??
        req.body?.modifierType ??
        (groupName === 'roti' ? 'roti_flavor' : groupName === 'minuman' ? 'minuman' : 'mie_egg')
    );
    const modifierType = ['mie_spice', 'mie_egg', 'roti_flavor', 'minuman'].includes(mtRaw)
      ? mtRaw
      : 'mie_egg';
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    const values = {
      ...(clientId ? { id: clientId } : {}),
      modifierType,
      groupName,
      label,
      priceDelta: toInt(req.body?.price_delta ?? req.body?.extra_price, 0),
      hppDelta: toInt(req.body?.hpp_delta ?? req.body?.extra_hpp, 0),
      sortOrder: toInt(req.body?.sort_order, 0),
      isAvailable: req.body?.is_available ?? true,
      isDemo,
      updatedAt: new Date(),
    };

    const [created] = await db
      .insert(modifiers)
      .values(values)
      .onConflictDoUpdate({
        target: modifiers.id,
        set: {
          modifierType: values.modifierType,
          groupName: values.groupName,
          label: values.label,
          priceDelta: values.priceDelta,
          hppDelta: values.hppDelta,
          sortOrder: values.sortOrder,
          isAvailable: values.isAvailable,
          isDemo: values.isDemo,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.status(201).json({ modifier: mapModifierRow(created) });
  } catch (error) {
    handleDbError(res, 'POST /api/modifiers', error);
  }
});

app.put('/api/modifiers/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID modifier tidak valid.' });
      return;
    }
    const updates: Partial<typeof modifiers.$inferInsert> = { updatedAt: new Date() };
    if (req.body?.label !== undefined) updates.label = String(req.body.label).trim();
    if (req.body?.group_name !== undefined || req.body?.groupName !== undefined) {
      const g = String(req.body.group_name ?? req.body.groupName);
      if (['mie', 'roti', 'minuman'].includes(g)) updates.groupName = g;
    }
    if (req.body?.modifier_type !== undefined || req.body?.modifierType !== undefined) {
      const mt = String(req.body.modifier_type ?? req.body.modifierType);
      if (['mie_spice', 'mie_egg', 'roti_flavor', 'minuman'].includes(mt)) updates.modifierType = mt;
    }
    if (req.body?.price_delta !== undefined || req.body?.extra_price !== undefined) {
      updates.priceDelta = toInt(req.body.price_delta ?? req.body.extra_price, 0);
    }
    if (req.body?.hpp_delta !== undefined || req.body?.extra_hpp !== undefined) {
      updates.hppDelta = toInt(req.body.hpp_delta ?? req.body.extra_hpp, 0);
    }
    if (req.body?.is_available !== undefined) updates.isAvailable = Boolean(req.body.is_available);
    if (req.body?.sort_order !== undefined) updates.sortOrder = toInt(req.body.sort_order, 0);

    const [updated] = await db
      .update(modifiers)
      .set(updates)
      .where(eq(modifiers.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Modifier tidak ditemukan.' });
      return;
    }
    res.json({ modifier: mapModifierRow(updated) });
  } catch (error) {
    handleDbError(res, 'PUT /api/modifiers/:id', error);
  }
});

app.delete('/api/modifiers/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID modifier tidak valid.' });
      return;
    }
    await db.delete(modifiers).where(eq(modifiers.id, id));
    res.json({ deleted: true, id });
  } catch (error) {
    handleDbError(res, 'DELETE /api/modifiers/:id', error);
  }
});

// --- SHIFTS ---
app.get('/api/shifts', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const rows = await db
      .select()
      .from(shifts)
      .where(eq(shifts.isDemo, isDemo))
      .orderBy(desc(shifts.openedAt))
      .limit(50);
    const enriched = await Promise.all(
      rows.map(async (r) => ({
        ...mapShiftRow(r),
        summary: await computeShiftTotals(r.id, r.openingCash),
      }))
    );
    res.json({ shifts: enriched });
  } catch (error) {
    handleDbError(res, 'GET /api/shifts', error);
  }
});

app.get('/api/shifts/active', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const [active] = await db
      .select()
      .from(shifts)
      .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, isDemo)))
      .orderBy(desc(shifts.openedAt))
      .limit(1);
    if (!active) {
      res.json({ shift: null, summary: null });
      return;
    }
    const summary = await computeShiftTotals(active.id, active.openingCash);
    res.json({
      shift: mapShiftRow({ ...active, expectedClosingCash: summary.expected_closing_cash }),
      summary,
    });
  } catch (error) {
    handleDbError(res, 'GET /api/shifts/active', error);
  }
});

app.post('/api/shifts/open', async (req: Request, res: Response) => {
  try {
    const cashierName = String(req.body?.cashier_name ?? req.body?.cashierName ?? '').trim();
    if (!cashierName) {
      res.status(400).json({ error: 'Nama kasir wajib diisi.' });
      return;
    }
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    if (clientId) {
      const [existingById] = await db
        .select()
        .from(shifts)
        .where(eq(shifts.id, clientId))
        .limit(1);
      if (existingById) {
        const summary = await computeShiftTotals(existingById.id, existingById.openingCash);
        res.status(200).json({ shift: mapShiftRow(existingById), summary, deduplicated: true });
        return;
      }
    }

    const [existingOpen] = await db
      .select()
      .from(shifts)
      .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, isDemo)))
      .limit(1);
    if (existingOpen) {
      res.status(409).json({
        error: 'Masih ada shift yang berstatus OPEN. Tutup terlebih dahulu.',
        shift: mapShiftRow(existingOpen),
      });
      return;
    }

    const openingCash = toInt(req.body?.opening_cash ?? req.body?.openingCash, 0);
    const shiftType = req.body?.shift_type === 'Malam' ? 'Malam' : 'Pagi';
    const openedAt = req.body?.opened_at ? new Date(String(req.body.opened_at)) : new Date();

    const [created] = await db
      .insert(shifts)
      .values({
        ...(clientId ? { id: clientId } : {}),
        cashierName,
        shiftType,
        status: 'OPEN',
        openingCash,
        expectedClosingCash: openingCash,
        isDemo,
        openedAt: Number.isNaN(openedAt.getTime()) ? new Date() : openedAt,
      })
      .returning();
    const summary = await computeShiftTotals(created.id, created.openingCash);
    res.status(201).json({ shift: mapShiftRow(created), summary });
  } catch (error) {
    handleDbError(res, 'POST /api/shifts/open', error);
  }
});

app.post('/api/shifts/:id/close', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID shift tidak valid.' });
      return;
    }
    const [shift] = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1);
    if (!shift) {
      res.status(404).json({ error: 'Shift tidak ditemukan.' });
      return;
    }
    if (shift.status === 'CLOSED') {
      const summary = await computeShiftTotals(shift.id, shift.openingCash);
      res.status(409).json({ error: 'Shift ini sudah ditutup.', shift: mapShiftRow(shift), summary });
      return;
    }
    const summary = await computeShiftTotals(shift.id, shift.openingCash);
    const actualClosingCash = toInt(
      req.body?.actual_closing_cash ?? req.body?.actualClosingCash,
      0
    );
    const difference = actualClosingCash - summary.expected_closing_cash;
    const notes = String(req.body?.notes ?? '').trim();
    const closedAt = req.body?.closed_at ? new Date(String(req.body.closed_at)) : new Date();

    const [updated] = await db
      .update(shifts)
      .set({
        status: 'CLOSED',
        expectedClosingCash: summary.expected_closing_cash,
        actualClosingCash,
        difference,
        notes,
        closedAt: Number.isNaN(closedAt.getTime()) ? new Date() : closedAt,
      })
      .where(eq(shifts.id, id))
      .returning();

    res.json({ shift: mapShiftRow(updated), summary });
  } catch (error) {
    handleDbError(res, 'POST /api/shifts/:id/close', error);
  }
});

// --- ORDERS (OPEN BILL, PAID, KASBON) ---
app.get('/api/orders', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const statusParam = String(req.query['status'] ?? '').trim();
    const statuses = statusParam
      ? statusParam
          .split('|')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => ['OPEN', 'PAID', 'KASBON'].includes(s))
      : [];

    const conditions = [eq(orders.isDemo, isDemo)];
    if (statuses.length > 0) conditions.push(inArray(orders.status, statuses));

    const orderRows = await db
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt));

    if (orderRows.length === 0) {
      res.json({ orders: [] });
      return;
    }

    const orderIds = orderRows.map((o) => o.id);
    const itemRows = await db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, orderIds));

    const itemsByOrder: Record<string, (typeof orderItems.$inferSelect)[]> = {};
    for (const it of itemRows) {
      if (!itemsByOrder[it.orderId]) itemsByOrder[it.orderId] = [];
      itemsByOrder[it.orderId].push(it);
    }

    res.json({
      orders: orderRows.map((row) => mapOrderRow(row, itemsByOrder[row.id] ?? [])),
    });
  } catch (error) {
    handleDbError(res, 'GET /api/orders', error);
  }
});

app.post('/api/orders', async (req: Request, res: Response) => {
  try {
    const idempotencyKey = String(req.body?.idempotency_key ?? '').trim();
    if (!idempotencyKey) {
      res.status(400).json({ error: 'idempotency_key wajib disertakan.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing) {
      const existingItems = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, existing.id));
      res.status(200).json({ order: mapOrderRow(existing, existingItems), deduplicated: true });
      return;
    }

    const rawItems: IncomingOrderItem[] = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Pesanan minimal harus memiliki 1 item.' });
      return;
    }

    const status = ['OPEN', 'PAID', 'KASBON'].includes(String(req.body?.status ?? '').toUpperCase())
      ? String(req.body.status).toUpperCase()
      : 'OPEN';
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    const items = normalizeOrderItems(rawItems);
    const totals = computeOrderTotals(
      items,
      String(req.body?.discount_type ?? 'rp'),
      Number(req.body?.discount_value ?? 0)
    );

    const paymentMethod =
      status === 'OPEN'
        ? null
        : status === 'KASBON'
          ? 'kasbon'
          : req.body?.payment_method === 'qris'
            ? 'qris'
            : 'tunai';

    const customerOrTable =
      String(req.body?.customer_or_table ?? '').trim() ||
      (req.body?.order_type === 'takeaway' ? 'Umum (Bungkus)' : 'Umum (Makan Sini)');
    if (status === 'KASBON' && !String(req.body?.customer_or_table ?? '').trim()) {
      res.status(400).json({ error: 'Nama pelanggan wajib diisi untuk transaksi Kasbon.' });
      return;
    }

    const cashReceived =
      status === 'PAID' && paymentMethod === 'tunai'
        ? Math.max(totals.total, toInt(req.body?.cash_received, totals.total))
        : status === 'PAID' && paymentMethod === 'qris'
          ? totals.total
          : 0;
    const changeAmount =
      status === 'PAID' && paymentMethod === 'tunai'
        ? Math.max(0, cashReceived - totals.total)
        : 0;

    let shiftId: string | null = isUuid(req.body?.shift_id) ? req.body.shift_id : null;
    if (shiftId) {
      const [foundShift] = await db.select({ id: shifts.id }).from(shifts).where(eq(shifts.id, shiftId)).limit(1);
      if (!foundShift) shiftId = null;
    }
    if (!shiftId && status !== 'OPEN') {
      const [active] = await db
        .select()
        .from(shifts)
        .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, isDemo)))
        .orderBy(desc(shifts.openedAt))
        .limit(1);
      shiftId = active?.id ?? null;
    }

    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const invoiceNo =
      typeof req.body?.invoice_no === 'string' && req.body.invoice_no.trim()
        ? req.body.invoice_no.trim()
        : formatInvoiceWib(status === 'OPEN' ? 'BL' : 'PD28', suffix);
    const createdAt = req.body?.created_at ? new Date(String(req.body.created_at)) : new Date();
    const safeCreatedAt = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;

    const result = await db.transaction(async (tx) => {
      const [createdOrder] = await tx
        .insert(orders)
        .values({
          ...(clientId ? { id: clientId } : {}),
          idempotencyKey,
          invoiceNo,
          status,
          shiftId,
          orderType: req.body?.order_type === 'takeaway' ? 'takeaway' : 'dine_in',
          customerOrTable,
          customerPhone: req.body?.customer_phone ? String(req.body.customer_phone).trim() : null,
          subtotal: totals.subtotal,
          discountType: totals.discountType,
          discountValue: totals.discountValue,
          discountAmount: totals.discountAmount,
          total: totals.total,
          totalHpp: totals.totalHpp,
          paymentMethod,
          cashReceived,
          changeAmount,
          kasbonStatus: status === 'KASBON' ? 'unpaid' : 'none',
          paidAmount: status === 'PAID' ? totals.total : 0,
          note: String(req.body?.note ?? '').trim(),
          isDemo,
          paidAt: status === 'PAID' ? safeCreatedAt : null,
          createdAt: safeCreatedAt,
          updatedAt: safeCreatedAt,
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(items.map((it) => ({ ...it, orderId: createdOrder.id })))
        .returning();

      return { createdOrder, insertedItems };
    });

    res.status(201).json({ order: mapOrderRow(result.createdOrder, result.insertedItems) });
  } catch (error) {
    handleDbError(res, 'POST /api/orders', error);
  }
});

app.put('/api/orders/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID order tidak valid.' });
      return;
    }

    const [current] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!current) {
      res.status(404).json({ error: 'Order / Bill tidak ditemukan.' });
      return;
    }

    const nextStatus = ['OPEN', 'PAID', 'KASBON'].includes(
      String(req.body?.status ?? current.status).toUpperCase()
    )
      ? String(req.body?.status ?? current.status).toUpperCase()
      : current.status;

    const result = await db.transaction(async (tx) => {
      let currentItems = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, id));

      let subtotal = current.subtotal;
      let totalHpp = current.totalHpp;
      let discountType = req.body?.discount_type ?? current.discountType;
      let discountValue = req.body?.discount_value ?? current.discountValue;
      let discountAmount = current.discountAmount;
      let total = current.total;

      if (Array.isArray(req.body?.items)) {
        const normalized = normalizeOrderItems(req.body.items);
        if (normalized.length === 0) {
          throw new Error('EMPTY_ITEMS');
        }
        await tx.delete(orderItems).where(eq(orderItems.orderId, id));
        currentItems = await tx
          .insert(orderItems)
          .values(normalized.map((it) => ({ ...it, orderId: id })))
          .returning();
        const computed = computeOrderTotals(normalized, String(discountType), Number(discountValue));
        subtotal = computed.subtotal;
        totalHpp = computed.totalHpp;
        discountType = computed.discountType;
        discountValue = computed.discountValue;
        discountAmount = computed.discountAmount;
        total = computed.total;
      }

      let shiftId = isUuid(req.body?.shift_id) ? req.body.shift_id : current.shiftId;
      if (!shiftId && nextStatus !== 'OPEN') {
        const [active] = await tx
          .select()
          .from(shifts)
          .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, current.isDemo)))
          .orderBy(desc(shifts.openedAt))
          .limit(1);
        shiftId = active?.id ?? null;
      }

      const paymentMethod =
        nextStatus === 'OPEN'
          ? null
          : nextStatus === 'KASBON'
            ? 'kasbon'
            : (req.body?.payment_method ?? current.paymentMethod) === 'qris'
              ? 'qris'
              : 'tunai';

      const cashReceived =
        nextStatus === 'PAID' && paymentMethod === 'tunai'
          ? Math.max(total, toInt(req.body?.cash_received, total))
          : nextStatus === 'PAID' && paymentMethod === 'qris'
            ? total
            : 0;
      const changeAmount =
        nextStatus === 'PAID' && paymentMethod === 'tunai'
          ? Math.max(0, cashReceived - total)
          : 0;

      let invoiceNo = current.invoiceNo;
      if (current.status === 'OPEN' && nextStatus !== 'OPEN' && invoiceNo.startsWith('BL-')) {
        const suffix = invoiceNo.split('-').pop() ?? Math.random().toString(36).slice(2, 6).toUpperCase();
        invoiceNo = formatInvoiceWib('PD28', suffix);
      }

      const [updated] = await tx
        .update(orders)
        .set({
          invoiceNo,
          status: nextStatus,
          shiftId,
          orderType:
            req.body?.order_type !== undefined
              ? req.body.order_type === 'takeaway'
                ? 'takeaway'
                : 'dine_in'
              : current.orderType,
          customerOrTable:
            req.body?.customer_or_table !== undefined
              ? String(req.body.customer_or_table).trim() || current.customerOrTable
              : current.customerOrTable,
          customerPhone:
            req.body?.customer_phone !== undefined
              ? String(req.body.customer_phone).trim() || null
              : current.customerPhone,
          subtotal,
          discountType,
          discountValue: toInt(discountValue, 0),
          discountAmount,
          total,
          totalHpp,
          paymentMethod,
          cashReceived,
          changeAmount,
          kasbonStatus:
            nextStatus === 'KASBON'
              ? current.kasbonStatus === 'none'
                ? 'unpaid'
                : current.kasbonStatus
              : 'none',
          paidAmount: nextStatus === 'PAID' ? total : nextStatus === 'OPEN' ? 0 : current.paidAmount,
          paidAt: nextStatus === 'PAID' ? current.paidAt ?? new Date() : null,
          note: req.body?.note !== undefined ? String(req.body.note).trim() : current.note,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, id))
        .returning();

      return { updated, currentItems };
    });

    res.json({ order: mapOrderRow(result.updated, result.currentItems) });
  } catch (error) {
    if (error instanceof Error && error.message === 'EMPTY_ITEMS') {
      res.status(400).json({ error: 'Pesanan minimal harus memiliki 1 item.' });
      return;
    }
    handleDbError(res, 'PUT /api/orders/:id', error);
  }
});

app.delete('/api/orders/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params['id'];
    if (!isUuid(id)) {
      res.status(400).json({ error: 'ID order tidak valid.' });
      return;
    }
    const existing = await db
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Order tidak ditemukan.' });
      return;
    }
    if (existing[0].status !== 'OPEN') {
      res.status(403).json({
        error: 'Transaksi yang sudah tercatat bersifat permanen dan tidak dapat dihapus.',
      });
      return;
    }
    await db.delete(orders).where(eq(orders.id, id));
    res.json({ deleted: true, id });
  } catch (error) {
    handleDbError(res, 'DELETE /api/orders/:id', error);
  }
});

// --- EXPENSES / CASHBOOK ---
app.get('/api/expenses', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const shiftIdParam = req.query['shift_id'];
    const conditions = [eq(expenses.isDemo, isDemo)];
    if (typeof shiftIdParam === 'string' && isUuid(shiftIdParam)) {
      conditions.push(eq(expenses.shiftId, shiftIdParam));
    }
    const rows = await db
      .select()
      .from(expenses)
      .where(and(...conditions))
      .orderBy(desc(expenses.createdAt));
    res.json({ expenses: rows.map(mapExpenseRow) });
  } catch (error) {
    handleDbError(res, 'GET /api/expenses', error);
  }
});

app.post('/api/expenses', async (req: Request, res: Response) => {
  try {
    const idempotencyKey = String(req.body?.idempotency_key ?? '').trim();
    if (!idempotencyKey) {
      res.status(400).json({ error: 'idempotency_key wajib disertakan.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing) {
      res.status(200).json({ expense: mapExpenseRow(existing), deduplicated: true });
      return;
    }

    const amount = toInt(req.body?.amount, 0);
    if (amount <= 0) {
      res.status(400).json({ error: 'Nominal harus lebih dari 0.' });
      return;
    }
    const isDemo = parseBoolQuery(req.body?.is_demo ?? req.body?.isDemo, false);
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    let shiftId: string | null = isUuid(req.body?.shift_id) ? req.body.shift_id : null;
    if (shiftId) {
      const [found] = await db.select({ id: shifts.id }).from(shifts).where(eq(shifts.id, shiftId)).limit(1);
      if (!found) shiftId = null;
    }
    if (!shiftId) {
      const [active] = await db
        .select()
        .from(shifts)
        .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, isDemo)))
        .orderBy(desc(shifts.openedAt))
        .limit(1);
      shiftId = active?.id ?? null;
    }

    const type = req.body?.type === 'cash_in' ? 'cash_in' : 'expense';
    const category = String(req.body?.category ?? (type === 'cash_in' ? 'Tambahan Modal' : 'Lainnya')).trim();
    const description = String(req.body?.description ?? category).trim() || category;
    const paymentSource =
      req.body?.payment_source === 'transfer' || req.body?.fund_source === 'transfer'
        ? 'transfer'
        : 'tunai';
    const createdAt = req.body?.created_at ? new Date(String(req.body.created_at)) : new Date();

    const [created] = await db
      .insert(expenses)
      .values({
        ...(clientId ? { id: clientId } : {}),
        idempotencyKey,
        type,
        category,
        description,
        amount,
        paymentSource,
        shiftId,
        isDemo,
        createdAt: Number.isNaN(createdAt.getTime()) ? new Date() : createdAt,
      })
      .returning();

    res.status(201).json({ expense: mapExpenseRow(created) });
  } catch (error) {
    handleDbError(res, 'POST /api/expenses', error);
  }
});

app.delete('/api/expenses/:id', async (_req: Request, res: Response) => {
  res.status(403).json({
    error: 'Catatan pengeluaran dan kas masuk bersifat permanen (immutable ledger) dan tidak dapat dihapus.',
  });
});

// --- KASBON PAYMENTS ---
app.get('/api/kasbon-payments', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const rows = await db
      .select()
      .from(kasbonPayments)
      .where(eq(kasbonPayments.isDemo, isDemo))
      .orderBy(desc(kasbonPayments.createdAt));
    res.json({ payments: rows.map(mapKasbonPaymentRow) });
  } catch (error) {
    handleDbError(res, 'GET /api/kasbon-payments', error);
  }
});

app.post('/api/kasbon-payments', async (req: Request, res: Response) => {
  try {
    const orderId = req.body?.order_id ?? req.body?.transaction_id;
    if (!isUuid(orderId)) {
      res.status(400).json({ error: 'ID transaksi kasbon tidak valid.' });
      return;
    }
    const idempotencyKey = req.body?.idempotency_key
      ? String(req.body.idempotency_key).trim()
      : null;

    if (idempotencyKey) {
      const [existing] = await db
        .select()
        .from(kasbonPayments)
        .where(eq(kasbonPayments.idempotencyKey, idempotencyKey))
        .limit(1);
      if (existing) {
        res.status(200).json({ payment: mapKasbonPaymentRow(existing), deduplicated: true });
        return;
      }
    }

    const amountInput = toInt(req.body?.amount, 0);
    if (amountInput <= 0) {
      res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
      return;
    }

    const method = req.body?.method === 'qris' || req.body?.payment_method === 'qris' ? 'qris' : 'tunai';
    const note = String(req.body?.note ?? '').trim();
    const clientId = isUuid(req.body?.id) ? req.body.id : undefined;

    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) throw new Error('NOT_FOUND');
      const remaining = Math.max(0, order.total - order.paidAmount);
      if (remaining <= 0) throw new Error('ALREADY_PAID');

      const payVal = Math.min(remaining, amountInput);
      let shiftId: string | null = isUuid(req.body?.shift_id) ? req.body.shift_id : null;
      if (!shiftId) {
        const [active] = await tx
          .select()
          .from(shifts)
          .where(and(eq(shifts.status, 'OPEN'), eq(shifts.isDemo, order.isDemo)))
          .orderBy(desc(shifts.openedAt))
          .limit(1);
        shiftId = active?.id ?? null;
      }

      const [payment] = await tx
        .insert(kasbonPayments)
        .values({
          ...(clientId ? { id: clientId } : {}),
          idempotencyKey,
          orderId: order.id,
          invoiceNo: order.invoiceNo,
          customerName: order.customerOrTable,
          amount: payVal,
          method,
          shiftId,
          note,
          isDemo: order.isDemo,
        })
        .returning();

      const nextPaid = order.paidAmount + payVal;
      const nextStatus = nextPaid >= order.total ? 'paid' : 'partial';
      const paidAt = nextStatus === 'paid' ? new Date() : order.paidAt;

      await tx
        .update(orders)
        .set({
          paidAmount: nextPaid,
          kasbonStatus: nextStatus,
          settlementMethod: method,
          paidAt,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      return {
        payment,
        kasbonStatus: nextStatus,
        paidAmount: nextPaid,
        settlementMethod: method,
        paidAt: paidAt ? paidAt.toISOString() : null,
      };
    });

    res.status(201).json({
      payment: mapKasbonPaymentRow(result.payment),
      order_kasbon_status: result.kasbonStatus,
      order_paid_amount: result.paidAmount,
      settlement_method: result.settlementMethod,
      paid_at: result.paidAt,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Transaksi kasbon tidak ditemukan.' });
      return;
    }
    if (error instanceof Error && error.message === 'ALREADY_PAID') {
      res.status(409).json({ error: 'Kasbon ini sudah lunas.' });
      return;
    }
    handleDbError(res, 'POST /api/kasbon-payments', error);
  }
});

// --- DEMO DATA SEED & CLEANUP (STRICTLY ISOLATED is_demo = TRUE) ---
app.post('/api/demo-data/seed', async (_req: Request, res: Response) => {
  try {
    const pack = buildDemoPack(() => crypto.randomUUID());

    await db.transaction(async (tx) => {
      // Clear any previous demo data ONLY (never touches is_demo = false)
      await tx.delete(kasbonPayments).where(eq(kasbonPayments.isDemo, true));
      await tx.delete(expenses).where(eq(expenses.isDemo, true));
      await tx.delete(orders).where(eq(orders.isDemo, true));
      await tx.delete(shifts).where(eq(shifts.isDemo, true));
      await tx.delete(modifiers).where(eq(modifiers.isDemo, true));
      await tx.delete(menus).where(eq(menus.isDemo, true));

      await tx.insert(menus).values(
        pack.menus.map((m) => ({
          id: m.id,
          name: m.name,
          category: m.category,
          sortOrder: m.sortOrder ?? 0,
          sellPrice: m.sellPrice,
          hpp: m.hpp,
          modifierType: m.modifierType,
          modifierGroup: m.modifierType,
          imageKey: m.imageKey,
          isBestSeller: Boolean(m.isBestSeller),
          isAvailable: m.isAvailable,
          isQuickCheckout: Boolean(m.isQuickCheckout),
          isDemo: true,
        }))
      );

      await tx.insert(modifiers).values(
        pack.modifiers.map((mod) => ({
          id: mod.id,
          modifierType: mod.modifierType ?? 'mie_egg',
          groupName: mod.groupName ?? 'mie',
          label: mod.label,
          priceDelta: mod.priceDelta,
          hppDelta: mod.hppDelta,
          sortOrder: mod.sortOrder ?? 0,
          isAvailable: mod.isAvailable ?? true,
          isDemo: true,
        }))
      );

      await tx.insert(shifts).values({
        id: pack.shift.id,
        cashierName: pack.shift.cashierName,
        shiftType: pack.shift.shiftType ?? 'Pagi',
        status: 'OPEN',
        openingCash: pack.shift.openingCash,
        expectedClosingCash: pack.shift.openingCash,
        notes: pack.shift.notes,
        isDemo: true,
        openedAt: new Date(pack.shift.openedAt),
      });

      for (const txItem of pack.transactions) {
        const [insertedOrder] = await tx
          .insert(orders)
          .values({
            id: txItem.id,
            idempotencyKey: `demo-${txItem.id}`,
            invoiceNo: `${txItem.invoiceNo}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
            status: txItem.paymentMethod === 'kasbon' ? 'KASBON' : 'PAID',
            shiftId: pack.shift.id,
            orderType: txItem.orderType,
            customerOrTable: txItem.customerOrTable,
            subtotal: txItem.subtotal,
            discountType: txItem.discountType,
            discountValue: txItem.discountValue,
            discountAmount: txItem.discountAmount,
            total: txItem.total,
            totalHpp: txItem.totalHpp,
            paymentMethod: txItem.paymentMethod,
            cashReceived: txItem.cashReceived,
            changeAmount: txItem.changeAmount,
            kasbonStatus: txItem.kasbonStatus,
            paidAmount: txItem.paidAmount,
            note: txItem.note ?? '',
            isDemo: true,
            paidAt: txItem.paidAt ? new Date(txItem.paidAt) : null,
            createdAt: new Date(txItem.createdAt),
            updatedAt: new Date(txItem.createdAt),
          })
          .returning();

        await tx.insert(orderItems).values(
          txItem.items.map((it) => ({
            orderId: insertedOrder.id,
            menuId: it.menuId,
            name: it.name,
            category: it.category,
            qty: it.qty,
            basePrice: it.basePrice,
            baseHpp: it.baseHpp,
            modifierLabel: it.modifierLabel,
            modifierPrice: it.modifierPrice,
            modifierHpp: it.modifierHpp,
            unitPriceSnapshot: it.unitPriceSnapshot ?? it.basePrice + it.modifierPrice,
            unitHppSnapshot: it.unitHppSnapshot ?? it.baseHpp + it.modifierHpp,
            totalHppSnapshot: it.totalHppSnapshot ?? (it.baseHpp + it.modifierHpp) * it.qty,
            note: it.note,
          }))
        );
      }

      await tx.insert(expenses).values(
        pack.cashEntries.map((exp) => ({
          id: exp.id,
          idempotencyKey: `demo-exp-${exp.id}`,
          type: exp.type,
          category: exp.category,
          description: exp.description,
          amount: exp.amount,
          paymentSource: exp.paymentSource,
          shiftId: pack.shift.id,
          isDemo: true,
          createdAt: new Date(exp.createdAt),
        }))
      );
    });

    res.status(201).json({
      seeded: true,
      counts: {
        menus: pack.menus.length,
        modifiers: pack.modifiers.length,
        transactions: pack.transactions.length,
        expenses: pack.cashEntries.length,
      },
      quick_checkout_menu_ids: pack.quickCheckoutMenuIds,
    });
  } catch (error) {
    handleDbError(res, 'POST /api/demo-data/seed', error);
  }
});

app.delete('/api/demo-data', async (_req: Request, res: Response) => {
  try {
    const counts = await db.transaction(async (tx) => {
      const kp = await tx.delete(kasbonPayments).where(eq(kasbonPayments.isDemo, true)).returning({ id: kasbonPayments.id });
      const exp = await tx.delete(expenses).where(eq(expenses.isDemo, true)).returning({ id: expenses.id });
      const ord = await tx.delete(orders).where(eq(orders.isDemo, true)).returning({ id: orders.id });
      const sh = await tx.delete(shifts).where(eq(shifts.isDemo, true)).returning({ id: shifts.id });
      const mod = await tx.delete(modifiers).where(eq(modifiers.isDemo, true)).returning({ id: modifiers.id });
      const mn = await tx.delete(menus).where(eq(menus.isDemo, true)).returning({ id: menus.id });
      return {
        kasbon_payments: kp.length,
        expenses: exp.length,
        orders: ord.length,
        shifts: sh.length,
        modifiers: mod.length,
        menus: mn.length,
      };
    });

    res.json({ deleted: true, counts });
  } catch (error) {
    handleDbError(res, 'DELETE /api/demo-data', error);
  }
});

// --- REPORTS SUMMARY (WIB / Asia/Jakarta) ---
app.get('/api/reports/summary', async (req: Request, res: Response) => {
  try {
    const isDemo = parseBoolQuery(req.query['is_demo'], false);
    const startRaw = typeof req.query['start'] === 'string' ? req.query['start'] : '';
    const endRaw = typeof req.query['end'] === 'string' ? req.query['end'] : '';
    const shiftIdParam =
      typeof req.query['shift_id'] === 'string' && isUuid(req.query['shift_id'])
        ? req.query['shift_id']
        : null;

    const orderConditions = [
      eq(orders.isDemo, isDemo),
      inArray(orders.status, ['PAID', 'KASBON']),
    ];
    const expenseConditions = [
      eq(expenses.isDemo, isDemo),
      eq(expenses.type, 'expense'),
    ];

    if (shiftIdParam) {
      orderConditions.push(eq(orders.shiftId, shiftIdParam));
      expenseConditions.push(eq(expenses.shiftId, shiftIdParam));
    }
    if (startRaw) {
      const startDate = new Date(startRaw);
      if (!Number.isNaN(startDate.getTime())) {
        orderConditions.push(gte(orders.createdAt, startDate));
        expenseConditions.push(gte(expenses.createdAt, startDate));
      }
    }
    if (endRaw) {
      const endDate = new Date(endRaw);
      if (!Number.isNaN(endDate.getTime())) {
        orderConditions.push(lte(orders.createdAt, endDate));
        expenseConditions.push(lte(expenses.createdAt, endDate));
      }
    }

    const [txRows, expRows, allKasbon] = await Promise.all([
      db.select().from(orders).where(and(...orderConditions)).orderBy(desc(orders.createdAt)),
      db.select().from(expenses).where(and(...expenseConditions)).orderBy(desc(expenses.createdAt)),
      db
        .select()
        .from(orders)
        .where(and(eq(orders.isDemo, isDemo), eq(orders.status, 'KASBON'))),
    ]);

    const txIds = txRows.map((o) => o.id);
    const itemRows =
      txIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, txIds))
        : [];

    // Also include explicit SQL WIB sanity tag via Asia/Jakarta timezone aggregation
    const omzet = txRows.reduce((s, o) => s + o.total, 0);
    const totalHpp = txRows.reduce((s, o) => s + o.totalHpp, 0);
    const labaKotor = omzet - totalHpp;
    const totalExpense = expRows.reduce((s, e) => s + e.amount, 0);
    const labaBersih = labaKotor - totalExpense;
    const unpaidKasbonAll = allKasbon.reduce(
      (s, o) => s + Math.max(0, o.total - o.paidAmount),
      0
    );

    const paymentBreakdown = { tunai: 0, qris: 0, kasbon: 0 };
    const dailyMap: Record<string, { key: string; omzet: number; laba_bersih: number; biaya: number }> = {};
    const hourlyMap: Record<number, { hour: number; count: number; omzet: number }> = {};

    for (const o of txRows) {
      if (o.paymentMethod === 'tunai') paymentBreakdown.tunai += o.total;
      else if (o.paymentMethod === 'qris') paymentBreakdown.qris += o.total;
      else if (o.status === 'KASBON' || o.paymentMethod === 'kasbon') {
        paymentBreakdown.kasbon += o.total;
      }

      const wib = wibDateParts(o.createdAt);
      if (!dailyMap[wib.dateKey]) {
        dailyMap[wib.dateKey] = { key: wib.dateKey, omzet: 0, laba_bersih: 0, biaya: 0 };
      }
      dailyMap[wib.dateKey].omzet += o.total;
      dailyMap[wib.dateKey].laba_bersih += o.total - o.totalHpp;

      if (!hourlyMap[wib.hour]) {
        hourlyMap[wib.hour] = { hour: wib.hour, count: 0, omzet: 0 };
      }
      hourlyMap[wib.hour].count += 1;
      hourlyMap[wib.hour].omzet += o.total;
    }

    for (const e of expRows) {
      const wib = wibDateParts(e.createdAt);
      if (!dailyMap[wib.dateKey]) {
        dailyMap[wib.dateKey] = { key: wib.dateKey, omzet: 0, laba_bersih: 0, biaya: 0 };
      }
      dailyMap[wib.dateKey].biaya += e.amount;
      dailyMap[wib.dateKey].laba_bersih -= e.amount;
    }

    const menuMap: Record<string, { name: string; qty: number; revenue: number; profit: number }> = {};
    for (const it of itemRows) {
      if (!menuMap[it.name]) {
        menuMap[it.name] = { name: it.name, qty: 0, revenue: 0, profit: 0 };
      }
      const rev = it.unitPriceSnapshot * it.qty;
      menuMap[it.name].qty += it.qty;
      menuMap[it.name].revenue += rev;
      menuMap[it.name].profit += rev - it.totalHppSnapshot;
    }

    // Keep Drizzle sql import used cleanly for timestamp sanity
    void sql;

    res.json({
      timezone: WIB_TZ,
      is_demo: isDemo,
      omzet,
      total_hpp: totalHpp,
      laba_kotor: labaKotor,
      total_expense: totalExpense,
      laba_bersih: labaBersih,
      unpaid_kasbon: unpaidKasbonAll,
      tx_count: txRows.length,
      payment_breakdown: paymentBreakdown,
      daily_series: Object.values(dailyMap).sort((a, b) => a.key.localeCompare(b.key)),
      hourly_traffic: Object.values(hourlyMap).sort((a, b) => a.hour - b.hour),
      menu_recap: Object.values(menuMap).sort((a, b) => b.qty - a.qty),
      expenses: expRows.map(mapExpenseRow),
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    handleDbError(res, 'GET /api/reports/summary', error);
  }
});

// Mount Vite middleware in development, static dist in production
const port = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  // Run idempotent auto-migration on boot if DB credentials are configured
  if (process.env['SQL_HOST'] && process.env['SQL_DB_NAME']) {
    try {
      await autoMigrateDatabase();
    } catch (err) {
      console.error('[Boot] Auto-migration warning (server will continue):', err);
    }
  } else {
    console.warn('[Boot] SQL_HOST/SQL_DB_NAME not set; skipping auto-migration.');
  }

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`WARKOP PD 28 server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
