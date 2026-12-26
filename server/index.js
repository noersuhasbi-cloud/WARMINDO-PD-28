import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { pool, withTransaction } from './db.js';
import { autoMigrateDatabase } from './migrate.js';

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.POS_API_KEY || '';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
const toInt = (v, fb = 0) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : fb);
const parseBool = (v, fb = false) =>
  v === true || v === 'true' || v === '1' ? true : v === false || v === 'false' || v === '0' ? false : fb;

function sanitizeImageUrl(raw) {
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

function timingSafeEquals(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function wibCode(prefix) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const p = (t) => parts.find((x) => x.type === t)?.value || '00';
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${p('year')}${p('month')}${p('day')}-${rand}`;
}

const DEFAULT_SETTINGS = {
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
  menuCategories: [
    'Mie & Telur',
    'Bubur & Roti',
    'Gorengan & Camilan',
    'Kopi & Minuman Hangat',
    'Es & Minuman Dingin',
  ],
  quickCheckoutMenuIds: [],
};

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Public health check (no API key required)
app.get('/api/health', async (_req, res) => {
  const t0 = Date.now();
  try {
    const r = await pool.query('SELECT NOW() AS now, 1 AS ok');
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: r.rows[0].now,
      latency_ms: Date.now() - t0,
    });
  } catch (err) {
    console.error('[GET /api/health]', err);
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      error: 'Database Cloud SQL tidak dapat dijangkau.',
      latency_ms: Date.now() - t0,
    });
  }
});

// Protect all other /api/* routes with x-api-key
app.use('/api', (req, res, next) => {
  if (!API_KEY) {
    return res.status(500).json({ error: 'POS_API_KEY belum dikonfigurasi di server.' });
  }
  const key = req.headers['x-api-key'];
  if (typeof key !== 'string' || !timingSafeEquals(key, API_KEY)) {
    return res.status(401).json({ error: 'Akses ditolak. Header x-api-key tidak valid.' });
  }
  next();
});

// Settings
app.get('/api/settings', async (_req, res) => {
  try {
    const { rows } = await pool.query(`SELECT data, updated_at FROM app_settings WHERE id = 'default' LIMIT 1`);
    res.json({
      settings: { ...DEFAULT_SETTINGS, ...(rows[0]?.data || {}) },
      updated_at: rows[0]?.updated_at || null,
    });
  } catch (err) {
    console.error('[GET /api/settings]', err);
    res.status(500).json({ error: 'Gagal memuat pengaturan.' });
  }
});

app.put('/api/settings', async (req, res) => {
  try {
    const data = req.body?.settings || req.body || {};
    const { rows } = await pool.query(
      `INSERT INTO app_settings (id, data, updated_at) VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET data = $1::jsonb, updated_at = NOW()
       RETURNING data, updated_at`,
      [JSON.stringify({ ...DEFAULT_SETTINGS, ...data })]
    );
    res.json({ settings: rows[0].data, updated_at: rows[0].updated_at });
  } catch (err) {
    console.error('[PUT /api/settings]', err);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan.' });
  }
});

// Menus
app.get('/api/menus', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const { rows } = await pool.query(
      `SELECT id, name, category, sort_order, sell_price, hpp, image_key, image_url,
              is_available, is_favorite AS is_best_seller, is_quick_checkout,
              modifier_group, modifier_group AS modifier_type, is_demo, created_at, updated_at
       FROM menus WHERE is_demo = $1 ORDER BY sort_order ASC, category ASC, name ASC`,
      [isDemo]
    );
    res.json({ menus: rows });
  } catch (err) {
    console.error('[GET /api/menus]', err);
    res.status(500).json({ error: 'Gagal memuat daftar menu.' });
  }
});

app.post('/api/menus', async (req, res) => {
  try {
    const b = req.body || {};
    const id = isUuid(b.id) ? b.id : crypto.randomUUID();
    const hasImageUrl = 'image_url' in b || 'imageUrl' in b;
    const imageUrl = hasImageUrl ? sanitizeImageUrl(b.image_url ?? b.imageUrl) : null;
    const { rows } = await pool.query(
      `INSERT INTO menus (id, name, category, sort_order, sell_price, hpp, image_key, image_url, is_available, is_favorite, is_quick_checkout, modifier_group, is_demo, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
       ON CONFLICT (id) DO UPDATE SET
         name=EXCLUDED.name, category=EXCLUDED.category, sort_order=EXCLUDED.sort_order,
         sell_price=EXCLUDED.sell_price, hpp=EXCLUDED.hpp, image_key=EXCLUDED.image_key,
         image_url=CASE WHEN $14::boolean THEN EXCLUDED.image_url ELSE menus.image_url END,
         is_available=EXCLUDED.is_available, is_favorite=EXCLUDED.is_favorite,
         is_quick_checkout=EXCLUDED.is_quick_checkout, modifier_group=EXCLUDED.modifier_group,
         is_demo=EXCLUDED.is_demo, updated_at=NOW()
       RETURNING id, name, category, sort_order, sell_price, hpp, image_key, image_url,
                 is_available, is_favorite AS is_best_seller, is_quick_checkout,
                 modifier_group, modifier_group AS modifier_type, is_demo, created_at, updated_at`,
      [
        id,
        String(b.name || '').trim(),
        String(b.category || 'Mie & Telur').trim(),
        toInt(b.sort_order, 0),
        toInt(b.sell_price, 0),
        toInt(b.hpp, 0),
        String(b.image_key || 'mie'),
        imageUrl,
        b.is_available !== false,
        Boolean(b.is_best_seller ?? b.is_favorite),
        Boolean(b.is_quick_checkout),
        String(b.modifier_group || b.modifier_type || 'none'),
        parseBool(b.is_demo, false),
        hasImageUrl,
      ]
    );
    res.status(201).json({ menu: rows[0] });
  } catch (err) {
    console.error('[POST /api/menus]', err);
    res.status(500).json({ error: 'Gagal menyimpan menu.' });
  }
});

app.post('/api/menus/bulk-import', async (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Tidak ada baris menu valid untuk diimpor.' });
    }
    if (rawItems.length > 500) {
      return res.status(400).json({ error: 'Maksimal 500 menu per sekali impor.' });
    }
    const isDemo = parseBool(req.body?.is_demo ?? req.body?.isDemo, false);
    const duplicateMode = req.body?.duplicate_mode === 'skip' ? 'skip' : 'update';

    const result = await withTransaction(async (client) => {
      const existingRes = await client.query(
        `SELECT id, name, category FROM menus WHERE is_demo = $1`,
        [isDemo]
      );
      const existingByKey = new Map();
      for (const row of existingRes.rows) {
        const key = `${String(row.name).trim().toLowerCase()}::${String(row.category).trim().toLowerCase()}`;
        existingByKey.set(key, String(row.id));
      }

      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      const savedMenus = [];

      for (const item of rawItems) {
        const name = String(item?.name || '').trim();
        const category = String(item?.category || '').trim();
        const sellPrice = toInt(item?.sell_price ?? item?.sellPrice, 0);
        const hpp = toInt(item?.hpp, 0);
        if (!name || !category || sellPrice <= 0) {
          skipped += 1;
          continue;
        }
        const mtRaw = String(item?.modifier_group || item?.modifier_type || 'none').toLowerCase();
        const modifierGroup = ['none', 'mie', 'roti', 'minuman'].includes(mtRaw) ? mtRaw : 'none';
        const imageKey = String(item?.image_key || item?.imageKey || 'mie');
        const hasImageUrl = item && typeof item === 'object' && ('image_url' in item || 'imageUrl' in item);
        const imageUrl = hasImageUrl ? sanitizeImageUrl(item.image_url ?? item.imageUrl) : null;
        const isAvailable = item?.is_available ?? item?.isAvailable ?? true;
        const isFavorite = Boolean(item?.is_best_seller ?? item?.is_favorite ?? item?.isBestSeller);
        const isQuick = Boolean(item?.is_quick_checkout ?? item?.isQuickCheckout);
        const sortOrder = toInt(item?.sort_order ?? item?.sortOrder, 0);

        const matchKey = `${name.toLowerCase()}::${category.toLowerCase()}`;
        const existingId = existingByKey.get(matchKey);

        if (existingId) {
          if (duplicateMode === 'skip') {
            skipped += 1;
            continue;
          }
          const upd = await client.query(
            `UPDATE menus SET
               sell_price = $2,
               hpp = $3,
               image_key = $4,
               image_url = CASE WHEN $5::boolean THEN $6 ELSE image_url END,
               is_available = $7,
               is_favorite = $8,
               is_quick_checkout = $9,
               modifier_group = $10,
               updated_at = NOW()
             WHERE id = $1 AND is_demo = $11
             RETURNING id, name, category, sort_order, sell_price, hpp, image_key, image_url,
                       is_available, is_favorite AS is_best_seller, is_quick_checkout,
                       modifier_group, modifier_group AS modifier_type, is_demo, created_at, updated_at`,
            [
              existingId,
              sellPrice,
              hpp,
              imageKey,
              hasImageUrl && imageUrl !== null,
              imageUrl,
              Boolean(isAvailable),
              isFavorite,
              isQuick,
              modifierGroup,
              isDemo,
            ]
          );
          if (upd.rows[0]) {
            savedMenus.push(upd.rows[0]);
            updated += 1;
          }
        } else {
          const newId = isUuid(item?.id) ? item.id : crypto.randomUUID();
          const ins = await client.query(
            `INSERT INTO menus (
               id, name, category, sort_order, sell_price, hpp, image_key, image_url,
               is_available, is_favorite, is_quick_checkout, modifier_group, is_demo, updated_at
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name,
               category = EXCLUDED.category,
               sell_price = EXCLUDED.sell_price,
               hpp = EXCLUDED.hpp,
               image_key = EXCLUDED.image_key,
               image_url = COALESCE(EXCLUDED.image_url, menus.image_url),
               is_available = EXCLUDED.is_available,
               is_favorite = EXCLUDED.is_favorite,
               is_quick_checkout = EXCLUDED.is_quick_checkout,
               modifier_group = EXCLUDED.modifier_group,
               updated_at = NOW()
             RETURNING id, name, category, sort_order, sell_price, hpp, image_key, image_url,
                       is_available, is_favorite AS is_best_seller, is_quick_checkout,
                       modifier_group, modifier_group AS modifier_type, is_demo, created_at, updated_at`,
            [
              newId,
              name,
              category,
              sortOrder,
              sellPrice,
              hpp,
              imageKey,
              imageUrl,
              Boolean(isAvailable),
              isFavorite,
              isQuick,
              modifierGroup,
              isDemo,
            ]
          );
          if (ins.rows[0]) {
            existingByKey.set(matchKey, String(ins.rows[0].id));
            savedMenus.push(ins.rows[0]);
            inserted += 1;
          }
        }
      }

      return { inserted, updated, skipped, menus: savedMenus };
    });

    res.json(result);
  } catch (err) {
    console.error('[POST /api/menus/bulk-import]', err);
    res.status(500).json({ error: 'Gagal melakukan impor massal menu.' });
  }
});

app.put('/api/menus/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    const b = req.body || {};
    const hasImageUrl = 'image_url' in b || 'imageUrl' in b;
    const imageUrl = hasImageUrl ? sanitizeImageUrl(b.image_url ?? b.imageUrl) : null;
    const { rows } = await pool.query(
      `UPDATE menus SET
         name = COALESCE($2, name),
         category = COALESCE($3, category),
         sort_order = COALESCE($4, sort_order),
         sell_price = COALESCE($5, sell_price),
         hpp = COALESCE($6, hpp),
         is_available = COALESCE($7, is_available),
         is_favorite = COALESCE($8, is_favorite),
         is_quick_checkout = COALESCE($9, is_quick_checkout),
         modifier_group = COALESCE($10, modifier_group),
         image_url = CASE WHEN $11::boolean THEN $12 ELSE image_url END,
         updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, category, sort_order, sell_price, hpp, image_key, image_url,
                 is_available, is_favorite AS is_best_seller, is_quick_checkout,
                 modifier_group, modifier_group AS modifier_type, is_demo, created_at, updated_at`,
      [
        req.params.id,
        b.name ?? null,
        b.category ?? null,
        b.sort_order !== undefined ? toInt(b.sort_order) : null,
        b.sell_price !== undefined ? toInt(b.sell_price) : null,
        b.hpp !== undefined ? toInt(b.hpp) : null,
        b.is_available !== undefined ? Boolean(b.is_available) : null,
        b.is_best_seller !== undefined || b.is_favorite !== undefined
          ? Boolean(b.is_best_seller ?? b.is_favorite)
          : null,
        b.is_quick_checkout !== undefined ? Boolean(b.is_quick_checkout) : null,
        b.modifier_group ?? b.modifier_type ?? null,
        hasImageUrl,
        imageUrl,
      ]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Menu tidak ditemukan.' });
    res.json({ menu: rows[0] });
  } catch (err) {
    console.error('[PUT /api/menus/:id]', err);
    res.status(500).json({ error: 'Gagal memperbarui menu.' });
  }
});

app.delete('/api/menus/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    await pool.query('DELETE FROM menus WHERE id = $1', [req.params.id]);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    console.error('[DELETE /api/menus/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus menu.' });
  }
});

// Modifiers
app.get('/api/modifiers', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const { rows } = await pool.query(
      `SELECT id, group_name, modifier_type, name AS label, extra_price AS price_delta,
              extra_hpp AS hpp_delta, sort_order, is_available, is_demo
       FROM modifiers WHERE is_demo = $1 ORDER BY group_name ASC, sort_order ASC, name ASC`,
      [isDemo]
    );
    res.json({ modifiers: rows });
  } catch (err) {
    console.error('[GET /api/modifiers]', err);
    res.status(500).json({ error: 'Gagal memuat modifier.' });
  }
});

app.post('/api/modifiers', async (req, res) => {
  try {
    const b = req.body || {};
    const id = isUuid(b.id) ? b.id : crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO modifiers (id, group_name, modifier_type, name, extra_price, extra_hpp, sort_order, is_available, is_demo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         group_name=EXCLUDED.group_name, modifier_type=EXCLUDED.modifier_type, name=EXCLUDED.name,
         extra_price=EXCLUDED.extra_price, extra_hpp=EXCLUDED.extra_hpp, sort_order=EXCLUDED.sort_order,
         is_available=EXCLUDED.is_available, is_demo=EXCLUDED.is_demo
       RETURNING id, group_name, modifier_type, name AS label, extra_price AS price_delta,
                 extra_hpp AS hpp_delta, sort_order, is_available, is_demo`,
      [
        id,
        String(b.group_name || 'mie'),
        String(b.modifier_type || 'mie_egg'),
        String(b.label || b.name || '').trim(),
        toInt(b.price_delta ?? b.extra_price, 0),
        toInt(b.hpp_delta ?? b.extra_hpp, 0),
        toInt(b.sort_order, 0),
        b.is_available !== false,
        parseBool(b.is_demo, false),
      ]
    );
    res.status(201).json({ modifier: rows[0] });
  } catch (err) {
    console.error('[POST /api/modifiers]', err);
    res.status(500).json({ error: 'Gagal menyimpan modifier.' });
  }
});

