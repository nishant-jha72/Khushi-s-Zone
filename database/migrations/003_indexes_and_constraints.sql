-- =============================================================================
-- Khushi's Zone — Supabase PostgreSQL Migration 003: Indexes & Constraints
-- =============================================================================
-- Consolidates all indexes from:
--   - website/backend/src/db/schema.sql
--   - website/backend/src/db/migrations/001_add_manufacturers_payments_orders.sql
--   - website/backend/src/db/migrations/002_implement_pdf_blueprint.sql
--   - website/backend/src/db/migrations/003_add_razorpay_payments.sql
--   - Prior schema revision (git 28a1680:backend/src/db/schema.sql)
--
-- All statements are idempotent (IF NOT EXISTS / DO $$ checks).
-- =============================================================================

BEGIN;

-- ─── Items & Catalog Indexes ─────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_items_category_id            ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_is_active              ON items(is_active);
CREATE INDEX IF NOT EXISTS idx_items_manufacturer_id        ON items(manufacturer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_slug            ON items(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_category_status     ON items(category_id, status);

-- ─── Variants & Media Indexes ────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_variants_product_active      ON product_variants(product_id, active);
CREATE INDEX IF NOT EXISTS idx_item_colors_item_id          ON item_colors(item_id);
CREATE INDEX IF NOT EXISTS idx_item_variants_item_id        ON item_variants(item_id);
CREATE INDEX IF NOT EXISTS idx_item_variants_color_id       ON item_variants(color_id);
CREATE INDEX IF NOT EXISTS idx_product_media_product_id     ON product_media(product_id);
CREATE INDEX IF NOT EXISTS idx_media_product_sort           ON product_media(product_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_supplier_products_variant    ON supplier_products(variant_id);

-- ─── Orders, Fulfillments, Shipments & Returns Indexes ───────────────────────
CREATE INDEX IF NOT EXISTS idx_orders_user_id               ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status                ON orders(order_status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created      ON orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id         ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_fulfillments_order_id  ON order_fulfillments(order_id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id           ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_supplier_id        ON shipments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_returns_order_id             ON returns(order_id);

-- ─── Payments & Webhook Event Indexes ────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_payments_order_id            ON payments(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_order_id
  ON payments(razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_payment_id
  ON payments(razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_user_id             ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_status      ON payments(payment_status);
CREATE INDEX IF NOT EXISTS idx_payments_order_created       ON payments(order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_webhook_events_type          ON payment_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_order     ON payment_webhook_events(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_payment   ON payment_webhook_events(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status        ON payment_webhook_events(processing_status);

-- ─── Reviews & Analytics Indexes ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_reviews_product_created      ON reviews(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id          ON reviews(customer_id);
CREATE INDEX IF NOT EXISTS idx_product_events_prod_created  ON product_events(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_events_customer      ON product_events(customer_id);

-- ─── Addresses Indexes ───────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_user_address_user_id         ON user_address(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_address_one_default
  ON user_address (user_id)
  WHERE is_default = TRUE;

-- ─── Promo Codes Indexes ─────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_promo_codes_code             ON promo_codes(code);
CREATE INDEX IF NOT EXISTS idx_promo_codes_active           ON promo_codes(is_active, start_date, expiry_date);
CREATE INDEX IF NOT EXISTS idx_promo_code_usage_promo_user  ON promo_code_usage(promo_code_id, user_id);
CREATE INDEX IF NOT EXISTS idx_promo_code_usage_order       ON promo_code_usage(order_id);

COMMIT;
