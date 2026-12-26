-- Migration: 004_add_vertical_ads.sql
-- Adds admin-controlled vertical advertisement board tables

CREATE TABLE IF NOT EXISTS vertical_ads (
  id SERIAL PRIMARY KEY,
  product_id INTEGER,
  target_url TEXT NOT NULL,
  image_url TEXT NOT NULL,
  image_alt TEXT NOT NULL DEFAULT '',
  image_fit VARCHAR(16) NOT NULL DEFAULT 'cover' CHECK (image_fit IN ('cover', 'contain')),
  title VARCHAR(160),
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  compare_at_price NUMERIC(12, 2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  discount_label VARCHAR(64),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vertical_ads_active_order
  ON vertical_ads (is_active, sort_order, id);

CREATE TABLE IF NOT EXISTS vertical_ad_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  interval_ms INTEGER NOT NULL DEFAULT 5000 CHECK (interval_ms >= 1500 AND interval_ms <= 30000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO vertical_ad_settings (id, interval_ms)
VALUES (1, 5000)
ON CONFLICT (id) DO NOTHING;
