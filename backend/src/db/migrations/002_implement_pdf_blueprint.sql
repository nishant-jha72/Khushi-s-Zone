-- Migration 002: Implement Dropshipping E-Commerce Database Architecture (PDF Blueprint)
-- Completely non-destructive: preserves existing tables, columns, foreign keys, and records.

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. EXTEND EXISTING TABLES WITH PDF ATTRIBUTES
-- ─────────────────────────────────────────────────────────────────────────────

-- 1.1 Categories: add hierarchical parent_id & active flag
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS parent_id INT REFERENCES categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- 1.2 Items: add slug, brand_name, status to match PDF products table
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS slug VARCHAR(280),
  ADD COLUMN IF NOT EXISTS brand_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

-- Ensure slug is unique if present
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_slug ON items(slug) WHERE slug IS NOT NULL;

-- 1.3 Orders: add customer_id, currency, shipping_fee
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS shipping_fee NUMERIC(12,2) NOT NULL DEFAULT 0;

-- 1.4 Order Items: add snapshot columns and variant reference
ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS variant_id INT,
  ADD COLUMN IF NOT EXISTS product_name_snapshot VARCHAR(255),
  ADD COLUMN IF NOT EXISTS sku_snapshot VARCHAR(100),
  ADD COLUMN IF NOT EXISTS unit_selling_price NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS unit_supplier_cost NUMERIC(12,2);

-- 1.5 Product Media: add variant_id (optional variant-specific media link)
ALTER TABLE product_media
  ADD COLUMN IF NOT EXISTS variant_id INT;

-- 1.6 Order Status History: add old_status, new_status, changed_at, note
ALTER TABLE order_status_history
  ADD COLUMN IF NOT EXISTS old_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS new_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS changed_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS note TEXT;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. CREATE NEW CORE LOOKUP & OPERATIONAL TABLES
-- ─────────────────────────────────────────────────────────────────────────────

-- 2.1 Colors lookup table
CREATE TABLE IF NOT EXISTS colors (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) UNIQUE NOT NULL,
  hex_code VARCHAR(7),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.2 Sizes lookup table
CREATE TABLE IF NOT EXISTS sizes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(20) UNIQUE NOT NULL,
  display_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.3 Product Variants table (sellable combinations: product x color x size)
CREATE TABLE IF NOT EXISTS product_variants (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  color_id INT REFERENCES colors(id) ON DELETE SET NULL,
  size_id INT REFERENCES sizes(id) ON DELETE SET NULL,
  sku VARCHAR(100) UNIQUE NOT NULL,
  selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  stock_quantity INT NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_product_color_size UNIQUE (product_id, color_id, size_id)
);

-- Add foreign key constraint for product_media.variant_id if not present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_product_media_variant'
  ) THEN
    ALTER TABLE product_media
      ADD CONSTRAINT fk_product_media_variant
      FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 2.4 Suppliers table
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  contact_email VARCHAR(255),
  contact_phone VARCHAR(30),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.5 Supplier Products (supplier-to-variant mapping & cost tracking)
CREATE TABLE IF NOT EXISTS supplier_products (
  id SERIAL PRIMARY KEY,
  supplier_id INT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  variant_id INT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  supplier_sku VARCHAR(100),
  supplier_cost NUMERIC(12,2) NOT NULL CHECK (supplier_cost >= 0),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_supplier_variant UNIQUE (supplier_id, variant_id)
);

-- 2.6 Payments table (payment attempts, transactions, and status tracking)
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider VARCHAR(80),
  provider_reference VARCHAR(255),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.7 Shipments table (courier tracking & delivery status)
