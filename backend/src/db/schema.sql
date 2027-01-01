-- Khushi's Zone PostgreSQL Database Schema
-- Includes Dropshipping E-Commerce Architecture (PDF Blueprint)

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

CREATE TABLE IF NOT EXISTS manufacturer_details (
  id SERIAL PRIMARY KEY,
  shop_name VARCHAR(255) NOT NULL,
  owner_name VARCHAR(255) NOT NULL,
  personal_number VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  shop_type VARCHAR(100) NOT NULL,
  cod_allowed BOOLEAN DEFAULT TRUE,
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
  uid UUID NOT NULL DEFAULT gen_random_uuid(),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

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

CREATE TABLE IF NOT EXISTS cart_items (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1,
  size VARCHAR(10) DEFAULT 'M',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_user_item_size UNIQUE(user_id, item_id, size)
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_user_wishlist_item UNIQUE(user_id, item_id)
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
  promo_code_id INT,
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
  amount_paise BIGINT CHECK (amount_paise IS NULL OR amount_paise >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_method VARCHAR(50),
  payment_status VARCHAR(30) DEFAULT 'PENDING',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  failure_reason TEXT,
  failure_code VARCHAR(100),
  refunded_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (refunded_amount_paise >= 0),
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
-- COMPATIBILITY VIEWS
-- ─────────────────────────────────────────────────────────────────────────────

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

CREATE OR REPLACE VIEW customers AS
SELECT
  id,
  email,
  name AS full_name,
  phone,
  created_at
FROM users;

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
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_items_category_id         ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_is_active           ON items(is_active);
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_order_id ON payments(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_payment_id ON payments(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_user_id            ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_status     ON payments(payment_status);
CREATE INDEX IF NOT EXISTS idx_payments_order_created      ON payments(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_type         ON payment_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_order    ON payment_webhook_events(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_payment  ON payment_webhook_events(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status       ON payment_webhook_events(processing_status);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id          ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_supplier_id       ON shipments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_returns_order_id            ON returns(order_id);
CREATE INDEX IF NOT EXISTS idx_user_address_user_id        ON user_address(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_address_one_default
  ON user_address (user_id)
  WHERE is_default = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_items_uid ON items (uid);

CREATE TABLE IF NOT EXISTS creators (
  id SERIAL PRIMARY KEY,
  uid UUID NOT NULL DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  handle VARCHAR(100),
  bio TEXT,
  avatar_url TEXT,
  platform VARCHAR(50),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT creators_uid_unique UNIQUE (uid)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_creators_handle_lower
  ON creators (LOWER(handle))
  WHERE handle IS NOT NULL AND handle <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_creators_identity
  ON creators (name, COALESCE(handle, ''), COALESCE(platform, ''));

CREATE TABLE IF NOT EXISTS product_creator_content (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  product_uid UUID NOT NULL,
  creator_id INT REFERENCES creators(id) ON DELETE SET NULL,
  creator_name VARCHAR(150) NOT NULL,
  creator_handle VARCHAR(100),
  title VARCHAR(255),
  description TEXT,
  reel_url TEXT,
  thumbnail_url TEXT,
  platform VARCHAR(50),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_creator_content_creator_active
  ON product_creator_content (creator_id, sort_order, id)
  WHERE is_active = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_content_creator_item
  ON product_creator_content (creator_id, item_id);

CREATE INDEX IF NOT EXISTS idx_creator_content_uid_active
  ON product_creator_content (product_uid)
  WHERE is_active = TRUE;

CREATE OR REPLACE FUNCTION fill_creator_product_uid()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_creator_id INT;
BEGIN
  IF NEW.item_id IS NOT NULL AND NEW.product_uid IS NULL THEN
    SELECT uid INTO NEW.product_uid FROM items WHERE id = NEW.item_id;
  ELSIF NEW.product_uid IS NOT NULL AND NEW.item_id IS NULL THEN
    SELECT id INTO NEW.item_id FROM items WHERE uid = NEW.product_uid;
  END IF;

  IF NEW.item_id IS NULL OR NEW.product_uid IS NULL THEN
    RAISE EXCEPTION 'Creator content must reference an existing product';
  END IF;

  IF NEW.creator_id IS NULL THEN
    SELECT c.id INTO v_creator_id
    FROM creators c
    WHERE c.name = NEW.creator_name
      AND c.handle IS NOT DISTINCT FROM NEW.creator_handle
      AND c.platform IS NOT DISTINCT FROM NEW.platform
    LIMIT 1;

    IF v_creator_id IS NULL THEN
      INSERT INTO creators (name, handle, platform)
      VALUES (NEW.creator_name, NEW.creator_handle, NEW.platform)
      RETURNING id INTO v_creator_id;
    END IF;

    NEW.creator_id := v_creator_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fill_creator_product_uid ON product_creator_content;

CREATE TRIGGER trg_fill_creator_product_uid
  BEFORE INSERT OR UPDATE OF item_id, product_uid, creator_name, creator_handle, platform
  ON product_creator_content
  FOR EACH ROW
  EXECUTE PROCEDURE fill_creator_product_uid();

INSERT INTO creators (name, handle, platform)
SELECT DISTINCT
  pcc.creator_name,
  pcc.creator_handle,
  pcc.platform
FROM product_creator_content pcc
WHERE pcc.is_active
  AND NOT EXISTS (
    SELECT 1
    FROM creators c
    WHERE c.name = pcc.creator_name
      AND c.handle IS NOT DISTINCT FROM pcc.creator_handle
      AND c.platform IS NOT DISTINCT FROM pcc.platform
  );

UPDATE product_creator_content pcc
SET creator_id = c.id
FROM creators c
WHERE pcc.creator_id IS NULL
  AND pcc.creator_name = c.name
  AND pcc.creator_handle IS NOT DISTINCT FROM c.handle
  AND pcc.platform IS NOT DISTINCT FROM c.platform;