app.put('/api/modifiers/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    const b = req.body || {};
    const { rows } = await pool.query(
      `UPDATE modifiers SET
         group_name = COALESCE($2, group_name),
         modifier_type = COALESCE($3, modifier_type),
         name = COALESCE($4, name),
         extra_price = COALESCE($5, extra_price),
         extra_hpp = COALESCE($6, extra_hpp),
         is_available = COALESCE($7, is_available)
       WHERE id = $1
       RETURNING id, group_name, modifier_type, name AS label, extra_price AS price_delta,
                 extra_hpp AS hpp_delta, sort_order, is_available, is_demo`,
      [
        req.params.id,
        b.group_name ?? null,
        b.modifier_type ?? null,
        b.label ?? b.name ?? null,
        b.price_delta !== undefined || b.extra_price !== undefined
          ? toInt(b.price_delta ?? b.extra_price)
          : null,
        b.hpp_delta !== undefined || b.extra_hpp !== undefined
          ? toInt(b.hpp_delta ?? b.extra_hpp)
          : null,
        b.is_available !== undefined ? Boolean(b.is_available) : null,
      ]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Modifier tidak ditemukan.' });
    res.json({ modifier: rows[0] });
  } catch (err) {
    console.error('[PUT /api/modifiers/:id]', err);
    res.status(500).json({ error: 'Gagal memperbarui modifier.' });
  }
});

