import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from './db.js';

/**
 * Automatic, idempotent database migration.
 * Creates all required tables, columns, unique constraints, and indexes on boot.
 */
export async function autoMigrateDatabase() {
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
        console.warn('[AutoMigrate] Skipping pgcrypto extension:', extErr?.message || extErr);
      }
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        id TEXT PRIMARY KEY DEFAULT 'default',
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS shifts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cashier_name TEXT NOT NULL,
        shift_type TEXT NOT NULL DEFAULT 'Pagi',
        opening_cash INTEGER NOT NULL DEFAULT 0,
        expected_cash INTEGER NOT NULL DEFAULT 0,
        actual_cash INTEGER,
        variance INTEGER,
        status TEXT NOT NULL DEFAULT 'OPEN',
        notes TEXT NOT NULL DEFAULT '',
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        closed_at TIMESTAMPTZ,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE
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
        image_key TEXT NOT NULL DEFAULT 'mie',
        image_url TEXT,
        is_available BOOLEAN NOT NULL DEFAULT TRUE,
        is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
        is_quick_checkout BOOLEAN NOT NULL DEFAULT FALSE,
        modifier_group TEXT NOT NULL DEFAULT 'none',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS modifiers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        group_name TEXT NOT NULL DEFAULT 'mie',
        modifier_type TEXT NOT NULL DEFAULT 'mie_egg',
        name TEXT NOT NULL,
        extra_price INTEGER NOT NULL DEFAULT 0,
        extra_hpp INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_available BOOLEAN NOT NULL DEFAULT TRUE,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT UNIQUE NOT NULL,
        order_code TEXT UNIQUE NOT NULL,
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        customer_label TEXT NOT NULL DEFAULT 'Umum',
        customer_phone TEXT,
        order_type TEXT NOT NULL DEFAULT 'dine_in',
        status TEXT NOT NULL DEFAULT 'OPEN',
        payment_method TEXT,
        subtotal INTEGER NOT NULL DEFAULT 0,
        discount INTEGER NOT NULL DEFAULT 0,
        discount_type TEXT NOT NULL DEFAULT 'rp',
        discount_value INTEGER NOT NULL DEFAULT 0,
        total_amount INTEGER NOT NULL DEFAULT 0,
        total_hpp_snapshot INTEGER NOT NULL DEFAULT 0,
        cash_received INTEGER NOT NULL DEFAULT 0,
        change_amount INTEGER NOT NULL DEFAULT 0,
        kasbon_status TEXT NOT NULL DEFAULT 'none',
        paid_amount INTEGER NOT NULL DEFAULT 0,
        settlement_method TEXT,
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        paid_at TIMESTAMPTZ,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        menu_id UUID,
        menu_name_snapshot TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        qty INTEGER NOT NULL DEFAULT 1,
        unit_price_snapshot INTEGER NOT NULL DEFAULT 0,
        unit_hpp_snapshot INTEGER NOT NULL DEFAULT 0,
        total_hpp_snapshot INTEGER NOT NULL DEFAULT 0,
        modifiers_json JSONB DEFAULT '{}'::jsonb,
        notes TEXT NOT NULL DEFAULT ''
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT UNIQUE NOT NULL,
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        type TEXT NOT NULL DEFAULT 'expense',
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 0,
        fund_source TEXT NOT NULL DEFAULT 'tunai',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        is_demo BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS kasbon_payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key TEXT UNIQUE NOT NULL,
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
        amount INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'tunai',
        note TEXT NOT NULL DEFAULT '',
        paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        is_demo BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);

    await client.query(`ALTER TABLE menus ADD COLUMN IF NOT EXISTS image_url TEXT;`);
    await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS settlement_method TEXT;`);

    const indexes = [
      `CREATE INDEX IF NOT EXISTS idx_shifts_demo_status ON shifts (is_demo, status);`,
      `CREATE INDEX IF NOT EXISTS idx_menus_demo_category ON menus (is_demo, category, sort_order);`,
      `CREATE INDEX IF NOT EXISTS idx_modifiers_demo_group ON modifiers (is_demo, group_name);`,
      `CREATE INDEX IF NOT EXISTS idx_orders_demo_status_created ON orders (is_demo, status, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_expenses_demo_shift ON expenses (is_demo, shift_id, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_kasbon_payments_demo_order ON kasbon_payments (is_demo, order_id);`,
    ];
    for (const q of indexes) {
      await client.query(q);
    }

    await client.query('COMMIT');
    console.log('[AutoMigrate] All Cloud SQL tables & indexes verified.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err?.code === '42501') {
      console.log('[AutoMigrate] Skipped DDL (DB user lacks schema privileges).');
      return;
    }
    console.error('[AutoMigrate] Failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

// Allow standalone CLI execution: `node migrate.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  autoMigrateDatabase()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
