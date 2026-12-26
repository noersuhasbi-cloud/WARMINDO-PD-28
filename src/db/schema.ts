import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: text('id').primaryKey().default('default'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const menus = pgTable(
  'menus',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    sellPrice: integer('sell_price').notNull().default(0),
    hpp: integer('hpp').notNull().default(0),
    modifierType: text('modifier_type').notNull().default('none'), // none | mie | roti | minuman
    modifierGroup: text('modifier_group').notNull().default('none'),
    imageKey: text('image_key').notNull().default('mie'), // mie | bubur | roti | gorengan | kopi
    imageUrl: text('image_url'),
    isBestSeller: boolean('is_best_seller').notNull().default(false),
    isAvailable: boolean('is_available').notNull().default(true),
    isQuickCheckout: boolean('is_quick_checkout').notNull().default(false),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_menus_is_demo_category').on(table.isDemo, table.category)]
);

export const modifiers = pgTable(
  'modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    modifierType: text('modifier_type').notNull(), // mie_spice | mie_egg | roti_flavor | minuman
    groupName: text('group_name').notNull().default('mie'), // mie | roti | minuman
    label: text('label').notNull(),
    priceDelta: integer('price_delta').notNull().default(0),
    hppDelta: integer('hpp_delta').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_modifiers_is_demo_group').on(table.isDemo, table.groupName)]
);

export const shifts = pgTable(
  'shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cashierName: text('cashier_name').notNull(),
    shiftType: text('shift_type').notNull().default('Pagi'), // Pagi | Malam
    status: text('status').notNull().default('OPEN'), // OPEN | CLOSED
    openingCash: integer('opening_cash').notNull().default(0),
    expectedClosingCash: integer('expected_closing_cash').notNull().default(0),
    actualClosingCash: integer('actual_closing_cash'),
    difference: integer('difference'),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (table) => [index('idx_shifts_is_demo_status').on(table.isDemo, table.status)]
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    invoiceNo: text('invoice_no').notNull().unique(),
    status: text('status').notNull().default('OPEN'), // OPEN | PAID | KASBON
    shiftId: uuid('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    orderType: text('order_type').notNull().default('dine_in'), // dine_in | takeaway
    customerOrTable: text('customer_or_table').notNull().default('Umum'),
    customerPhone: text('customer_phone'),
    subtotal: integer('subtotal').notNull().default(0),
    discountType: text('discount_type').notNull().default('rp'), // rp | percent
    discountValue: integer('discount_value').notNull().default(0),
    discountAmount: integer('discount_amount').notNull().default(0),
    total: integer('total').notNull().default(0),
    totalHpp: integer('total_hpp').notNull().default(0),
    paymentMethod: text('payment_method'), // tunai | qris | kasbon | null when OPEN
    cashReceived: integer('cash_received').notNull().default(0),
    changeAmount: integer('change_amount').notNull().default(0),
    kasbonStatus: text('kasbon_status').notNull().default('none'), // none | unpaid | partial | paid
    paidAmount: integer('paid_amount').notNull().default(0),
    settlementMethod: text('settlement_method'), // tunai | qris when kasbon settled
    note: text('note').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_orders_is_demo_status_created').on(table.isDemo, table.status, table.createdAt)]
);

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuId: uuid('menu_id').references(() => menus.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  category: text('category').notNull().default(''),
  qty: integer('qty').notNull().default(1),
  basePrice: integer('base_price').notNull().default(0),
  baseHpp: integer('base_hpp').notNull().default(0),
  modifierLabel: text('modifier_label').notNull().default(''),
  modifierPrice: integer('modifier_price').notNull().default(0),
  modifierHpp: integer('modifier_hpp').notNull().default(0),
  modifiersJson: jsonb('modifiers_json').$type<Record<string, unknown>>().default({}),
  unitPriceSnapshot: integer('unit_price_snapshot').notNull().default(0),
  unitHppSnapshot: integer('unit_hpp_snapshot').notNull().default(0),
  totalHppSnapshot: integer('total_hpp_snapshot').notNull().default(0),
  note: text('note').notNull().default(''),
});

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    type: text('type').notNull().default('expense'), // expense | cash_in
    category: text('category').notNull(),
    description: text('description').notNull(),
    amount: integer('amount').notNull().default(0),
    paymentSource: text('payment_source').notNull().default('tunai'), // tunai | transfer
    shiftId: uuid('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_expenses_is_demo_shift').on(table.isDemo, table.shiftId)]
);

export const kasbonPayments = pgTable(
  'kasbon_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: text('idempotency_key').unique(),
    orderId: uuid('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceNo: text('invoice_no').notNull(),
    customerName: text('customer_name').notNull(),
    amount: integer('amount').notNull().default(0),
    method: text('method').notNull().default('tunai'), // tunai | qris
    shiftId: uuid('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    note: text('note').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_kasbon_payments_is_demo_order').on(table.isDemo, table.orderId)]
);

export const ordersRelations = relations(orders, ({ many, one }) => ({
  items: many(orderItems),
  kasbonPayments: many(kasbonPayments),
  shift: one(shifts, {
    fields: [orders.shiftId],
    references: [shifts.id],
  }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));

export const kasbonPaymentsRelations = relations(kasbonPayments, ({ one }) => ({
  order: one(orders, {
    fields: [kasbonPayments.orderId],
    references: [orders.id],
  }),
}));