CREATE TABLE IF NOT EXISTS shipments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  carrier VARCHAR(120),
  tracking_number VARCHAR(150),
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  shipped_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.8 Customer Reviews
CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  customer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_item_id INT REFERENCES order_items(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.9 Product Funnel & Conversion Events
CREATE TABLE IF NOT EXISTS product_events (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  session_id VARCHAR(100),
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.10 Returns & Refunds table (Optional Section 7)
CREATE TABLE IF NOT EXISTS returns (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id INT REFERENCES order_items(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  refund_amount NUMERIC(12,2) CHECK (refund_amount >= 0),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. SEED LOOKUPS & HARMONIZE EXISTING DATA
-- ─────────────────────────────────────────────────────────────────────────────

-- 3.1 Colors seed
INSERT INTO colors (name, hex_code) VALUES
  ('Black', '#000000'),
  ('White', '#FFFFFF'),
  ('Navy Blue', '#000080'),
  ('Red', '#E53E3E'),
  ('Olive Green', '#556B2F'),
  ('Beige', '#F5F5DC'),
  ('Pink', '#FFC0CB'),
  ('Grey', '#808080'),
  ('Maroon', '#800000'),
  ('Yellow', '#FFD700')
ON CONFLICT (name) DO NOTHING;

-- 3.2 Sizes seed
INSERT INTO sizes (name, display_order) VALUES
  ('XS', 1),
  ('S', 2),
  ('M', 3),
  ('L', 4),
  ('XL', 5),
  ('XXL', 6),
  ('Free Size', 7)
ON CONFLICT (name) DO NOTHING;

-- 3.3 Migrate manufacturer_details to suppliers
INSERT INTO suppliers (name, contact_email, contact_phone, status, created_at, updated_at)
SELECT
  shop_name,
  email,
  personal_number,
  CASE WHEN is_active THEN 'active' ELSE 'inactive' END,
  created_at,
  updated_at
FROM manufacturer_details
WHERE NOT EXISTS (
  SELECT 1 FROM suppliers WHERE suppliers.name = manufacturer_details.shop_name
);

-- 3.4 Backfill items: slug, brand_name, status
UPDATE items
SET
  slug = LOWER(REGEXP_REPLACE(name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || id
WHERE slug IS NULL;

UPDATE items
SET
  brand_name = COALESCE(brand, 'Khushi''s Zone')
WHERE brand_name IS NULL;

UPDATE items
SET
  status = CASE WHEN is_active THEN 'active' ELSE 'draft' END
WHERE status IS NULL;

-- 3.5 Backfill orders: customer_id, shipping_fee, currency
UPDATE orders
SET
  customer_id = user_id
WHERE customer_id IS NULL;

UPDATE orders
SET
  shipping_fee = COALESCE(delivery_fee, 0)
WHERE shipping_fee IS NULL;

-- 3.6 Backfill order_items snapshots
UPDATE order_items
SET
  product_name_snapshot = COALESCE(product_name, (SELECT name FROM items WHERE items.id = order_items.item_id), 'Product Item'),
  sku_snapshot = COALESCE((SELECT sku FROM items WHERE items.id = order_items.item_id), 'SKU-' || order_items.item_id),
  unit_selling_price = COALESCE(unit_price, price, 0),
  unit_supplier_cost = ROUND(COALESCE(unit_price, price, 0) * 0.70, 2)
WHERE product_name_snapshot IS NULL OR unit_selling_price IS NULL;

-- 3.7 Backfill payments from existing orders
INSERT INTO payments (order_id, provider, provider_reference, amount, currency, status, created_at)
SELECT
  o.id,
  COALESCE(o.payment_method, 'COD'),
  'REF-' || o.order_number,
  o.total_amount,
  'INR',
  CASE
    WHEN LOWER(o.payment_status) = 'paid' THEN 'succeeded'
    WHEN LOWER(o.payment_status) = 'failed' THEN 'failed'
    ELSE 'pending'
  END,
  o.created_at
FROM orders o
WHERE NOT EXISTS (
  SELECT 1 FROM payments p WHERE p.order_id = o.id
);

-- 3.8 Backfill shipments from order_fulfillments
INSERT INTO shipments (order_id, supplier_id, carrier, tracking_number, status, shipped_at, delivered_at, created_at, updated_at)
SELECT
  of.order_id,
  (SELECT id FROM suppliers LIMIT 1),
  of.courier_name,
  of.tracking_number,
  COALESCE(of.fulfillment_status, 'pending'),
  of.shipped_at,
  of.delivered_at,
  of.created_at,
  of.updated_at
FROM order_fulfillments of
WHERE NOT EXISTS (
  SELECT 1 FROM shipments s WHERE s.order_id = of.order_id
);

-- 3.9 Backfill order_status_history
UPDATE order_status_history
SET
  old_status = COALESCE(old_status, 'pending'),
  new_status = COALESCE(new_status, status),
  changed_at = COALESCE(changed_at, created_at),
  note = COALESCE(note, notes)
WHERE new_status IS NULL;

-- 3.10 Create default variants for all existing items (so every item has variants)
DO $$
DECLARE
  v_item RECORD;
  v_color_id INT;
  v_size_id INT;
  v_supplier_id INT;
  v_var_id INT;
  v_sku VARCHAR(100);
BEGIN
  SELECT id INTO v_color_id FROM colors WHERE name = 'Black' LIMIT 1;
  SELECT id INTO v_size_id FROM sizes WHERE name = 'M' LIMIT 1;
  SELECT id INTO v_supplier_id FROM suppliers LIMIT 1;

  FOR v_item IN SELECT id, name, price, sku FROM items LOOP
    v_sku := COALESCE(v_item.sku, 'KZ-ITEM-' || v_item.id || '-BLK-M');

    -- Insert variant if not exists
    IF NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = v_item.id AND color_id = v_color_id AND size_id = v_size_id) THEN
      INSERT INTO product_variants (product_id, color_id, size_id, sku, selling_price, active, stock_quantity)
      VALUES (v_item.id, v_color_id, v_size_id, v_sku, v_item.price, TRUE, 50)
      RETURNING id INTO v_var_id;

      -- Create supplier product mapping
      IF v_supplier_id IS NOT NULL THEN
        INSERT INTO supplier_products (supplier_id, variant_id, supplier_sku, supplier_cost, available)
        VALUES (v_supplier_id, v_var_id, 'SUP-' || v_sku, ROUND(v_item.price * 0.65, 2), TRUE)
        ON CONFLICT (supplier_id, variant_id) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. CREATE COMPATIBILITY VIEWS
-- ─────────────────────────────────────────────────────────────────────────────

-- 4.1 Products View (exposes items through PDF blueprint naming)
CREATE OR REPLACE VIEW products AS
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

-- 4.2 Customers View (exposes users through PDF blueprint naming)
CREATE OR REPLACE VIEW customers AS
SELECT
  id,
  email,
  name AS full_name,
  phone,
  created_at
FROM users;

-- 4.3 Addresses View (exposes user_address through PDF blueprint naming)
CREATE OR REPLACE VIEW addresses AS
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. CREATE RECOMMENDED INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_products_category_status   ON items(category_id, status);
CREATE INDEX IF NOT EXISTS idx_variants_product_active     ON product_variants(product_id, active);
CREATE INDEX IF NOT EXISTS idx_media_product_sort          ON product_media(product_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_supplier_products_variant   ON supplier_products(variant_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created     ON orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id        ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product_created     ON reviews(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id         ON reviews(customer_id);
CREATE INDEX IF NOT EXISTS idx_product_events_prod_created ON product_events(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_events_customer     ON product_events(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_order_id           ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id          ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_supplier_id       ON shipments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_returns_order_id            ON returns(order_id);

COMMIT;
