-- =============================================================================
-- Khushi's Zone — Seed 001: Verified Reference Lookup Data
-- =============================================================================
-- Source: website/backend/src/db/migrations/002_implement_pdf_blueprint.sql
-- Safe to run multiple times (idempotent via ON CONFLICT DO NOTHING).
-- Contains NO fabricated customer, order, payment, or product records.
-- =============================================================================

BEGIN;

-- 1. Colors lookup (from migration 002, lines 184–195)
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

-- 2. Sizes lookup (from migration 002, lines 198–206)
INSERT INTO sizes (name, display_order) VALUES
  ('XS', 1),
  ('S', 2),
  ('M', 3),
  ('L', 4),
  ('XL', 5),
  ('XXL', 6),
  ('Free Size', 7)
ON CONFLICT (name) DO NOTHING;

COMMIT;