app.delete('/api/modifiers/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    await pool.query('DELETE FROM modifiers WHERE id = $1', [req.params.id]);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    console.error('[DELETE /api/modifiers/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus modifier.' });
  }
});

// Shifts helper
async function getShiftSummary(client, shiftId, openingCash) {
  const [ordRes, expRes, payRes] = await Promise.all([
    client.query('SELECT status, payment_method, total_amount FROM orders WHERE shift_id = $1', [shiftId]),
    client.query('SELECT type, fund_source, amount FROM expenses WHERE shift_id = $1', [shiftId]),
    client.query('SELECT payment_method, amount FROM kasbon_payments WHERE shift_id = $1', [shiftId]),
  ]);
  const cashSales = ordRes.rows.filter((o) => o.status === 'PAID' && o.payment_method === 'tunai').reduce((s, o) => s + o.total_amount, 0);
  const qrisSales = ordRes.rows.filter((o) => o.status === 'PAID' && o.payment_method === 'qris').reduce((s, o) => s + o.total_amount, 0);
  const kasbonSales = ordRes.rows.filter((o) => o.status === 'KASBON').reduce((s, o) => s + o.total_amount, 0);
  const kasbonPaidCash = payRes.rows.filter((p) => p.payment_method === 'tunai').reduce((s, p) => s + p.amount, 0);
  const kasbonPaidQris = payRes.rows.filter((p) => p.payment_method === 'qris').reduce((s, p) => s + p.amount, 0);
  const cashIn = expRes.rows.filter((e) => e.type === 'cash_in' && e.fund_source === 'tunai').reduce((s, e) => s + e.amount, 0);
  const cashExpense = expRes.rows.filter((e) => e.type === 'expense' && e.fund_source === 'tunai').reduce((s, e) => s + e.amount, 0);
  const transferExpense = expRes.rows.filter((e) => e.type === 'expense' && e.fund_source === 'transfer').reduce((s, e) => s + e.amount, 0);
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
    expected_closing_cash: openingCash + cashSales + kasbonPaidCash + cashIn - cashExpense,
    transaction_count: ordRes.rows.filter((o) => o.status !== 'OPEN').length,
  };
}

const mapShift = (r) => ({
  id: r.id,
  cashier_name: r.cashier_name,
  shift_type: r.shift_type,
  status: r.status,
  opening_cash: r.opening_cash,
  expected_closing_cash: r.expected_cash,
  actual_closing_cash: r.actual_cash,
  difference: r.variance,
  notes: r.notes || '',
  is_demo: r.is_demo,
  opened_at: r.opened_at,
  closed_at: r.closed_at,
});

app.get('/api/shifts', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const { rows } = await pool.query(
      'SELECT * FROM shifts WHERE is_demo = $1 ORDER BY opened_at DESC LIMIT 50',
      [isDemo]
    );
    const enriched = await Promise.all(
      rows.map(async (r) => ({ ...mapShift(r), summary: await getShiftSummary(pool, r.id, r.opening_cash) }))
    );
    res.json({ shifts: enriched });
  } catch (err) {
    console.error('[GET /api/shifts]', err);
    res.status(500).json({ error: 'Gagal memuat riwayat shift.' });
  }
});

app.get('/api/shifts/active', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const { rows } = await pool.query(
      `SELECT * FROM shifts WHERE status = 'OPEN' AND is_demo = $1 ORDER BY opened_at DESC LIMIT 1`,
      [isDemo]
    );
    if (!rows[0]) return res.json({ shift: null, summary: null });
    const summary = await getShiftSummary(pool, rows[0].id, rows[0].opening_cash);
    res.json({ shift: { ...mapShift(rows[0]), expected_closing_cash: summary.expected_closing_cash }, summary });
  } catch (err) {
    console.error('[GET /api/shifts/active]', err);
    res.status(500).json({ error: 'Gagal memuat shift aktif.' });
  }
});

