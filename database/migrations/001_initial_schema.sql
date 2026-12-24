-- =============================================================================
-- Khushi's Zone — Supabase PostgreSQL Migration 001: Initial Schema
-- =============================================================================
-- Source of truth:
--   - website/backend/src/db/schema.sql (current)
--   - website/backend/src/db/migrations/001_add_manufacturers_payments_orders.sql
--   - website/backend/src/db/migrations/002_implement_pdf_blueprint.sql
--   - website/backend/src/db/migrations/003_add_razorpay_payments.sql
--   - Prior schema revision (git 28a1680:backend/src/db/schema.sql) for
--     legacy tables still queried by the backend: item_colors, item_variants,
--     and newsletters (fixed from MySQL AUTO_INCREMENT to PostgreSQL SERIAL).
--
-- Tables are ordered strictly by foreign-key dependencies so this script runs
-- cleanly on a brand-new, empty Supabase PostgreSQL database.
-- All statements are idempotent (CREATE TABLE IF NOT EXISTS).
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. CORE IDENTITY & CATALOG TABLES
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255),
  phone VARCHAR(50) DEFAULT '',
  address TEXT DEFAULT '',
  city VARCHAR(100) DEFAULT '',
  state VARCHAR(100) DEFAULT '',
  pincode VARCHAR(20) DEFAULT '',
  google_id VARCHAR(255) DEFAULT NULL,
  avatar TEXT DEFAULT '',
  is_verified BOOLEAN DEFAULT FALSE,
  is_admin BOOLEAN DEFAULT FALSE,
  verification_token VARCHAR(255) DEFAULT NULL,
  verification_token_expires TIMESTAMP DEFAULT NULL,
  refresh_token TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  image_url TEXT,
  parent_id INT REFERENCES categories(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Recovered from migration 001 (used by manufacturer_details & seed_manufacturer.js)
CREATE TABLE IF NOT EXISTS payment_details (
  id SERIAL PRIMARY KEY,
  payment_method VARCHAR(50) NOT NULL CHECK (payment_method IN ('bank_transfer', 'upi', 'other')),
  account_holder_name VARCHAR(255),
  bank_account_number VARCHAR(255),
  ifsc_code VARCHAR(20),
  upi_id VARCHAR(255),
  settlement_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS manufacturer_details (
  id SERIAL PRIMARY KEY,
  shop_name VARCHAR(255) NOT NULL,
  owner_name VARCHAR(255) NOT NULL,
  personal_number VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  shop_type VARCHAR(100) NOT NULL,
  cod_allowed BOOLEAN DEFAULT TRUE,
  payment_details_id INT REFERENCES payment_details(id) ON DELETE RESTRICT,
  pickup_address TEXT NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(100) NOT NULL DEFAULT 'India',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(280) UNIQUE,
  category_id INT REFERENCES categories(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  original_price NUMERIC(10,2),
  sizes VARCHAR(100)[] DEFAULT '{"XS", "S", "M", "L", "XL"}',
  type VARCHAR(100) NOT NULL,
  image_url TEXT NOT NULL,
  rating NUMERIC(3,2) DEFAULT 4.8,
  is_bestseller BOOLEAN DEFAULT FALSE,
  sku VARCHAR(100),
  brand VARCHAR(150),
  brand_name VARCHAR(150),
  material VARCHAR(255),
  care_instructions TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  stock_status VARCHAR(50) DEFAULT 'in_stock',
  manufacturer_id INT REFERENCES manufacturer_details(id) ON DELETE SET NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. VARIANT LOOKUPS, LEGACY VARIANTS & SUPPLIERS
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS colors (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) UNIQUE NOT NULL,
  hex_code VARCHAR(7),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sizes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(20) UNIQUE NOT NULL,
  display_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Legacy item_colors (recovered from git 28a1680:schema.sql; queried by item.model.js)
CREATE TABLE IF NOT EXISTS item_colors (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  color_name VARCHAR(100) NOT NULL,
  hex_code VARCHAR(7),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_item_color UNIQUE (item_id, color_name)
);

-- Legacy item_variants (recovered from git 28a1680:schema.sql; fallback in item.model.js)
CREATE TABLE IF NOT EXISTS item_variants (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  color_id INT REFERENCES item_colors(id) ON DELETE SET NULL,
  size VARCHAR(50) NOT NULL,
  sku VARCHAR(100),
  price NUMERIC(10,2),
  original_price NUMERIC(10,2),
  stock_quantity INT NOT NULL DEFAULT 0,
  supplier_sku VARCHAR(100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_item_color_size UNIQUE (item_id, color_id, size)
);

CREATE TABLE IF NOT EXISTS product_variants (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  color_id INT REFERENCES colors(id) ON DELETE SET NULL,
  size_id INT REFERENCES sizes(id) ON DELETE SET NULL,
  sku VARCHAR(100) UNIQUE NOT NULL,
  selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  stock_quantity INT NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_product_color_size UNIQUE (product_id, color_id, size_id)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  contact_email VARCHAR(255),
  contact_phone VARCHAR(30),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS supplier_products (
  id SERIAL PRIMARY KEY,
  supplier_id INT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  variant_id INT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  supplier_sku VARCHAR(100),
  supplier_cost NUMERIC(12,2) NOT NULL CHECK (supplier_cost >= 0),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_supplier_variant UNIQUE (supplier_id, variant_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. SHOPPING, ADDRESSES & PROMOTIONS
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS cart_items (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1,
  size VARCHAR(10) DEFAULT 'M',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_user_item_size UNIQUE (user_id, item_id, size)
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_user_wishlist_item UNIQUE (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS user_address (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  phone_number VARCHAR(50) NOT NULL,
  alternate_phone_number VARCHAR(50) DEFAULT '',
  address_line1 TEXT NOT NULL,
  address_line2 TEXT DEFAULT '',
  landmark VARCHAR(255) DEFAULT '',
  city VARCHAR(100) NOT NULL,
  district VARCHAR(100) DEFAULT '',
  state VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(100) NOT NULL DEFAULT 'India',
  latitude NUMERIC(10,7) DEFAULT NULL,
  longitude NUMERIC(10,7) DEFAULT NULL,
  formatted_address TEXT DEFAULT '',
  address_type VARCHAR(20) NOT NULL DEFAULT 'Home'
    CHECK (address_type IN ('Home', 'Work', 'Other')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Created before orders so orders.promo_code_id FK resolves cleanly
CREATE TABLE IF NOT EXISTS promo_codes (
  id SERIAL PRIMARY KEY,
  code VARCHAR(50) UNIQUE NOT NULL,
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('FIXED', 'PERCENTAGE')),
  discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value > 0),
  max_discount NUMERIC(10,2) CHECK (max_discount IS NULL OR max_discount > 0),
  min_order_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (min_order_amount >= 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 0),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_user_limit INTEGER NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  start_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  expiry_date TIMESTAMP WITH TIME ZONE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT check_percentage_max CHECK (discount_type != 'PERCENTAGE' OR discount_value <= 100)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. ORDERS, FULFILLMENTS, PAYMENTS & WEBHOOKS
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number VARCHAR(50) UNIQUE NOT NULL,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  address_id INT REFERENCES user_address(id) ON DELETE SET NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(10,2),
  delivery_fee NUMERIC(10,2) DEFAULT 0,
  shipping_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(10,2) DEFAULT 0,
  total_amount NUMERIC(10,2) NOT NULL,
  total_amount_paise BIGINT,
  status VARCHAR(50) DEFAULT 'Processing',
  order_status VARCHAR(50) DEFAULT 'pending',
  payment_method VARCHAR(50) DEFAULT 'UPI / Card',
  payment_status VARCHAR(50) DEFAULT 'Paid',
  shipping_address TEXT NOT NULL,
  customer_notes TEXT,
  promo_code_id INT REFERENCES promo_codes(id) ON DELETE SET NULL,
  promo_code VARCHAR(50),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT REFERENCES orders(id) ON DELETE CASCADE,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  variant_id INT REFERENCES product_variants(id) ON DELETE SET NULL,
  manufacturer_id INT REFERENCES manufacturer_details(id) ON DELETE SET NULL,
  product_name VARCHAR(255),
  product_name_snapshot VARCHAR(255),
  sku_snapshot VARCHAR(100),
  quantity INT NOT NULL CHECK (quantity > 0),
  price NUMERIC(10,2) NOT NULL,
  unit_price NUMERIC(10,2),
  unit_selling_price NUMERIC(12,2),
  unit_supplier_cost NUMERIC(12,2),
  line_total NUMERIC(10,2),
  size VARCHAR(10) DEFAULT 'M',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Recovered from migration 001 (actively queried by orderRoutes.js & orderService.js)
CREATE TABLE IF NOT EXISTS order_fulfillments (
  id SERIAL PRIMARY KEY,
  order_id INT REFERENCES orders(id) ON DELETE CASCADE,
  manufacturer_id INT REFERENCES manufacturer_details(id) ON DELETE RESTRICT,
  fulfillment_status VARCHAR(50) DEFAULT 'pending',
  tracking_number VARCHAR(100),
  courier_name VARCHAR(100),
  shipped_at TIMESTAMP,
  delivered_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(80),
  provider_reference VARCHAR(255),
  razorpay_order_id VARCHAR(255),
  razorpay_payment_id VARCHAR(255),
  razorpay_signature TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  amount_paise BIGINT CONSTRAINT chk_payments_amount_paise_nonneg CHECK (amount_paise IS NULL OR amount_paise >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_method VARCHAR(50),
  payment_status VARCHAR(30) DEFAULT 'PENDING',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  failure_reason TEXT,
  failure_code VARCHAR(100),
  refunded_amount_paise BIGINT NOT NULL DEFAULT 0 CONSTRAINT chk_payments_refunded_paise_nonneg CHECK (refunded_amount_paise >= 0),
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id BIGSERIAL PRIMARY KEY,
  event_id VARCHAR(255) UNIQUE NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  razorpay_order_id VARCHAR(255),
  razorpay_payment_id VARCHAR(255),
  payload JSONB NOT NULL,
  processing_status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED',
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS shipments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  carrier VARCHAR(120),
  tracking_number VARCHAR(150),
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  shipped_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id SERIAL PRIMARY KEY,
  order_id INT REFERENCES orders(id) ON DELETE CASCADE,
  status VARCHAR(50) NOT NULL,
  old_status VARCHAR(30),
  new_status VARCHAR(30),
  notes TEXT,
  note TEXT,
  actor_type VARCHAR(20) DEFAULT 'system',
  actor_id INT,
  changed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promo_code_usage (
  id SERIAL PRIMARY KEY,
  promo_code_id INTEGER NOT NULL REFERENCES promo_codes(id) ON DELETE RESTRICT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  discount_amount NUMERIC(10,2) NOT NULL CHECK (discount_amount >= 0),
  used_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_promo_user_order UNIQUE (promo_code_id, user_id, order_id),
  CONSTRAINT unique_promo_order UNIQUE (order_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. MEDIA, REVIEWS, ANALYTICS, RETURNS & NEWSLETTER
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS product_media (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  variant_id INT REFERENCES product_variants(id) ON DELETE SET NULL,
  media_type VARCHAR(20) NOT NULL CHECK (media_type IN ('image', 'video')),
  media_url TEXT NOT NULL,
  public_id TEXT NOT NULL,
  alt_text TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  customer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_item_id INT REFERENCES order_items(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_events (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  session_id VARCHAR(100),
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS returns (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id INT REFERENCES order_items(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  refund_amount NUMERIC(12,2) CHECK (refund_amount >= 0),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Recovered from git 28a1680:schema.sql (actively queried by newsletter.model.js & cron)
-- Compatibility fix: replaced MySQL `INT AUTO_INCREMENT PRIMARY KEY` with PostgreSQL `SERIAL PRIMARY KEY`.
CREATE TABLE IF NOT EXISTS newsletters (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT TRUE,
  subscribed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  unsubscribed_at TIMESTAMP NULL DEFAULT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. COMPATIBILITY VIEWS
-- ─────────────────────────────────────────────────────────────────────────────
-- Note: `security_invoker = true` (PostgreSQL 15+ / Supabase) ensures views
-- respect the querying role's RLS policies instead of running as the view owner.

CREATE OR REPLACE VIEW products
WITH (security_invoker = true) AS
SELECT
  id,
  name,
  slug,
  description,
  category_id,
  brand_name,
  status,
  created_at,
  updated_at
FROM items;

CREATE OR REPLACE VIEW customers
WITH (security_invoker = true) AS
SELECT
  id,
  email,
  name AS full_name,
  phone,
  created_at
FROM users;

CREATE OR REPLACE VIEW addresses
WITH (security_invoker = true) AS
SELECT
  id,
  user_id AS customer_id,
  full_name AS recipient_name,
  phone_number AS phone,
  address_line1,
  address_line2,
  city,
  state,
  postal_code,
  country AS country_code,
  address_type
FROM user_address;

COMMIT;
