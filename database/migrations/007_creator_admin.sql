-- Admin management for creator collections: display ordering and one link
-- per creator/product pair.

ALTER TABLE creators
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_creators_sort_order
  ON creators (sort_order, name);

DELETE FROM product_creator_content a
USING product_creator_content b
WHERE a.creator_id = b.creator_id
  AND a.item_id = b.item_id
  AND a.id > b.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_content_creator_item
  ON product_creator_content (creator_id, item_id);