app.post('/api/shifts/open', async (req, res) => {
  try {
    const b = req.body || {};
    const id = isUuid(b.id) ? b.id : crypto.randomUUID();
    const isDemo = parseBool(b.is_demo, false);
    const existing = await pool.query('SELECT * FROM shifts WHERE id = $1 LIMIT 1', [id]);
    if (existing.rows[0]) {
      const summary = await getShiftSummary(pool, id, existing.rows[0].opening_cash);
      return res.status(200).json({ shift: mapShift(existing.rows[0]), summary, deduplicated: true });
    }
    const openCheck = await pool.query(`SELECT * FROM shifts WHERE status = 'OPEN' AND is_demo = $1 LIMIT 1`, [isDemo]);
    if (openCheck.rows[0]) {
      return res.status(409).json({ error: 'Masih ada shift berstatus OPEN.', shift: mapShift(openCheck.rows[0]) });
    }
    const openingCash = toInt(b.opening_cash, 0);
    const { rows } = await pool.query(
      `INSERT INTO shifts (id, cashier_name, shift_type, opening_cash, expected_cash, status, is_demo)
       VALUES ($1,$2,$3,$4,$4,'OPEN',$5) RETURNING *`,
      [id, String(b.cashier_name || 'Kasir').trim(), b.shift_type === 'Malam' ? 'Malam' : 'Pagi', openingCash, isDemo]
    );
    const summary = await getShiftSummary(pool, rows[0].id, openingCash);
    res.status(201).json({ shift: mapShift(rows[0]), summary });
  } catch (err) {
    console.error('[POST /api/shifts/open]', err);
    res.status(500).json({ error: 'Gagal membuka shift.' });
  }
});

app.post('/api/shifts/:id/close', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    const result = await withTransaction(async (client) => {
      const { rows: found } = await client.query('SELECT * FROM shifts WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!found[0]) return { notFound: true };
      const summary = await getShiftSummary(client, req.params.id, found[0].opening_cash);
      if (found[0].status === 'CLOSED') {
        return { conflict: true, shift: mapShift(found[0]), summary };
      }
      const actual = toInt(req.body?.actual_closing_cash ?? req.body?.actual_cash, 0);
      const variance = actual - summary.expected_closing_cash;
      const { rows: upd } = await client.query(
        `UPDATE shifts SET status='CLOSED', expected_cash=$2, actual_cash=$3, variance=$4, notes=$5, closed_at=NOW()
         WHERE id=$1 RETURNING *`,
        [req.params.id, summary.expected_closing_cash, actual, variance, String(req.body?.notes || '').trim()]
      );
      return { shift: mapShift(upd[0]), summary };
    });
    if (result.notFound) return res.status(404).json({ error: 'Shift tidak ditemukan.' });
    if (result.conflict) return res.status(409).json({ error: 'Shift sudah ditutup.', shift: result.shift, summary: result.summary });
    res.json(result);
  } catch (err) {
    console.error('[POST /api/shifts/:id/close]', err);
    res.status(500).json({ error: 'Gagal menutup shift.' });
  }
});

// Orders (ACID transactions + idempotency_key)
const mapOrder = (r, items) => ({
  id: r.id,
  idempotency_key: r.idempotency_key,
  invoice_no: r.order_code,
  status: r.status,
  shift_id: r.shift_id,
  order_type: r.order_type,
  customer_or_table: r.customer_label,
  customer_phone: r.customer_phone,
  subtotal: r.subtotal,
  discount_type: r.discount_type,
  discount_value: r.discount_value,
  discount_amount: r.discount,
  total: r.total_amount,
  total_hpp: r.total_hpp_snapshot,
  payment_method: r.payment_method,
  cash_received: r.cash_received,
  change_amount: r.change_amount,
  kasbon_status: r.kasbon_status,
  paid_amount: r.paid_amount,
  settlement_method: r.settlement_method || null,
  payment_status:
    r.status === 'OPEN'
      ? 'OPEN'
      : r.status === 'KASBON'
        ? r.kasbon_status === 'paid'
          ? 'PAID'
          : r.kasbon_status === 'partial'
            ? 'PARTIAL'
            : 'UNPAID'
        : 'PAID',
  note: r.note || '',
  is_demo: r.is_demo,
  paid_at: r.paid_at,
  created_at: r.created_at,
  updated_at: r.paid_at || r.created_at,
  items: items.map((it) => ({
    id: it.id,
    menu_id: it.menu_id,
    name: it.menu_name_snapshot,
    category: it.category,
    qty: it.qty,
    base_price: it.unit_price_snapshot,
    base_hpp: it.unit_hpp_snapshot,
    modifier_label: it.modifiers_json?.label || '',
    modifier_price: it.modifiers_json?.price || 0,
    modifier_hpp: it.modifiers_json?.hpp || 0,
    unit_price_snapshot: it.unit_price_snapshot,
    unit_hpp_snapshot: it.unit_hpp_snapshot,
    total_hpp_snapshot: it.total_hpp_snapshot,
    note: it.notes || '',
  })),
});

