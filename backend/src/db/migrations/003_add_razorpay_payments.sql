-- Migration 003: Production-Ready Razorpay Payment Gateway Integration
-- Non-destructive & idempotent: preserves all existing tables, columns, and records.

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. EXTEND ORDERS TABLE WITH INTEGER PAISE AMOUNT (avoids floating-point drift)
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS total_amount_paise BIGINT;

UPDATE orders
SET total_amount_paise = ROUND(COALESCE(total_amount, 0) * 100)::BIGINT
WHERE total_amount_paise IS NULL;

-- Ensure existing order_status / payment_status / payment_method / total_amount exist
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'COD',
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(50) DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS order_status VARCHAR(50) DEFAULT 'pending';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. EXTEND PAYMENTS TABLE FOR RAZORPAY TRACKING
-- ─────────────────────────────────────────────────────────────────────────────
-- Preserves existing columns (id, order_id, provider, provider_reference, amount,
-- currency, status, created_at) for backward compatibility.

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider VARCHAR(80),
  provider_reference VARCHAR(255),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS razorpay_signature TEXT,
  ADD COLUMN IF NOT EXISTS amount_paise BIGINT,
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50),
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS failure_reason TEXT,
  ADD COLUMN IF NOT EXISTS failure_code VARCHAR(100),
  ADD COLUMN IF NOT EXISTS refunded_amount_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS metadata JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

-- Backfill new columns from existing rows safely
UPDATE payments p
SET user_id = o.user_id
FROM orders o
WHERE p.order_id = o.id
  AND p.user_id IS NULL;

UPDATE payments
SET amount_paise = ROUND(COALESCE(amount, 0) * 100)::BIGINT
WHERE amount_paise IS NULL;

UPDATE payments
SET payment_method = COALESCE(provider, 'COD')
WHERE payment_method IS NULL;

UPDATE payments
SET payment_status = CASE UPPER(COALESCE(status, 'PENDING'))
  WHEN 'SUCCEEDED' THEN 'CAPTURED'
  WHEN 'PAID' THEN 'CAPTURED'
  WHEN 'CAPTURED' THEN 'CAPTURED'
  WHEN 'AUTHORIZED' THEN 'AUTHORIZED'
  WHEN 'FAILED' THEN 'FAILED'
  WHEN 'REFUNDED' THEN 'REFUNDED'
  WHEN 'PARTIALLY_REFUNDED' THEN 'PARTIALLY_REFUNDED'
  WHEN 'CREATED' THEN 'CREATED'
  ELSE 'PENDING'
END
WHERE payment_status IS NULL;

UPDATE payments
SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP)
WHERE updated_at IS NULL;

-- Enforce valid non-negative refunded amount
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_amount_paise_nonneg'
  ) THEN
    ALTER TABLE payments
      ADD CONSTRAINT chk_payments_amount_paise_nonneg
      CHECK (amount_paise IS NULL OR amount_paise >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_refunded_paise_nonneg'
  ) THEN
    ALTER TABLE payments
      ADD CONSTRAINT chk_payments_refunded_paise_nonneg
      CHECK (refunded_amount_paise >= 0);
  END IF;
END $$;

-- Unique indexes for Razorpay identifiers (partial so legacy/COD rows stay NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_order_id
  ON payments(razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_payment_id
  ON payments(razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_status ON payments(payment_status);
CREATE INDEX IF NOT EXISTS idx_payments_order_created ON payments(order_id, created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. WEBHOOK EVENT LOG TABLE (Idempotency & Audit Trail)
-- ─────────────────────────────────────────────────────────────────────────────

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

CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON payment_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_order ON payment_webhook_events(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_rzp_payment ON payment_webhook_events(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON payment_webhook_events(processing_status);

COMMIT;
