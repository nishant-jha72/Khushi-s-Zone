-- =============================================================================
-- Khushi's Zone — Optional Development Seed: Popular Creator Collections
-- =============================================================================
-- Populates product_creator_content for a few curated creator profiles so the
-- "Dresses from Popular Creators" storefront section has data to render.
-- Safe to run multiple times: existing creator/product pairings are skipped.
--
-- NOTE: This is optional demo content. Remove or replace it before production
-- launch with the creators and looks you actually want to feature.
-- =============================================================================

BEGIN;

INSERT INTO product_creator_content
  (item_id, creator_name, creator_handle, title, description, platform, sort_order)
SELECT v.item_id, v.creator_name, v.creator_handle, v.title, v.description, v.platform, v.sort_order
FROM (VALUES
  (2, 'Meera Kapoor', 'meerastyles', 'Evening Anarkali',
       'Hand-embroidered evening anarkali for festive celebrations.', 'Instagram', 0),
  (3, 'Meera Kapoor', 'meerastyles', 'Everyday Kurta',
       'Soft cotton everyday kurta with a clean, modern fit.', 'Instagram', 1),
  (2, 'Riya Sen', 'riyafits', 'Daytime Dulhan',
       'Soft cotton daily wear with modern tailoring.', 'Pinterest', 0),
  (6, 'Riya Sen', 'riyafits', 'Banarasi Celebration',
       'A rich Banarasi piece made for celebration and tea parties.', 'Pinterest', 1),
  (4, 'Neha Verma', 'nehastyles', 'Everyday Palazzo',
       'Relaxed linen palazzo for warm-weather days.', 'Instagram', 0)
) AS v(item_id, creator_name, creator_handle, title, description, platform, sort_order)
JOIN items i ON i.id = v.item_id
WHERE NOT EXISTS (
  SELECT 1
  FROM product_creator_content pcc
  WHERE pcc.item_id = v.item_id
    AND pcc.creator_name = v.creator_name
);

COMMIT;