app.get('/api/orders', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const statuses = String(req.query.status || '')
      .split('|')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => ['OPEN', 'PAID', 'KASBON'].includes(s));

    const { rows: orderRows } =
      statuses.length > 0
        ? await pool.query(
            'SELECT * FROM orders WHERE is_demo = $1 AND status = ANY($2) ORDER BY created_at DESC',
            [isDemo, statuses]
          )
        : await pool.query('SELECT * FROM orders WHERE is_demo = $1 ORDER BY created_at DESC', [isDemo]);

    if (orderRows.length === 0) return res.json({ orders: [] });
    const ids = orderRows.map((o) => o.id);
    const { rows: itemRows } = await pool.query('SELECT * FROM order_items WHERE order_id = ANY($1)', [ids]);
    const map = {};
    for (const it of itemRows) {
      if (!map[it.order_id]) map[it.order_id] = [];
      map[it.order_id].push(it);
    }
    res.json({ orders: orderRows.map((o) => mapOrder(o, map[o.id] || [])) });
  } catch (err) {
    console.error('[GET /api/orders]', err);
    res.status(500).json({ error: 'Gagal memuat pesanan.' });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const b = req.body || {};
    const idempotencyKey = String(b.idempotency_key || '').trim();
    if (!idempotencyKey) return res.status(400).json({ error: 'idempotency_key wajib disertakan.' });
    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0) return res.status(400).json({ error: 'Minimal 1 item pesanan.' });

    const out = await withTransaction(async (client) => {
      const dup = await client.query('SELECT * FROM orders WHERE idempotency_key = $1 LIMIT 1', [idempotencyKey]);
      if (dup.rows[0]) {
        const itemsRes = await client.query('SELECT * FROM order_items WHERE order_id = $1', [dup.rows[0].id]);
        return { status: 200, order: mapOrder(dup.rows[0], itemsRes.rows), deduplicated: true };
      }

      const status = ['OPEN', 'PAID', 'KASBON'].includes(String(b.status || '').toUpperCase())
        ? String(b.status).toUpperCase()
        : 'OPEN';
      const isDemo = parseBool(b.is_demo, false);
      const id = isUuid(b.id) ? b.id : crypto.randomUUID();
      const normItems = rawItems.map((it) => {
        const qty = Math.max(1, toInt(it.qty, 1));
        const unitPrice = toInt(it.unit_price_snapshot, toInt(it.base_price) + toInt(it.modifier_price));
        const unitHpp = toInt(it.unit_hpp_snapshot, toInt(it.base_hpp) + toInt(it.modifier_hpp));
        const totalHpp = toInt(it.total_hpp_snapshot, unitHpp * qty);
        return { ...it, qty, unitPrice, unitHpp, totalHpp };
      });
      const subtotal = normItems.reduce((s, it) => s + it.unitPrice * it.qty, 0);
      const totalHpp = normItems.reduce((s, it) => s + it.totalHpp, 0);
      const dType = b.discount_type === 'percent' ? 'percent' : 'rp';
      const dVal = toInt(b.discount_value, 0);
      const discount = dType === 'percent' ? Math.round((subtotal * Math.min(100, dVal)) / 100) : Math.min(subtotal, dVal);
      const total = Math.max(0, subtotal - discount);
      const pm = status === 'OPEN' ? null : status === 'KASBON' ? 'kasbon' : b.payment_method === 'qris' ? 'qris' : 'tunai';
      const cashReceived = status === 'PAID' ? Math.max(total, toInt(b.cash_received, total)) : 0;
      const changeAmount = status === 'PAID' && pm === 'tunai' ? Math.max(0, cashReceived - total) : 0;

      let shiftId = isUuid(b.shift_id) ? b.shift_id : null;
      if (!shiftId && status !== 'OPEN') {
        const sRes = await client.query(`SELECT id FROM shifts WHERE status='OPEN' AND is_demo=$1 ORDER BY opened_at DESC LIMIT 1`, [isDemo]);
        shiftId = sRes.rows[0]?.id || null;
      }

      const ordRes = await client.query(
        `INSERT INTO orders (id, idempotency_key, order_code, shift_id, customer_label, customer_phone, order_type, status, payment_method, subtotal, discount, discount_type, discount_value, total_amount, total_hpp_snapshot, cash_received, change_amount, kasbon_status, paid_amount, note, paid_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         ON CONFLICT (idempotency_key) DO UPDATE SET customer_label = orders.customer_label
         RETURNING *`,
        [
          id,
          idempotencyKey,
          b.invoice_no || wibCode(status === 'OPEN' ? 'BL' : 'PD28'),
          shiftId,
          String(b.customer_or_table || 'Umum').trim(),
          b.customer_phone || null,
          b.order_type === 'takeaway' ? 'takeaway' : 'dine_in',
          status,
          pm,
          subtotal,
          discount,
          dType,
          dVal,
          total,
          totalHpp,
          cashReceived,
          changeAmount,
          status === 'KASBON' ? 'unpaid' : 'none',
          status === 'PAID' ? total : 0,
          String(b.note || '').trim(),
          status === 'PAID' ? new Date() : null,
          isDemo,
        ]
      );

      const insertedItems = [];
      for (const it of normItems) {
        const ir = await client.query(
          `INSERT INTO order_items (order_id, menu_id, menu_name_snapshot, category, qty, unit_price_snapshot, unit_hpp_snapshot, total_hpp_snapshot, modifiers_json, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`,
          [
            ordRes.rows[0].id,
            isUuid(it.menu_id) ? it.menu_id : null,
            String(it.name || 'Menu'),
            String(it.category || ''),
            it.qty,
            it.unitPrice,
            it.unitHpp,
            it.totalHpp,
            JSON.stringify({ label: it.modifier_label || '', price: toInt(it.modifier_price), hpp: toInt(it.modifier_hpp) }),
            String(it.note || ''),
          ]
        );
        insertedItems.push(ir.rows[0]);
      }

      return { status: 201, order: mapOrder(ordRes.rows[0], insertedItems) };
    });

    res.status(out.status).json({ order: out.order, deduplicated: out.deduplicated || false });
  } catch (err) {
    console.error('[POST /api/orders]', err);
    res.status(500).json({ error: 'Gagal menyimpan pesanan.' });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    const b = req.body || {};
    const out = await withTransaction(async (client) => {
      const curRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!curRes.rows[0]) return { notFound: true };
      const cur = curRes.rows[0];
      const nextStatus = ['OPEN', 'PAID', 'KASBON'].includes(String(b.status || cur.status).toUpperCase())
        ? String(b.status || cur.status).toUpperCase()
        : cur.status;
      let itemsRes = await client.query('SELECT * FROM order_items WHERE order_id = $1', [req.params.id]);
      let subtotal = cur.subtotal;
      let totalHpp = cur.total_hpp_snapshot;
      let discountType = b.discount_type || cur.discount_type;
      let discountValue = b.discount_value !== undefined ? toInt(b.discount_value) : cur.discount_value;
      let discount = cur.discount;
      let total = cur.total_amount;

      if (Array.isArray(b.items) && b.items.length > 0) {
        await client.query('DELETE FROM order_items WHERE order_id = $1', [req.params.id]);
        const inserted = [];
        subtotal = 0;
        totalHpp = 0;
        for (const it of b.items) {
          const qty = Math.max(1, toInt(it.qty, 1));
          const unitPrice = toInt(it.unit_price_snapshot, toInt(it.base_price) + toInt(it.modifier_price));
          const unitHpp = toInt(it.unit_hpp_snapshot, toInt(it.base_hpp) + toInt(it.modifier_hpp));
          const lineHpp = toInt(it.total_hpp_snapshot, unitHpp * qty);
          subtotal += unitPrice * qty;
          totalHpp += lineHpp;
          const ir = await client.query(
            `INSERT INTO order_items (order_id, menu_id, menu_name_snapshot, category, qty, unit_price_snapshot, unit_hpp_snapshot, total_hpp_snapshot, modifiers_json, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`,
            [
              req.params.id,
              isUuid(it.menu_id) ? it.menu_id : null,
              String(it.name || 'Menu'),
              String(it.category || ''),
              qty,
              unitPrice,
              unitHpp,
              lineHpp,
              JSON.stringify({ label: it.modifier_label || '', price: toInt(it.modifier_price), hpp: toInt(it.modifier_hpp) }),
              String(it.note || ''),
            ]
          );
          inserted.push(ir.rows[0]);
        }
        itemsRes = { rows: inserted };
        discount =
          discountType === 'percent'
            ? Math.round((subtotal * Math.min(100, discountValue)) / 100)
            : Math.min(subtotal, discountValue);
        total = Math.max(0, subtotal - discount);
      }

      const pm =
        nextStatus === 'OPEN'
          ? null
          : nextStatus === 'KASBON'
            ? 'kasbon'
            : (b.payment_method || cur.payment_method) === 'qris'
              ? 'qris'
              : 'tunai';
      const cashReceived = nextStatus === 'PAID' ? Math.max(total, toInt(b.cash_received, total)) : 0;
      const changeAmount = nextStatus === 'PAID' && pm === 'tunai' ? Math.max(0, cashReceived - total) : 0;
      const orderCode =
        cur.status === 'OPEN' && nextStatus !== 'OPEN' && cur.order_code.startsWith('BL-')
          ? wibCode('PD28')
          : cur.order_code;

      const updRes = await client.query(
        `UPDATE orders SET order_code=$2, status=$3, payment_method=$4, subtotal=$5, discount=$6,
         discount_type=$7, discount_value=$8, total_amount=$9, total_hpp_snapshot=$10,
         cash_received=$11, change_amount=$12, kasbon_status=$13, paid_amount=$14,
         customer_label=$15, customer_phone=$16, note=$17, paid_at=$18
         WHERE id=$1 RETURNING *`,
        [
          req.params.id,
          orderCode,
          nextStatus,
          pm,
          subtotal,
          discount,
          discountType,
          discountValue,
          total,
          totalHpp,
          cashReceived,
          changeAmount,
          nextStatus === 'KASBON' ? (cur.kasbon_status === 'none' ? 'unpaid' : cur.kasbon_status) : 'none',
          nextStatus === 'PAID' ? total : nextStatus === 'OPEN' ? 0 : cur.paid_amount,
          String(b.customer_or_table || cur.customer_label),
          b.customer_phone ?? cur.customer_phone,
          String(b.note ?? cur.note ?? ''),
          nextStatus === 'PAID' ? cur.paid_at || new Date() : null,
        ]
      );
      return { order: mapOrder(updRes.rows[0], itemsRes.rows) };
    });
    if (out.notFound) return res.status(404).json({ error: 'Order tidak ditemukan.' });
    res.json(out);
  } catch (err) {
    console.error('[PUT /api/orders/:id]', err);
    res.status(500).json({ error: 'Gagal memperbarui pesanan.' });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID tidak valid.' });
    const existing = await pool.query('SELECT id, status FROM orders WHERE id = $1 LIMIT 1', [
      req.params.id,
    ]);
    if (existing.rowCount === 0) {
      return res.status(404).json({ error: 'Order tidak ditemukan.' });
    }
    if (existing.rows[0].status !== 'OPEN') {
      return res.status(403).json({
        error: 'Transaksi yang sudah tercatat bersifat permanen dan tidak dapat dihapus.',
      });
    }
    await pool.query('DELETE FROM orders WHERE id = $1', [req.params.id]);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    console.error('[DELETE /api/orders/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus pesanan.' });
  }
});

