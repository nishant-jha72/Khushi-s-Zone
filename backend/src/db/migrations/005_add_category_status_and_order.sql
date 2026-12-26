-- Migration: 005_add_category_status_and_order.sql
-- Adds is_active and sort_order columns to categories for admin CRUD ordering

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_categories_active_order
  ON categories (is_active, sort_order, id);
