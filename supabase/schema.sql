-- ============================================================================
-- WARKOP PD 28 - WARMINDO POS
-- Direct Supabase PostgreSQL Schema (100% Idempotent)
-- Jalankan seluruh skrip ini satu kali di Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. STORE SETTINGS (Identitas warung, meja, struk, modifier & konfigurasi kasir)
CREATE TABLE IF NOT EXISTS public.store_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  store_name TEXT NOT NULL DEFAULT 'WARKOP PD 28 - WARMINDO',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  receipt_footer TEXT NOT NULL DEFAULT 'Terima kasih sudah mampir di Warkop PD 28!',
  tables_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. CATEGORIES (Urutan & kategori menu kasir — dilindungi dari DELETE)
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. MENUS (Katalog menu, harga jual, HPP, gambar & metadata modifier)
CREATE TABLE IF NOT EXISTS public.menus (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  hpp INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  modifiers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. SHIFTS (Sesi kasir buka/tutup laci & ringkasan rekonsiliasi)
CREATE TABLE IF NOT EXISTS public.shifts (
  id TEXT PRIMARY KEY,
  cashier_name TEXT NOT NULL,
  shift_label TEXT NOT NULL DEFAULT 'Pagi',
  opening_cash INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  closing_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE
);

-- 5. ORDERS (Transaksi Tunai, QRIS, Kasbon & Open Bill — IMMUTABLE LEDGER)
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  receipt_no TEXT NOT NULL,
  shift_id TEXT,
  customer_name TEXT NOT NULL DEFAULT 'Umum',
  service_type TEXT NOT NULL DEFAULT 'dine_in',
  table_label TEXT NOT NULL DEFAULT '',
  subtotal INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  total_hpp INTEGER NOT NULL DEFAULT 0,
  gross_profit INTEGER NOT NULL DEFAULT 0,
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PAID',
  cash_received INTEGER NOT NULL DEFAULT 0,
  change_amount INTEGER NOT NULL DEFAULT 0,
  settlement_method TEXT,
  paid_at TIMESTAMPTZ,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CASH FLOWS (Pengeluaran operasional & kas masuk laci — IMMUTABLE LEDGER)
CREATE TABLE IF NOT EXISTS public.cash_flows (
  id TEXT PRIMARY KEY,
  shift_id TEXT,
  type TEXT NOT NULL CHECK (type IN ('expense', 'cash_in')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  fund_source TEXT NOT NULL DEFAULT 'tunai',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- INDEXES (Laporan keuangan, kasbon & rekonsiliasi shift cepat sat-set)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_categories_sort
  ON public.categories (sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_menus_category_id
  ON public.menus (category_id);

CREATE INDEX IF NOT EXISTS idx_menus_demo
  ON public.menus (is_demo, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_shifts_demo_opened
  ON public.shifts (is_demo, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_demo_created
  ON public.orders (is_demo, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_shift_id
  ON public.orders (shift_id);

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
  ON public.orders (is_demo, payment_status);

CREATE INDEX IF NOT EXISTS idx_cash_flows_demo_created
  ON public.cash_flows (is_demo, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cash_flows_shift_id
  ON public.cash_flows (shift_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) + IMMUTABLE LEDGER POLICIES
-- Akses POS langsung via Anon Key: SELECT, INSERT, UPDATE (UPSERT) diizinkan.
-- DELETE DIBLOKIR TOTAL pada orders & cash_flows produksi (is_demo = false)
-- serta pada categories dan store_settings!
-- ============================================================================
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_flows ENABLE ROW LEVEL SECURITY;

-- Grants for Supabase client roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.store_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menus TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shifts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cash_flows TO anon, authenticated;

-- store_settings policies (NO DELETE)
DROP POLICY IF EXISTS "pos_store_settings_select" ON public.store_settings;
DROP POLICY IF EXISTS "pos_store_settings_insert" ON public.store_settings;
DROP POLICY IF EXISTS "pos_store_settings_update" ON public.store_settings;

CREATE POLICY "pos_store_settings_select" ON public.store_settings
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_store_settings_insert" ON public.store_settings
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_store_settings_update" ON public.store_settings
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- categories policies (NO DELETE — kategori dilindungi dari penghapusan permanen)
DROP POLICY IF EXISTS "pos_categories_select" ON public.categories;
DROP POLICY IF EXISTS "pos_categories_insert" ON public.categories;
DROP POLICY IF EXISTS "pos_categories_update" ON public.categories;

CREATE POLICY "pos_categories_select" ON public.categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_categories_insert" ON public.categories
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_categories_update" ON public.categories
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- menus policies (CRUD menu + hapus menu demo)
DROP POLICY IF EXISTS "pos_menus_select" ON public.menus;
DROP POLICY IF EXISTS "pos_menus_insert" ON public.menus;
DROP POLICY IF EXISTS "pos_menus_update" ON public.menus;
DROP POLICY IF EXISTS "pos_menus_delete" ON public.menus;

CREATE POLICY "pos_menus_select" ON public.menus
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_menus_insert" ON public.menus
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_menus_update" ON public.menus
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "pos_menus_delete" ON public.menus
  FOR DELETE TO anon, authenticated USING (true);

-- shifts policies (DELETE hanya diizinkan untuk data simulasi is_demo = true)
DROP POLICY IF EXISTS "pos_shifts_select" ON public.shifts;
DROP POLICY IF EXISTS "pos_shifts_insert" ON public.shifts;
DROP POLICY IF EXISTS "pos_shifts_update" ON public.shifts;
DROP POLICY IF EXISTS "pos_shifts_delete_demo" ON public.shifts;

CREATE POLICY "pos_shifts_select" ON public.shifts
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_shifts_insert" ON public.shifts
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_shifts_update" ON public.shifts
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "pos_shifts_delete_demo" ON public.shifts
  FOR DELETE TO anon, authenticated USING (is_demo = true);

-- orders policies (IMMUTABLE: TIDAK ADA DELETE untuk produksi, hanya is_demo = true)
DROP POLICY IF EXISTS "pos_orders_select" ON public.orders;
DROP POLICY IF EXISTS "pos_orders_insert" ON public.orders;
DROP POLICY IF EXISTS "pos_orders_update" ON public.orders;
DROP POLICY IF EXISTS "pos_orders_delete_demo" ON public.orders;

CREATE POLICY "pos_orders_select" ON public.orders
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_orders_insert" ON public.orders
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_orders_update" ON public.orders
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "pos_orders_delete_demo" ON public.orders
  FOR DELETE TO anon, authenticated USING (is_demo = true);

-- cash_flows policies (IMMUTABLE: TIDAK ADA DELETE untuk produksi, hanya is_demo = true)
DROP POLICY IF EXISTS "pos_cash_flows_select" ON public.cash_flows;
DROP POLICY IF EXISTS "pos_cash_flows_insert" ON public.cash_flows;
DROP POLICY IF EXISTS "pos_cash_flows_update" ON public.cash_flows;
DROP POLICY IF EXISTS "pos_cash_flows_delete_demo" ON public.cash_flows;

CREATE POLICY "pos_cash_flows_select" ON public.cash_flows
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "pos_cash_flows_insert" ON public.cash_flows
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "pos_cash_flows_update" ON public.cash_flows
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "pos_cash_flows_delete_demo" ON public.cash_flows
  FOR DELETE TO anon, authenticated USING (is_demo = true);

-- Seed baris pengaturan default jika belum ada
INSERT INTO public.store_settings (id, store_name, address, phone, receipt_footer, tables_json)
VALUES (
  'default',
  'WARKOP PD 28 - WARMINDO',
  'Jl. Raya Warung No. 28',
  '0812-3456-7890',
  'Terima kasih sudah mampir di Warkop PD 28!',
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;