// Expenses
app.get('/api/expenses', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const shiftId = isUuid(req.query.shift_id) ? req.query.shift_id : null;
    const { rows } = shiftId
      ? await pool.query(
          `SELECT id, idempotency_key, type, category, description, amount, fund_source AS payment_source, shift_id, is_demo, created_at
           FROM expenses WHERE is_demo = $1 AND shift_id = $2 ORDER BY created_at DESC`,
          [isDemo, shiftId]
        )
      : await pool.query(
          `SELECT id, idempotency_key, type, category, description, amount, fund_source AS payment_source, shift_id, is_demo, created_at
           FROM expenses WHERE is_demo = $1 ORDER BY created_at DESC`,
          [isDemo]
        );
    res.json({ expenses: rows });
  } catch (err) {
    console.error('[GET /api/expenses]', err);
    res.status(500).json({ error: 'Gagal memuat pengeluaran.' });
  }
});

app.post('/api/expenses', async (req, res) => {
  try {
    const b = req.body || {};
    const idem = String(b.idempotency_key || '').trim();
    if (!idem) return res.status(400).json({ error: 'idempotency_key wajib disertakan.' });
    const id = isUuid(b.id) ? b.id : crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO expenses (id, idempotency_key, shift_id, type, description, category, amount, fund_source, is_demo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (idempotency_key) DO UPDATE SET description = expenses.description
       RETURNING id, idempotency_key, type, category, description, amount, fund_source AS payment_source, shift_id, is_demo, created_at`,
      [
        id,
        idem,
        isUuid(b.shift_id) ? b.shift_id : null,
        b.type === 'cash_in' ? 'cash_in' : 'expense',
        String(b.description || b.category || 'Pengeluaran').trim(),
        String(b.category || 'Lainnya').trim(),
        toInt(b.amount, 0),
        b.payment_source === 'transfer' || b.fund_source === 'transfer' ? 'transfer' : 'tunai',
        parseBool(b.is_demo, false),
      ]
    );
    res.status(201).json({ expense: rows[0] });
  } catch (err) {
    console.error('[POST /api/expenses]', err);
    res.status(500).json({ error: 'Gagal menyimpan pengeluaran.' });
  }
});

app.delete('/api/expenses/:id', async (_req, res) => {
  res.status(403).json({
    error: 'Catatan pengeluaran dan kas masuk bersifat permanen (immutable ledger) dan tidak dapat dihapus.',
  });
});

// Kasbon payments
app.get('/api/kasbon-payments', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const { rows } = await pool.query(
      `SELECT kp.id, kp.idempotency_key, kp.order_id, o.order_code AS invoice_no, o.customer_label AS customer_name,
              kp.amount, kp.payment_method AS method, kp.shift_id, kp.note, kp.is_demo, kp.paid_at AS created_at
       FROM kasbon_payments kp LEFT JOIN orders o ON o.id = kp.order_id
       WHERE kp.is_demo = $1 ORDER BY kp.paid_at DESC`,
      [isDemo]
    );
    res.json({ payments: rows });
  } catch (err) {
    console.error('[GET /api/kasbon-payments]', err);
    res.status(500).json({ error: 'Gagal memuat pelunasan kasbon.' });
  }
});

app.post('/api/kasbon-payments', async (req, res) => {
  try {
    const b = req.body || {};
    const orderId = b.order_id || b.transaction_id;
    const idem = String(b.idempotency_key || crypto.randomUUID());
    if (!isUuid(orderId)) return res.status(400).json({ error: 'ID order tidak valid.' });

    const out = await withTransaction(async (client) => {
      const dup = await client.query('SELECT * FROM kasbon_payments WHERE idempotency_key = $1 LIMIT 1', [idem]);
      if (dup.rows[0]) return { status: 200, payment: dup.rows[0], deduplicated: true };

      const ordRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!ordRes.rows[0]) return { notFound: true };
      const ord = ordRes.rows[0];
      const rem = Math.max(0, ord.total_amount - ord.paid_amount);
      if (rem <= 0) return { alreadyPaid: true };
      const payVal = Math.min(rem, toInt(b.amount, 0));
      const pRes = await client.query(
        `INSERT INTO kasbon_payments (id, idempotency_key, order_id, shift_id, amount, payment_method, note, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          isUuid(b.id) ? b.id : crypto.randomUUID(),
          idem,
          orderId,
          isUuid(b.shift_id) ? b.shift_id : null,
          payVal,
          b.method === 'qris' || b.payment_method === 'qris' ? 'qris' : 'tunai',
          String(b.note || ''),
          ord.is_demo,
        ]
      );
      const settlementMethod =
        b.method === 'qris' || b.payment_method === 'qris' ? 'qris' : 'tunai';
      const nextPaid = ord.paid_amount + payVal;
      const nextStatus = nextPaid >= ord.total_amount ? 'paid' : 'partial';
      const updOrd = await client.query(
        `UPDATE orders SET paid_amount=$2, kasbon_status=$3, settlement_method=$4,
         paid_at=CASE WHEN $3='paid' THEN NOW() ELSE paid_at END
         WHERE id=$1 RETURNING paid_at`,
        [orderId, nextPaid, nextStatus, settlementMethod]
      );
      return {
        status: 201,
        payment: pRes.rows[0],
        order_kasbon_status: nextStatus,
        order_paid_amount: nextPaid,
        settlement_method: settlementMethod,
        paid_at: updOrd.rows[0]?.paid_at || null,
      };
    });

    if (out.notFound) return res.status(404).json({ error: 'Kasbon tidak ditemukan.' });
    if (out.alreadyPaid) return res.status(409).json({ error: 'Kasbon sudah lunas.' });
    res.status(out.status).json(out);
  } catch (err) {
    console.error('[POST /api/kasbon-payments]', err);
    res.status(500).json({ error: 'Gagal menyimpan pelunasan kasbon.' });
  }
});

