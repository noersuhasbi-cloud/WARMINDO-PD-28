import { Pool } from 'pg';
import { createPool } from './index.ts';

/**
 * Non-destructive, idempotent auto-migration executed on server boot.
 * Uses SQL_ADMIN_USER/SQL_ADMIN_PASSWORD if provided; otherwise falls back to
 * the runtime pool and skips gracefully when the DB user lacks DDL privileges.
 */
export async function autoMigrateDatabase(): Promise<void> {
  const hasAdminCreds = Boolean(
    process.env['SQL_ADMIN_USER'] && process.env['SQL_ADMIN_PASSWORD']
  );
  const ownedPool = hasAdminCreds
    ? new Pool({
        host: process.env['SQL_HOST'],
        user: process.env['SQL_ADMIN_USER'],
        password: process.env['SQL_ADMIN_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: 2,
        connectionTimeoutMillis: 15000,
      })
    : null;
  const pool = ownedPool ?? createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // PostgreSQL 13+ includes gen_random_uuid() natively without pgcrypto.
    // Use a savepoint so missing CREATE EXTENSION privilege never aborts migration.
    await client.query('SAVEPOINT sp_uuid_check');
    try {
      await client.query('SELECT gen_random_uuid();');
      await client.query('RELEASE SAVEPOINT sp_uuid_check');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_uuid_check');
      try {
        await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
        await client.query('RELEASE SAVEPOINT sp_uuid_check');
      } catch (extErr) {
        await client.query('ROLLBACK TO SAVEPOINT sp_uuid_check');
        await client.query('RELEASE SAVEPOINT sp_uuid_check');
        console.warn('[AutoMigrate] Skipping pgcrypto extension (permission or unavailable):', extErr instanceof Error ? extErr.message : extErr);
      }
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        uid TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        id TEXT PRIMARY KEY DEFAULT 'default',
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS menus (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        sell_price INTEGER NOT NULL DEFAULT 0,
        hpp INTEGER NOT NULL DEFAULT 0,
        modifier_type TEXT NOT NULL DEFAULT 'none',
        modifier_group TEXT NOT NULL DEFAULT 'none',
        image_key TEXT NOT NULL DEFAULT 'mie',
        image_url TEXT,
        is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
        is_available BOOLEAN NOT NULL DEFAULT TRUE,
        is_quick_checkout BOOLEAN NOT NULL DEFAULT FALSE,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS modifiers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        modifier_type TEXT NOT NULL,
        group_name TEXT NOT NULL DEFAULT 'mie',
        label TEXT NOT NULL,
        price_delta INTEGER NOT NULL DEFAULT 0,
        hpp_delta INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_available BOOLEAN NOT NULL DEFAULT TRUE,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS shifts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cashier_name TEXT NOT NULL,
        shift_type TEXT NOT NULL DEFAULT 'Pagi',
        status TEXT NOT NULL DEFAULT 'OPEN',
        opening_cash INTEGER NOT NULL DEFAULT 0,
        expected_closing_cash INTEGER NOT NULL DEFAULT 0,
        actual_closing_cash INTEGER,
        difference INTEGER,
        notes TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        closed_at TIMESTAMPTZ
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT NOT NULL UNIQUE,
        invoice_no TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'OPEN',
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        order_type TEXT NOT NULL DEFAULT 'dine_in',
        customer_or_table TEXT NOT NULL DEFAULT 'Umum',
        customer_phone TEXT,
        subtotal INTEGER NOT NULL DEFAULT 0,
        discount_type TEXT NOT NULL DEFAULT 'rp',
        discount_value INTEGER NOT NULL DEFAULT 0,
        discount_amount INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL DEFAULT 0,
        total_hpp INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT,
        cash_received INTEGER NOT NULL DEFAULT 0,
        change_amount INTEGER NOT NULL DEFAULT 0,
        kasbon_status TEXT NOT NULL DEFAULT 'none',
        paid_amount INTEGER NOT NULL DEFAULT 0,
        settlement_method TEXT,
        note TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        menu_id UUID REFERENCES menus(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        qty INTEGER NOT NULL DEFAULT 1,
        base_price INTEGER NOT NULL DEFAULT 0,
        base_hpp INTEGER NOT NULL DEFAULT 0,
        modifier_label TEXT NOT NULL DEFAULT '',
        modifier_price INTEGER NOT NULL DEFAULT 0,
        modifier_hpp INTEGER NOT NULL DEFAULT 0,
        modifiers_json JSONB DEFAULT '{}'::jsonb,
        unit_price_snapshot INTEGER NOT NULL DEFAULT 0,
        unit_hpp_snapshot INTEGER NOT NULL DEFAULT 0,
        total_hpp_snapshot INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT ''
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL DEFAULT 'expense',
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 0,
        payment_source TEXT NOT NULL DEFAULT 'tunai',
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS kasbon_payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT UNIQUE,
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        invoice_no TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 0,
        method TEXT NOT NULL DEFAULT 'tunai',
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        note TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // Ensure new columns exist on pre-existing tables without dropping data
    const alterStatements = [
      `ALTER TABLE menus ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE menus ADD COLUMN IF NOT EXISTS modifier_group TEXT NOT NULL DEFAULT 'none';`,
      `ALTER TABLE menus ADD COLUMN IF NOT EXISTS is_quick_checkout BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE menus ADD COLUMN IF NOT EXISTS image_url TEXT;`,
      `ALTER TABLE menus ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE modifiers ADD COLUMN IF NOT EXISTS group_name TEXT NOT NULL DEFAULT 'mie';`,
      `ALTER TABLE modifiers ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE shifts ADD COLUMN IF NOT EXISTS shift_type TEXT NOT NULL DEFAULT 'Pagi';`,
      `ALTER TABLE shifts ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS settlement_method TEXT;`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS modifiers_json JSONB DEFAULT '{}'::jsonb;`,
      `ALTER TABLE expenses ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
      `ALTER TABLE kasbon_payments ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;`,
    ];
    for (const sql of alterStatements) {
      await client.query(sql);
    }

    // Backfill group_name from modifier_type for any existing rows
    await client.query(`
      UPDATE modifiers
      SET group_name = CASE
        WHEN modifier_type LIKE 'roti%' THEN 'roti'
        WHEN modifier_type LIKE 'minuman%' THEN 'minuman'
        ELSE 'mie'
      END
      WHERE group_name IS NULL OR group_name = '';
    `);

    // Create helpful indexes idempotently
    const indexStatements = [
      `CREATE INDEX IF NOT EXISTS idx_menus_is_demo_category ON menus (is_demo, category);`,
      `CREATE INDEX IF NOT EXISTS idx_modifiers_is_demo_group ON modifiers (is_demo, group_name);`,
      `CREATE INDEX IF NOT EXISTS idx_shifts_is_demo_status ON shifts (is_demo, status);`,
      `CREATE INDEX IF NOT EXISTS idx_orders_is_demo_status_created ON orders (is_demo, status, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_expenses_is_demo_shift ON expenses (is_demo, shift_id);`,
      `CREATE INDEX IF NOT EXISTS idx_kasbon_payments_is_demo_order ON kasbon_payments (is_demo, order_id);`,
    ];
    for (const sql of indexStatements) {
      await client.query(sql);
    }

    await client.query('COMMIT');
    console.log('[AutoMigrate] Cloud SQL schema verified & up to date.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === '42501') {
      console.log(
        '[AutoMigrate] Skipped DDL (runtime DB user lacks schema privileges; manage schema via drizzle-kit push).'
      );
      return;
    }
    console.error('[AutoMigrate] Failed:', err);
    throw err;
  } finally {
    client.release();
    if (ownedPool) {
      await ownedPool.end().catch(() => {});
    }
  }
}
