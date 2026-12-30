-- Creator collections use opaque UUIDs. Product creator reels/notes are
-- linked to a stable creator row so URLs can never be sequential ids.

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

CREATE TABLE IF NOT EXISTS creators (
  id SERIAL PRIMARY KEY,
  uid UUID NOT NULL DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  handle VARCHAR(100),
  bio TEXT,
  avatar_url TEXT,
  platform VARCHAR(50),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT creators_uid_unique UNIQUE (uid)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_creators_handle_lower
  ON creators (LOWER(handle))
  WHERE handle IS NOT NULL AND handle <> '';

-- One row per creator identity (name + handle + platform).
CREATE UNIQUE INDEX IF NOT EXISTS idx_creators_identity
  ON creators (name, COALESCE(handle, ''), COALESCE(platform, ''));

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

ALTER TABLE product_creator_content
  ADD COLUMN IF NOT EXISTS creator_id INT REFERENCES creators(id) ON DELETE SET NULL;

UPDATE product_creator_content pcc
SET creator_id = c.id
FROM creators c
WHERE pcc.creator_id IS NULL
  AND pcc.creator_name = c.name
  AND pcc.creator_handle IS NOT DISTINCT FROM c.handle
  AND pcc.platform IS NOT DISTINCT FROM c.platform;

CREATE INDEX IF NOT EXISTS idx_creator_content_creator_active
  ON product_creator_content (creator_id, sort_order, id)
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