-- Public product routes use a random UID. Internal numeric ids stay for
-- orders, cart, and wishlist foreign keys.
-- Creator reels and notes live in product_creator_content, keyed by both.

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

ALTER TABLE items
  ADD COLUMN IF NOT EXISTS uid UUID;

UPDATE items
SET uid = gen_random_uuid()
WHERE uid IS NULL;

ALTER TABLE items
  ALTER COLUMN uid SET DEFAULT gen_random_uuid();

ALTER TABLE items
  ALTER COLUMN uid SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_items_uid ON items (uid);

CREATE TABLE IF NOT EXISTS product_creator_content (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  product_uid UUID NOT NULL,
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

CREATE INDEX IF NOT EXISTS idx_creator_content_item_active
  ON product_creator_content (item_id, sort_order, id)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_creator_content_uid_active
  ON product_creator_content (product_uid)
  WHERE is_active = TRUE;

CREATE OR REPLACE FUNCTION fill_creator_product_uid()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.item_id IS NOT NULL AND NEW.product_uid IS NULL THEN
    SELECT uid INTO NEW.product_uid FROM items WHERE id = NEW.item_id;
  ELSIF NEW.product_uid IS NOT NULL AND NEW.item_id IS NULL THEN
    SELECT id INTO NEW.item_id FROM items WHERE uid = NEW.product_uid;
  END IF;

  IF NEW.item_id IS NULL OR NEW.product_uid IS NULL THEN
    RAISE EXCEPTION 'Creator content must reference an existing product';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fill_creator_product_uid ON product_creator_content;

CREATE TRIGGER trg_fill_creator_product_uid
  BEFORE INSERT OR UPDATE OF item_id, product_uid
  ON product_creator_content
  FOR EACH ROW
  EXECUTE PROCEDURE fill_creator_product_uid();
