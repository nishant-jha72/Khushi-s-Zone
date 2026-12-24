-- =============================================================================
-- Khushi's Zone — Non-Destructive Schema Verification Script
-- =============================================================================
-- Run after executing migrations 001–004 and seed 001 to verify that all
-- expected database objects exist in Supabase PostgreSQL.
-- =============================================================================

-- 1. Check all 29 expected tables exist
WITH expected(table_name) AS (
  VALUES
    ('users'),
    ('categories'),
    ('payment_details'),
    ('manufacturer_details'),
    ('items'),
    ('colors'),
    ('sizes'),
    ('item_colors'),
    ('item_variants'),
    ('product_variants'),
    ('suppliers'),
    ('supplier_products'),
    ('cart_items'),
    ('wishlist_items'),
    ('user_address'),
    ('promo_codes'),
    ('orders'),
    ('order_items'),
    ('order_fulfillments'),
    ('payments'),
    ('payment_webhook_events'),
    ('shipments'),
    ('order_status_history'),
    ('promo_code_usage'),
    ('product_media'),
    ('reviews'),
    ('product_events'),
    ('returns'),
    ('newsletters')
)
SELECT
  e.table_name,
  CASE WHEN t.table_name IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS status,
  COALESCE(c.relrowsecurity, FALSE) AS rls_enabled
FROM expected e
LEFT JOIN information_schema.tables t
  ON t.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND t.table_name = e.table_name
LEFT JOIN pg_class c
  ON c.relname = e.table_name
  AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
ORDER BY e.table_name;

-- 2. Check all 3 compatibility views exist
SELECT table_name AS view_name
FROM information_schema.views
WHERE table_schema = 'public'
  AND table_name IN ('products', 'customers', 'addresses')
ORDER BY table_name;

-- 3. Summary counts
SELECT
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS total_tables,
  (SELECT COUNT(*) FROM information_schema.views WHERE table_schema = 'public') AS total_views,
  (SELECT COUNT(*) FROM pg_indexes WHERE schemaname = 'public') AS total_indexes,
  (SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY') AS total_foreign_keys,
  (SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_type = 'CHECK') AS total_check_constraints,
  (SELECT COUNT(*) FROM information_schema.sequences WHERE sequence_schema = 'public') AS total_sequences;

-- 4. Check lookup seed counts
SELECT
  (SELECT COUNT(*) FROM colors) AS colors_count,
  (SELECT COUNT(*) FROM sizes) AS sizes_count;
