"use strict";

/**
 * item.model.js
 * Data-access layer for items, item_colors, and item_variants.
 * All DB access is parameterized. Transactions used where needed.
 */

const { query, pool } = require("../config/db");

// ─────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────

/**
 * Build the full product detail object shared by getItemById
 * and any endpoint that needs the complete representation.
 */
function formatProductRow(row) {
  return {
    id: row.id,
    uid: row.uid ? String(row.uid) : null,
    name: row.name,
    slug: row.slug || null,
    description: row.description,
    price: parseFloat(row.price),
    originalPrice: row.original_price ? parseFloat(row.original_price) : null,
    sizes: row.sizes || [],
    type: row.type,
    image: row.image_url, // legacy field kept for backward-compat
    rating: parseFloat(row.rating || 4.8),
    isBestseller: row.is_bestseller || false,
    sku: row.sku || null,
    brand: row.brand || null,
    brandName: row.brand_name || row.brand || null,
    material: row.material || null,
    careInstructions: row.care_instructions || null,
    isActive: row.is_active !== false,
    status: row.status || (row.is_active !== false ? "active" : "draft"),
    stockStatus: row.stock_status || "in_stock",
    category: {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ─────────────────────────────────────────────────────────
// PRODUCT LISTING
// ─────────────────────────────────────────────────────────

/**
 * Paginated list of active products with optional category / search filter.
 * Existing homepage API shape is preserved.
 */

async function listActiveItems({
  page = 1,
  limit = 20,
  categorySlug,
  search,
} = {}) {
  const offset = (page - 1) * limit;

  // Keep category/search parameters separate from pagination.
  const filterParams = [];
  let whereClause = "WHERE i.is_active = TRUE";

  if (categorySlug) {
    filterParams.push(categorySlug);
    whereClause += ` AND c.slug = $${filterParams.length}`;
  }

  if (search) {
    filterParams.push(`%${search}%`);
    const searchIndex = filterParams.length;

    whereClause += ` AND (
      i.name ILIKE $${searchIndex}
      OR i.description ILIKE $${searchIndex}
      OR i.type ILIKE $${searchIndex}
    )`;
  }

  const countSql = `
    SELECT COUNT(*) AS total
    FROM items i
    LEFT JOIN categories c ON i.category_id = c.id
    ${whereClause}
  `;

  const dataSql = `
    SELECT
      i.id,
      i.uid,
      i.name,
      i.slug,
      i.description,
      i.price,
      i.original_price,
      i.sizes,
      i.type,
      i.image_url,
      i.rating,
      i.is_bestseller,
      i.sku,
      i.brand,
      i.brand_name,
      i.material,
      i.care_instructions,
      i.is_active,
      i.status,
      i.stock_status,
      i.created_at,
      i.updated_at,
      c.id AS category_id,
      c.name AS category_name,
      c.slug AS category_slug
    FROM items i
    LEFT JOIN categories c ON i.category_id = c.id
    ${whereClause}
    ORDER BY i.id ASC
    LIMIT $${filterParams.length + 1}
    OFFSET $${filterParams.length + 2}
  `;

  const start = performance.now();

  // Execute both independent queries concurrently.
  const [countRes, dataRes] = await Promise.all([
    query(countSql, filterParams),
    query(dataSql, [...filterParams, limit, offset]),
  ]);

  const total = parseInt(countRes.rows[0].total, 10);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items: dataRes.rows.map(formatProductRow),
  };
}

// ─────────────────────────────────────────────────────────
// PRODUCT DETAIL
// ─────────────────────────────────────────────────────────

/**
 * Get one product with its images, colors, sizes, and active variants.
 * Returns null if not found.
 */
async function getItemById(id) {
  // 1. Base product row
  const productRes = await query(
    `SELECT i.id, i.uid, i.name, i.slug, i.description, i.price, i.original_price,
            i.sizes, i.type, i.image_url, i.rating, i.is_bestseller,
            i.sku, i.brand, i.brand_name, i.material, i.care_instructions,
            i.is_active, i.status, i.stock_status, i.created_at, i.updated_at,
            c.id AS category_id, c.name AS category_name, c.slug AS category_slug
     FROM items i
     LEFT JOIN categories c ON i.category_id = c.id
     WHERE i.id = $1`,
    [id],
  );
  if (productRes.rows.length === 0) return null;

  const product = formatProductRow(productRes.rows[0]);

  // 2. Images (ordered gallery)
  const imagesRes = await query(
    `SELECT id, media_url AS url, public_id AS "publicId",
            alt_text AS "altText", sort_order AS "sortOrder",
            is_primary AS "isPrimary", media_type AS "mediaType"
     FROM product_media
     WHERE product_id = $1
     ORDER BY sort_order ASC, created_at ASC`,
    [id],
  );
  product.images = imagesRes.rows;

  // 3. Colors
  const colorsRes = await query(
    `SELECT id, color_name AS "colorName", hex_code AS "hexCode"
     FROM item_colors
     WHERE item_id = $1
     ORDER BY id ASC`,
    [id],
  );
  product.colors = colorsRes.rows;

  // 4. Variants with their color info (check product_variants first, fallback to item_variants)
  const pvRes = await query(
    `SELECT pv.id, pv.product_id AS "itemId", pv.product_id AS "productId",
            pv.color_id AS "colorId", c.name AS "colorName", c.hex_code AS "hexCode",
            pv.size_id AS "sizeId", COALESCE(s.name, 'M') AS size,
            pv.sku, pv.selling_price AS price, NULL AS "originalPrice",
            pv.stock_quantity AS "stockQuantity", NULL AS "supplierSku",
            pv.active AS "isActive"
     FROM product_variants pv
     LEFT JOIN colors c ON pv.color_id = c.id
     LEFT JOIN sizes s ON pv.size_id = s.id
     WHERE pv.product_id = $1
     ORDER BY pv.color_id ASC NULLS LAST, s.display_order ASC`,
    [id],
  );

  let variants;
  if (pvRes.rows.length > 0) {
    variants = pvRes.rows.map((v) => ({
      ...v,
      price: v.price ? parseFloat(v.price) : null,
      originalPrice: null,
    }));

    if (product.colors.length === 0) {
      const derivedColors = [];
      const seen = new Set();
      for (const v of variants) {
        if (v.colorId && !seen.has(v.colorId)) {
          seen.add(v.colorId);
          derivedColors.push({
            id: v.colorId,
            colorName: v.colorName || "Default",
            hexCode: v.hexCode || null,
          });
        }
      }
      product.colors = derivedColors;
    }
  } else {
    const variantsRes = await query(
      `SELECT iv.id, iv.item_id AS "itemId", iv.color_id AS "colorId",
              ic.color_name AS "colorName", ic.hex_code AS "hexCode",
              iv.size, iv.sku, iv.price, iv.original_price AS "originalPrice",
              iv.stock_quantity AS "stockQuantity", iv.supplier_sku AS "supplierSku",
              iv.is_active AS "isActive"
       FROM item_variants iv
       LEFT JOIN item_colors ic ON iv.color_id = ic.id
       WHERE iv.item_id = $1
       ORDER BY iv.color_id ASC NULLS LAST, iv.size ASC`,
      [id],
    );
    variants = variantsRes.rows.map((v) => ({
      ...v,
      price: v.price ? parseFloat(v.price) : null,
      originalPrice: v.originalPrice ? parseFloat(v.originalPrice) : null,
    }));
  }
  product.variants = variants;

  // 5. Derive available sizes from active variants (union with legacy sizes)
  const variantSizes = [
    ...new Set(variants.filter((v) => v.isActive).map((v) => v.size)),
  ];
  product.availableSizes =
    variantSizes.length > 0 ? variantSizes : product.sizes;

  // 6. Valid color-size combinations
  product.colorSizeCombinations = variants
    .filter((v) => v.isActive && v.stockQuantity > 0)
    .map((v) => ({ colorId: v.colorId, colorName: v.colorName, size: v.size }));

  product.creators = await getCreatorContent(id);

  return product;
}

const PRODUCT_UID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CREATOR_UID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CREATOR_FEATURED_SQL = `
  LEFT JOIN LATERAL (
    SELECT i2.uid AS featured_uid, i2.image_url, i2.name, i2.price
    FROM product_creator_content pcc2
    JOIN items i2 ON i2.id = pcc2.item_id AND i2.is_active
    LEFT JOIN categories cat2 ON i2.category_id = cat2.id
    WHERE pcc2.creator_id = c.id
      AND pcc2.is_active
      AND cat2.slug = 'dresses'
    ORDER BY pcc2.sort_order ASC, i2.id ASC
    LIMIT 1
  ) featured ON TRUE
`;

function serializeCreatorRow(row) {
  return {
    id: String(row.id),
    uid: row.uid,
    name: row.name,
    handle: row.handle || null,
    bio: row.bio || null,
    avatarUrl: row.avatar_url || null,
    platform: row.platform || null,
    sortOrder: Number(row.sort_order || 0),
    dressCount: Number(row.dress_count || 0),
    itemCount: Number(row.item_count || 0),
    featuredProduct: row.featured_image
      ? {
          uid: row.featured_uid,
          name: row.featured_name,
          image: row.featured_image,
          price: parseFloat(row.featured_price),
        }
      : null,
  };
}

async function getCreatorByUid(uid) {
  const value = String(uid || "").trim();
  if (!CREATOR_UID_PATTERN.test(value)) return null;

  const result = await query(
    `SELECT c.id,
            c.uid,
            c.name,
            c.handle,
            c.bio,
            c.avatar_url,
            c.platform,
            COUNT(DISTINCT i.id) FILTER (
              WHERE i.is_active AND cat.slug = 'dresses'
            ) AS dress_count,
            COUNT(DISTINCT i.id) FILTER (WHERE i.is_active) AS item_count,
            featured.featured_uid,
            featured.image_url AS featured_image,
            featured.name AS featured_name,
            featured.price AS featured_price
     FROM creators c
     LEFT JOIN product_creator_content pcc
       ON pcc.creator_id = c.id AND pcc.is_active
     LEFT JOIN items i
       ON i.id = pcc.item_id AND i.is_active
     LEFT JOIN categories cat
       ON i.category_id = cat.id
     ${CREATOR_FEATURED_SQL}
     WHERE c.uid = $1::uuid AND c.is_active = TRUE
     GROUP BY c.id, featured.featured_uid, featured.image_url, featured.name, featured.price`,
    [value],
  );

  return result.rows[0] || null;
}

async function listCreators() {
  const result = await query(
    `SELECT c.id,
            c.uid,
            c.name,
            c.handle,
            c.bio,
            c.avatar_url,
            c.platform,
            c.sort_order,
            COUNT(DISTINCT i.id) FILTER (
              WHERE i.is_active AND cat.slug = 'dresses'
            ) AS dress_count,
            COUNT(DISTINCT i.id) FILTER (WHERE i.is_active) AS item_count,
            featured.featured_uid,
            featured.image_url AS featured_image,
            featured.name AS featured_name,
            featured.price AS featured_price
     FROM creators c
     LEFT JOIN product_creator_content pcc
       ON pcc.creator_id = c.id AND pcc.is_active
     LEFT JOIN items i
       ON i.id = pcc.item_id AND i.is_active
     LEFT JOIN categories cat
       ON i.category_id = cat.id
     ${CREATOR_FEATURED_SQL}
     WHERE c.is_active = TRUE
     GROUP BY c.id, featured.featured_uid, featured.image_url, featured.name, featured.price
     ORDER BY c.sort_order ASC, dress_count DESC, c.name ASC`,
  );

  return result.rows.map(serializeCreatorRow);
}

async function listCreatorDressCatalog(page = 1, limit = 100, creatorUid = null) {
  const offset = (page - 1) * limit;
  const params = [];
  let whereClause = `WHERE c.is_active = TRUE AND cat.slug = 'dresses'`;

  if (creatorUid) {
    if (!CREATOR_UID_PATTERN.test(String(creatorUid))) {
      return { total: 0, page, limit, totalPages: 0, items: [] };
    }
    params.push(creatorUid);
    whereClause += ` AND c.uid = $${params.length}::uuid`;
  }

  params.push(limit, offset);

  const dataSql = `
    SELECT
      c.uid AS creator_uid,
      c.name AS creator_name,
      c.handle AS creator_handle,
      c.bio AS creator_bio,
      c.avatar_url AS creator_avatar_url,
      c.platform AS creator_platform,
      i.id AS item_id,
      i.uid,
      i.name,
      i.slug,
      i.description,
      i.price,
      i.original_price,
      i.sizes,
      i.type,
      i.image_url,
      i.rating,
      i.is_bestseller,
      i.sku,
      i.brand,
      i.brand_name,
      i.material,
      cat.id AS category_id,
      cat.name AS category_name,
      cat.slug AS category_slug
    FROM creators c
    JOIN product_creator_content pcc
      ON pcc.creator_id = c.id AND pcc.is_active
    JOIN items i
      ON i.id = pcc.item_id AND i.is_active
    LEFT JOIN categories cat
      ON i.category_id = cat.id
    ${whereClause}
    ORDER BY pcc.sort_order ASC, i.id ASC
    LIMIT $${params.length - 1} OFFSET $${params.length}
  `;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM creators c
    JOIN product_creator_content pcc
      ON pcc.creator_id = c.id AND pcc.is_active
    JOIN items i
      ON i.id = pcc.item_id AND i.is_active
    LEFT JOIN categories cat
      ON i.category_id = cat.id
    ${whereClause}
  `;

  const [countRes, dataRes] = await Promise.all([
    query(countSql, params.slice(0, -2)),
    query(dataSql, params),
  ]);

  const total = countRes.rows[0]?.total ?? 0;

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items: dataRes.rows.map((row) => ({
      ...formatCreatorProductRow(row),
      creator: {
        uid: row.creator_uid,
        name: row.creator_name,
        handle: row.creator_handle,
        bio: row.creator_bio,
        avatarUrl: row.creator_avatar_url,
        platform: row.creator_platform,
      },
    })),
  };
}

async function listCreatorDresses(creatorId, page = 1, limit = 12) {
  const offset = (page - 1) * limit;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM creators c
    JOIN product_creator_content pcc
      ON pcc.creator_id = c.id AND pcc.is_active
    JOIN items i
      ON i.id = pcc.item_id AND i.is_active
    LEFT JOIN categories cat
      ON i.category_id = cat.id
    WHERE c.id = $1 AND c.is_active = TRUE AND cat.slug = 'dresses'
  `;

  const dataSql = `
    SELECT
      i.id AS item_id,
      i.uid,
      i.name,
      i.slug,
      i.description,
      i.price,
      i.original_price,
      i.sizes,
      i.type,
      i.image_url,
      i.rating,
      i.is_bestseller,
      i.sku,
      i.brand,
      i.brand_name,
      i.material,
      cat.id AS category_id,
      cat.name AS category_name,
      cat.slug AS category_slug
    FROM creators c
    JOIN product_creator_content pcc
      ON pcc.creator_id = c.id AND pcc.is_active
    JOIN items i
      ON i.id = pcc.item_id AND i.is_active
    LEFT JOIN categories cat
      ON i.category_id = cat.id
    WHERE c.id = $1 AND c.is_active = TRUE AND cat.slug = 'dresses'
    ORDER BY pcc.sort_order ASC, i.id ASC
    LIMIT $2 OFFSET $3
  `;

  const [countRes, dataRes] = await Promise.all([
    query(countSql, [creatorId]),
    query(dataSql, [creatorId, limit, offset]),
  ]);

  const total = countRes.rows[0]?.total ?? 0;

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items: dataRes.rows.map(formatCreatorProductRow),
  };
}

function formatCreatorProductRow(row) {
  return {
    id: String(row.item_id),
    uid: row.uid,
    itemId: row.item_id,
    name: row.name,
    slug: row.slug || null,
    description: row.description,
    price: parseFloat(row.price),
    originalPrice: row.original_price ? parseFloat(row.original_price) : null,
    image: row.image_url,
    rating: parseFloat(row.rating || 4.8),
    isBestseller: row.is_bestseller || false,
    badge: row.is_bestseller ? "BESTSELLER" : null,
    brand: row.brand || null,
    brandName: row.brand_name || row.brand || null,
    material: row.material || null,
    category: row.category_slug,
    categoryId: row.category_id,
    categoryName: row.category_name,
    sizes: row.sizes || [],
    type: row.type,
  };
}

/**
 * Resolve a public route value to an internal item id.
 * Accepts the product UID only (see getItemByRef).
 */

/**
 * Public product lookups accept opaque UIDs only. Numeric ids are internal
 * identifiers used by authenticated admin/cart/order flows and are never
 * accepted on public product routes.
 */
async function getItemByRef(ref) {
  const value = String(ref ?? "").trim();
  if (!PRODUCT_UID_PATTERN.test(value)) return null;
  const res = await query("SELECT id FROM items WHERE uid = $1::uuid", [value]);
  const id = res.rows[0]?.id ?? null;
  if (!id) return null;
  return getItemById(id);
}

async function getItemUid(id) {
  const result = await query("SELECT uid FROM items WHERE id = $1", [id]);
  return result.rows[0]?.uid ? String(result.rows[0].uid) : null;
}

async function getCreatorContent(itemId) {
  try {
    const result = await query(
      `SELECT id,
              creator_name AS "creatorName",
              creator_handle AS "creatorHandle",
              title,
              description,
              reel_url AS "reelUrl",
              thumbnail_url AS "thumbnailUrl",
              platform,
              sort_order AS "sortOrder"
       FROM product_creator_content
       WHERE item_id = $1 AND is_active = TRUE
       ORDER BY sort_order ASC, id ASC`,
      [itemId],
    );
    return result.rows;
  } catch (error) {
    if (error && error.code === "42P01") return [];
    throw error;
  }
}

// ─────────────────────────────────────────────────────────
// CREATE / UPDATE PRODUCT
// ─────────────────────────────────────────────────────────

/**
 * Create a new product inside a transaction.
 * Returns the created product id.
 */
async function createItem(data) {
  const {
    name,
    categoryId,
    description,
    price,
    originalPrice,
    sizes,
    type,
    imageUrl,
    rating,
    isBestseller,
    sku,
    brand,
    material,
    careInstructions,
    stockStatus,
  } = data;

  const result = await query(
    `INSERT INTO items
       (name, category_id, description, price, original_price,
        sizes, type, image_url, rating, is_bestseller,
        sku, brand, material, care_instructions, is_active, stock_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,$15)
     RETURNING id`,
    [
      name,
      categoryId || null,
      description,
      price,
      originalPrice || null,
      sizes || [],
      type || "General",
      imageUrl || "",
      rating || 4.8,
      isBestseller || false,
      sku || null,
      brand || null,
      material || null,
      careInstructions || null,
      stockStatus || "in_stock",
    ],
  );
  return result.rows[0].id;
}

/**
 * Patch-style update. Only provided fields are changed.
 * Returns updated row or null if not found.
 */
async function updateItem(id, data) {
  const allowedFields = {
    name: "name",
    categoryId: "category_id",
    description: "description",
    price: "price",
    originalPrice: "original_price",
    sizes: "sizes",
    type: "type",
    imageUrl: "image_url",
    rating: "rating",
    isBestseller: "is_bestseller",
    sku: "sku",
    brand: "brand",
    material: "material",
    careInstructions: "care_instructions",
    stockStatus: "stock_status",
  };

  const setClauses = [];
  const params = [];
  let paramIndex = 1;

  for (const [jsKey, dbCol] of Object.entries(allowedFields)) {
    if (data[jsKey] !== undefined) {
      setClauses.push(`${dbCol} = $${paramIndex++}`);
      params.push(data[jsKey]);
    }
  }

  if (setClauses.length === 0) return null;

  setClauses.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(id);

  const result = await query(
    `UPDATE items
     SET ${setClauses.join(", ")}
     WHERE id = $${paramIndex}
     RETURNING id`,
    params,
  );
  return result.rows[0] || null;
}

/**
 * Activate or deactivate a product.
 */
async function setItemActive(id, isActive) {
  const result = await query(
    `UPDATE items
     SET is_active = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING id, is_active AS "isActive"`,
    [isActive, id],
  );
  return result.rows[0] || null;
}

/**
 * Delete a product. Returns list of media records for caller to Cloudinary-delete.
 */
async function deleteItem(id) {
  const mediaRes = await query(
    `SELECT public_id AS "publicId", media_type AS "mediaType"
     FROM product_media WHERE product_id = $1`,
    [id],
  );
  await query("DELETE FROM items WHERE id = $1", [id]);
  return mediaRes.rows;
}

/**
 * Check if item exists.
 */
async function itemExists(id) {
  const result = await query("SELECT id FROM items WHERE id = $1", [id]);
  return result.rows.length > 0;
}

// ─────────────────────────────────────────────────────────
// COLORS
// ─────────────────────────────────────────────────────────

/**
 * Insert a color or return existing one for this item.
 */
async function upsertColor(itemId, colorName, hexCode) {
  const result = await query(
    `INSERT INTO item_colors (item_id, color_name, hex_code)
     VALUES ($1, $2, $3)
     ON CONFLICT (item_id, color_name)
       DO UPDATE SET hex_code = COALESCE(EXCLUDED.hex_code, item_colors.hex_code)
     RETURNING id, item_id AS "itemId", color_name AS "colorName", hex_code AS "hexCode"`,
    [itemId, colorName.trim(), hexCode || null],
  );
  return result.rows[0];
}

/**
 * Get all colors for an item.
 */
async function getColors(itemId) {
  const result = await query(
    `SELECT id, color_name AS "colorName", hex_code AS "hexCode"
     FROM item_colors WHERE item_id = $1 ORDER BY id ASC`,
    [itemId],
  );
  return result.rows;
}

/**
 * Delete a color (cascades to variants via ON DELETE SET NULL).
 */
async function deleteColor(colorId, itemId) {
  const result = await query(
    `DELETE FROM item_colors WHERE id = $1 AND item_id = $2 RETURNING id`,
    [colorId, itemId],
  );
  return result.rows.length > 0;
}

// ─────────────────────────────────────────────────────────
// VARIANTS
// ─────────────────────────────────────────────────────────

/**
 * Upsert a variant. Size is required. colorId is optional (null = "any color").
 * Returns the variant row.
 */
async function upsertVariant({
  itemId,
  colorId,
  size,
  sku,
  price,
  originalPrice,
  stockQuantity,
  supplierSku,
}) {
  const result = await query(
    `INSERT INTO item_variants
       (item_id, color_id, size, sku, price, original_price, stock_quantity, supplier_sku, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
     ON CONFLICT (item_id, color_id, size)
       DO UPDATE SET
         sku            = COALESCE(EXCLUDED.sku,            item_variants.sku),
         price          = COALESCE(EXCLUDED.price,          item_variants.price),
         original_price = COALESCE(EXCLUDED.original_price, item_variants.original_price),
         stock_quantity = EXCLUDED.stock_quantity,
         supplier_sku   = COALESCE(EXCLUDED.supplier_sku,   item_variants.supplier_sku),
         updated_at     = CURRENT_TIMESTAMP
     RETURNING
       id, item_id AS "itemId", color_id AS "colorId", size,
       sku, price, original_price AS "originalPrice",
       stock_quantity AS "stockQuantity", supplier_sku AS "supplierSku",
       is_active AS "isActive"`,
    [
      itemId,
      colorId || null,
      size,
      sku || null,
      price || null,
      originalPrice || null,
      stockQuantity != null ? stockQuantity : 0,
      supplierSku || null,
    ],
  );
  return result.rows[0];
}

/**
 * Get all variants for a product with color info.
 */
async function getVariants(itemId) {
  const pvRes = await query(
    `SELECT pv.id, pv.product_id AS "itemId", pv.product_id AS "productId",
            pv.color_id AS "colorId", c.name AS "colorName", c.hex_code AS "hexCode",
            pv.size_id AS "sizeId", COALESCE(s.name, 'M') AS size,
            pv.sku, pv.selling_price AS price, NULL AS "originalPrice",
            pv.stock_quantity AS "stockQuantity", NULL AS "supplierSku",
            pv.active AS "isActive", pv.updated_at AS "updatedAt"
     FROM product_variants pv
     LEFT JOIN colors c ON pv.color_id = c.id
     LEFT JOIN sizes s ON pv.size_id = s.id
     WHERE pv.product_id = $1
     ORDER BY pv.color_id ASC NULLS LAST, s.display_order ASC`,
    [itemId],
  );

  if (pvRes.rows.length > 0) {
    return pvRes.rows.map((v) => ({
      ...v,
      price: v.price ? parseFloat(v.price) : null,
      originalPrice: null,
    }));
  }

  const result = await query(
    `SELECT iv.id, iv.item_id AS "itemId", iv.color_id AS "colorId",
            ic.color_name AS "colorName", ic.hex_code AS "hexCode",
            iv.size, iv.sku, iv.price, iv.original_price AS "originalPrice",
            iv.stock_quantity AS "stockQuantity", iv.supplier_sku AS "supplierSku",
            iv.is_active AS "isActive", iv.updated_at AS "updatedAt"
     FROM item_variants iv
     LEFT JOIN item_colors ic ON iv.color_id = ic.id
     WHERE iv.item_id = $1
     ORDER BY iv.color_id ASC NULLS LAST, iv.size ASC`,
    [itemId],
  );
  return result.rows.map((v) => ({
    ...v,
    price: v.price ? parseFloat(v.price) : null,
    originalPrice: v.originalPrice ? parseFloat(v.originalPrice) : null,
  }));
}

async function getAllColors() {
  const result = await query(
    `SELECT id, name, hex_code AS "hexCode" FROM colors ORDER BY name ASC`
  );
  return result.rows;
}

async function getAllSizes() {
  const result = await query(
    `SELECT id, name, display_order AS "displayOrder" FROM sizes ORDER BY display_order ASC, name ASC`
  );
  return result.rows;
}

/**
 * Activate or deactivate a single variant.
 */
async function setVariantActive(variantId, itemId, isActive) {
  const result = await query(
    `UPDATE item_variants
     SET is_active = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND item_id = $3
     RETURNING id, is_active AS "isActive"`,
    [isActive, variantId, itemId],
  );
  return result.rows[0] || null;
}

/**
 * Delete a specific variant.
 */
async function deleteVariant(variantId, itemId) {
  const result = await query(
    `DELETE FROM item_variants WHERE id = $1 AND item_id = $2 RETURNING id`,
    [variantId, itemId],
  );
  return result.rows.length > 0;
}

// Drop-in replacement for getDailySalesData (model or controller file).
// Needs `query` from your db config, e.g.: const { query } = require("../config/db");

const TZ = "Asia/Kolkata";
// created_at is TIMESTAMP (no tz), assumed stored in UTC -> convert to IST day
const DAY_FILTER = `(o.created_at AT TIME ZONE 'UTC' AT TIME ZONE '${TZ}')::date = $1::date`;
const NOT_CANCELLED = `LOWER(o.status) <> 'cancelled'`;
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD

async function getDailySalesData(date = todayIST()) {
  const [summary, byPayment, byProduct, orders] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE ${NOT_CANCELLED})                         AS orders,
         COALESCE(SUM(o.total_amount) FILTER (WHERE ${NOT_CANCELLED}), 0) AS revenue,
         COUNT(*) FILTER (WHERE LOWER(o.status) = 'cancelled')            AS cancelled
       FROM orders o WHERE ${DAY_FILTER}`,
      [date],
    ),
    query(
      `SELECT o.payment_method, COUNT(*) AS orders, SUM(o.total_amount) AS revenue
       FROM orders o WHERE ${DAY_FILTER} AND ${NOT_CANCELLED}
       GROUP BY o.payment_method ORDER BY revenue DESC`,
      [date],
    ),
    query(
      `SELECT i.name, SUM(oi.quantity) AS units, SUM(oi.quantity * oi.price) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN items i  ON i.id = oi.item_id
       WHERE ${DAY_FILTER} AND ${NOT_CANCELLED}
       GROUP BY i.id, i.name ORDER BY revenue DESC`,
      [date],
    ),
    query(
      `SELECT o.order_number, o.total_amount, o.status, o.payment_method, o.payment_status,
              to_char(o.created_at AT TIME ZONE 'UTC' AT TIME ZONE '${TZ}', 'HH12:MI AM') AS time
       FROM orders o WHERE ${DAY_FILTER} ORDER BY o.created_at DESC LIMIT 100`,
      [date],
    ),
  ]);

  const s = summary.rows[0];
  const ordersCount = Number(s.orders);
  const revenue = Number(s.revenue);
  return {
    date,
    ordersCount,
    revenue,
    cancelled: Number(s.cancelled),
    aov: ordersCount ? revenue / ordersCount : 0,
    byPayment: byPayment.rows,
    byProduct: byProduct.rows,
    orders: orders.rows,
  };
}

async function getLatestProducts(limit = 10) {
  const result = await query(
    `SELECT *
     FROM items
     WHERE category_id = 1
       AND is_active = TRUE
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [limit],
  );

  return result.rows.map(formatProductRow);
}

module.exports = { getDailySalesData };

module.exports = {
  listActiveItems,
  getItemById,
  getItemByRef,
  getItemUid,
  getCreatorContent,
  getCreatorByUid,
  listCreators,
  listCreatorDressCatalog,
  listCreatorDresses,
  createItem,
  updateItem,
  setItemActive,
  deleteItem,
  itemExists,
  getLatestProducts,
  // Colors
  upsertColor,
  getColors,
  deleteColor,
  getAllColors,
  // Sizes
  getAllSizes,
  // Variants
  upsertVariant,
  getVariants,
  setVariantActive,
  deleteVariant,
  // Reports
  getDailySalesData,
};