// Demo Seed & Cleanup (Strictly isolated is_demo = TRUE)
app.post('/api/demo-data/seed', async (_req, res) => {
  try {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM kasbon_payments WHERE is_demo = TRUE');
      await client.query('DELETE FROM expenses WHERE is_demo = TRUE');
      await client.query('DELETE FROM orders WHERE is_demo = TRUE');
      await client.query('DELETE FROM shifts WHERE is_demo = TRUE');
      await client.query('DELETE FROM modifiers WHERE is_demo = TRUE');
      await client.query('DELETE FROM menus WHERE is_demo = TRUE');

      const menuDefs = [
        ['Indomie Goreng', 'Mie & Telur', 10000, 4200, 'mie', 'mie', true, false],
        ['Indomie Rebus', 'Mie & Telur', 10000, 4200, 'mie', 'mie', true, false],
        ['Indomie Double', 'Mie & Telur', 16000, 7800, 'mie', 'mie', true, false],
        ['Telur 1/2 Matang', 'Mie & Telur', 10000, 4800, 'none', 'mie', false, false],
        ['Nasi Putih', 'Mie & Telur', 5000, 2000, 'none', 'mie', false, false],
        ['Bubur Kacang Hijau', 'Bubur & Roti', 10000, 4000, 'none', 'bubur', true, false],
        ['Ketan Hitam', 'Bubur & Roti', 10000, 4200, 'none', 'bubur', false, false],
        ['Roti Bakar', 'Bubur & Roti', 12000, 4500, 'roti', 'roti', true, false],
        ['Gorengan', 'Gorengan & Camilan', 2000, 900, 'none', 'gorengan', false, true],
        ['Kerupuk', 'Gorengan & Camilan', 2000, 800, 'none', 'gorengan', false, true],
        ['Kopi', 'Kopi & Minuman Hangat', 6000, 2000, 'minuman', 'kopi', true, false],
        ['Es Teh Manis', 'Es & Minuman Dingin', 5000, 1200, 'minuman', 'kopi', true, false],
        ['Es Jeruk', 'Es & Minuman Dingin', 7000, 2500, 'minuman', 'kopi', false, false],
        ['Es Soda Susu', 'Es & Minuman Dingin', 12000, 5500, 'minuman', 'kopi', false, false],
        ['Es Temu Lawak', 'Es & Minuman Dingin', 8000, 3200, 'minuman', 'kopi', false, false],
      ];

      const menuMap = {};
      for (let i = 0; i < menuDefs.length; i++) {
        const [name, category, price, hpp, modGroup, img, fav, quick] = menuDefs[i];
        const r = await client.query(
          `INSERT INTO menus (name, category, sort_order, sell_price, hpp, modifier_group, image_key, is_favorite, is_quick_checkout, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE) RETURNING id, name, category, sell_price, hpp`,
          [name, category, i + 1, price, hpp, modGroup, img, fav, quick]
        );
        menuMap[name] = r.rows[0];
      }

      const modDefs = [
        ['mie', 'mie_spice', 'Pedas Sedang', 0, 300],
        ['mie', 'mie_spice', 'Pedas Mampus', 1000, 600],
        ['mie', 'mie_egg', 'Telur Ceplok', 4000, 2200],
        ['mie', 'mie_egg', 'Telur Orak-Arik', 4000, 2200],
        ['roti', 'roti_flavor', 'Cokelat Keju', 2000, 1000],
        ['roti', 'roti_flavor', 'Susu Keju', 2000, 900],
        ['minuman', 'minuman', 'Gelas Jumbo', 3000, 1000],
      ];
      for (let i = 0; i < modDefs.length; i++) {
        const [g, t, label, ep, eh] = modDefs[i];
        await client.query(
          `INSERT INTO modifiers (group_name, modifier_type, name, extra_price, extra_hpp, sort_order, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,TRUE)`,
          [g, t, label, ep, eh, i + 1]
        );
      }

      const shiftRes = await client.query(
        `INSERT INTO shifts (cashier_name, shift_type, opening_cash, expected_cash, status, notes, is_demo)
         VALUES ('Demo Kasir (Shift Pagi)', 'Pagi', 200000, 200000, 'OPEN', 'Data simulasi demo', TRUE) RETURNING id`
      );
      const shiftId = shiftRes.rows[0].id;

      const sampleOrders = [
        ['Meja 2', 'PAID', 'tunai', [['Indomie Goreng', 2], ['Es Teh Manis', 2]]],
        ['Meja 5', 'PAID', 'qris', [['Indomie Double', 1], ['Es Soda Susu', 1], ['Gorengan', 4]]],
        ['Luar 1', 'PAID', 'tunai', [['Bubur Kacang Hijau', 2], ['Kopi', 2], ['Kerupuk', 3]]],
        ['Mas Budi (Demo)', 'KASBON', 'kasbon', [['Roti Bakar', 1], ['Es Jeruk', 1]]],
        ['Meja 1', 'PAID', 'qris', [['Ketan Hitam', 1], ['Telur 1/2 Matang', 1], ['Es Temu Lawak', 1]]],
      ];

      for (const [label, status, pm, lines] of sampleOrders) {
        let subtotal = 0;
        let totalHpp = 0;
        for (const [name, qty] of lines) {
          subtotal += menuMap[name].sell_price * qty;
          totalHpp += menuMap[name].hpp * qty;
        }
        const oRes = await client.query(
          `INSERT INTO orders (idempotency_key, order_code, shift_id, customer_label, order_type, status, payment_method, subtotal, total_amount, total_hpp_snapshot, cash_received, kasbon_status, paid_amount, paid_at, is_demo)
           VALUES ($1,$2,$3,$4,'dine_in',$5,$6,$7,$7,$8,$9,$10,$11,$12,TRUE) RETURNING id`,
          [
            `demo-${crypto.randomUUID()}`,
            wibCode('DEMO'),
            shiftId,
            label,
            status,
            pm,
            subtotal,
            totalHpp,
            status === 'PAID' ? subtotal : 0,
            status === 'KASBON' ? 'unpaid' : 'none',
            status === 'PAID' ? subtotal : 0,
            status === 'PAID' ? new Date() : null,
          ]
        );
        for (const [name, qty] of lines) {
          const m = menuMap[name];
          await client.query(
            `INSERT INTO order_items (order_id, menu_id, menu_name_snapshot, category, qty, unit_price_snapshot, unit_hpp_snapshot, total_hpp_snapshot)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [oRes.rows[0].id, m.id, m.name, m.category, qty, m.sell_price, m.hpp, m.hpp * qty]
          );
        }
      }

      await client.query(
        `INSERT INTO expenses (idempotency_key, shift_id, type, description, category, amount, fund_source, is_demo)
         VALUES ($1,$3,'expense','Isi ulang gas LPG 3kg (Demo)','Gas, Listrik & Air',22000,'tunai',TRUE),
                ($2,$3,'expense','Beli es batu & galon air (Demo)','Bahan Baku',15000,'tunai',TRUE)`,
        [`demo-exp-${crypto.randomUUID()}`, `demo-exp-${crypto.randomUUID()}`, shiftId]
      );
    });
    res.status(201).json({ seeded: true });
  } catch (err) {
    console.error('[POST /api/demo-data/seed]', err);
    res.status(500).json({ error: 'Gagal memuat data demo.' });
  }
});

app.delete('/api/demo-data', async (_req, res) => {
  try {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM kasbon_payments WHERE is_demo = TRUE');
      await client.query('DELETE FROM expenses WHERE is_demo = TRUE');
      await client.query('DELETE FROM orders WHERE is_demo = TRUE');
      await client.query('DELETE FROM shifts WHERE is_demo = TRUE');
      await client.query('DELETE FROM modifiers WHERE is_demo = TRUE');
      await client.query('DELETE FROM menus WHERE is_demo = TRUE');
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('[DELETE /api/demo-data]', err);
    res.status(500).json({ error: 'Gagal menghapus data demo.' });
  }
});

// Reports Summary strictly aggregated in Asia/Jakarta (WIB)
app.get('/api/reports/summary', async (req, res) => {
  try {
    const isDemo = parseBool(req.query.is_demo, false);
    const params = [isDemo];
    let ordWhere = `is_demo = $1 AND status IN ('PAID', 'KASBON')`;
    let expWhere = `is_demo = $1 AND type = 'expense'`;

    if (isUuid(req.query.shift_id)) {
      params.push(req.query.shift_id);
      ordWhere += ` AND shift_id = $${params.length}`;
      expWhere += ` AND shift_id = $${params.length}`;
    }
    if (req.query.start && !Number.isNaN(Date.parse(String(req.query.start)))) {
      params.push(new Date(String(req.query.start)).toISOString());
      ordWhere += ` AND created_at >= $${params.length}`;
      expWhere += ` AND created_at >= $${params.length}`;
    }
    if (req.query.end && !Number.isNaN(Date.parse(String(req.query.end)))) {
      params.push(new Date(String(req.query.end)).toISOString());
      ordWhere += ` AND created_at <= $${params.length}`;
      expWhere += ` AND created_at <= $${params.length}`;
    }

    const [ordTotals, dailyRes, hourlyRes, menuRes, expRes, kasbonRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS tx_count,
                COALESCE(SUM(total_amount),0)::int AS omzet,
                COALESCE(SUM(total_hpp_snapshot),0)::int AS total_hpp,
                COALESCE(SUM(CASE WHEN payment_method='tunai' THEN total_amount ELSE 0 END),0)::int AS tunai,
                COALESCE(SUM(CASE WHEN payment_method='qris' THEN total_amount ELSE 0 END),0)::int AS qris,
                COALESCE(SUM(CASE WHEN status='KASBON' OR payment_method='kasbon' THEN total_amount ELSE 0 END),0)::int AS kasbon
         FROM orders WHERE ${ordWhere}`,
        params
      ),
      pool.query(
        `SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS key,
                COALESCE(SUM(total_amount),0)::int AS omzet,
                COALESCE(SUM(total_amount - total_hpp_snapshot),0)::int AS laba_kotor
         FROM orders WHERE ${ordWhere} GROUP BY 1 ORDER BY 1 ASC`,
        params
      ),
      pool.query(
        `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Jakarta')::int AS hour,
                COUNT(*)::int AS count,
                COALESCE(SUM(total_amount),0)::int AS omzet
         FROM orders WHERE ${ordWhere} GROUP BY 1 ORDER BY 1 ASC`,
        params
      ),
      pool.query(
        `SELECT oi.menu_name_snapshot AS name,
                COALESCE(SUM(oi.qty),0)::int AS qty,
                COALESCE(SUM(oi.unit_price_snapshot * oi.qty),0)::int AS revenue,
                COALESCE(SUM((oi.unit_price_snapshot * oi.qty) - oi.total_hpp_snapshot),0)::int AS profit
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE ${ordWhere.replace(/\b(is_demo|status|shift_id|created_at)\b/g, 'o.$1')}
         GROUP BY 1 ORDER BY qty DESC`,
        params
      ),
      pool.query(
        `SELECT id, idempotency_key, type, category, description, amount, fund_source AS payment_source, shift_id, created_at
         FROM expenses WHERE ${expWhere} ORDER BY created_at DESC`,
        params
      ),
      pool.query(
        `SELECT COALESCE(SUM(GREATEST(0, total_amount - paid_amount)),0)::int AS unpaid
         FROM orders WHERE is_demo = $1 AND status = 'KASBON'`,
        [isDemo]
      ),
    ]);

    const t = ordTotals.rows[0];
    const totalExpense = expRes.rows.reduce((s, e) => s + e.amount, 0);
    const dailyMap = {};
    for (const d of dailyRes.rows) {
      dailyMap[d.key] = { key: d.key, omzet: d.omzet, laba_bersih: d.laba_kotor, biaya: 0 };
    }
    for (const e of expRes.rows) {
      const k = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(e.created_at));
      if (!dailyMap[k]) dailyMap[k] = { key: k, omzet: 0, laba_bersih: 0, biaya: 0 };
      dailyMap[k].biaya += e.amount;
      dailyMap[k].laba_bersih -= e.amount;
    }

    res.json({
      timezone: 'Asia/Jakarta',
      is_demo: isDemo,
      omzet: t.omzet,
      total_hpp: t.total_hpp,
      laba_kotor: t.omzet - t.total_hpp,
      total_expense: totalExpense,
      laba_bersih: t.omzet - t.total_hpp - totalExpense,
      unpaid_kasbon: kasbonRes.rows[0].unpaid,
      tx_count: t.tx_count,
      payment_breakdown: { tunai: t.tunai, qris: t.qris, kasbon: t.kasbon },
      daily_series: Object.values(dailyMap).sort((a, b) => a.key.localeCompare(b.key)),
      hourly_traffic: hourlyRes.rows,
      menu_recap: menuRes.rows,
      expenses: expRes.rows,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[GET /api/reports/summary]', err);
    res.status(500).json({ error: 'Gagal menyusun laporan keuangan.' });
  }
});

async function boot() {
  await autoMigrateDatabase();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Warkop PD 28 Backend] Running on port ${PORT}`);
  });
}

boot().catch((err) => {
  console.error('[Boot Failed]', err);
  process.exit(1);
});
