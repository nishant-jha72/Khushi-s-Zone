"use strict";

const { pool, query } = require("../config/db");

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CREATOR_SELECT = `
  SELECT
    c.id,
    c.uid,
    c.name,
    c.handle,
    c.bio,
    c.avatar_url,
    c.platform,
    c.is_active,
    c.sort_order,
    c.created_at,
    c.updated_at,
    COUNT(DISTINCT CASE
      WHEN pcc.is_active AND i.is_active AND cat.slug = 'dresses' THEN i.id
    END)::int AS active_dress_count,
    COUNT(DISTINCT CASE WHEN pcc.is_active THEN i.id END)::int AS assigned_count
  FROM creators c
  LEFT JOIN product_creator_content pcc
    ON pcc.creator_id = c.id
  LEFT JOIN items i
    ON i.id = pcc.item_id
  LEFT JOIN categories cat
    ON i.category_id = cat.id
`;

function isCreatorUid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

function normalizeUidList(value) {
  if (!Array.isArray(value)) return null;
  const uids = value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
  if (uids.some((uid) => !UUID_PATTERN.test(uid))) return null;
  return [...new Set(uids)];
}

function serializeAdminCreator(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    uid: row.uid,
    name: row.name,
    handle: row.handle || null,
    bio: row.bio || null,
    avatarUrl: row.avatar_url || null,
    platform: row.platform || null,
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
    dressCount: Number(row.active_dress_count || 0),
    assignedCount: Number(row.assigned_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getAdminCreatorByUid(uid) {
  if (!isCreatorUid(uid)) return null;
  const result = await query(
    `${CREATOR_SELECT}
     WHERE c.uid = $1::uuid
     GROUP BY c.id`,
    [uid.trim()],
  );
  return serializeAdminCreator(result.rows[0] || null);
}

async function listAdminCreators({ page, limit, q, status }) {
  const conditions = [];
  const params = [];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(c.name ILIKE $${params.length} OR c.handle ILIKE $${params.length} OR c.bio ILIKE $${params.length})`,
    );
  }

  if (status === "active") {
    conditions.push("c.is_active = TRUE");
  } else if (status === "hidden") {
    conditions.push("c.is_active = FALSE");
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const countResult = await query(
    `SELECT COUNT(*)::int AS total FROM creators c ${where}`,
    params,
  );

  const dataParams = [...params, limit, (page - 1) * limit];
  const result = await query(
    `${CREATOR_SELECT}
     ${where}
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.name ASC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );

  const total = countResult.rows[0]?.total ?? 0;
  return {
    creators: result.rows.map(serializeAdminCreator),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page < Math.ceil(total / limit),
      hasPreviousPage: page > 1,
    },
  };
}

async function createAdminCreator(data) {
  const handle = data.handle === "" ? null : data.handle;
  const platform = data.platform === "" ? null : data.platform;

  const duplicate = await query(
    `SELECT id FROM creators
     WHERE ($1::text IS NOT NULL AND LOWER(handle) = LOWER($1))
        OR (name = $2
            AND COALESCE(handle, '') = COALESCE($3, '')
            AND COALESCE(platform, '') = COALESCE($4, ''))
     LIMIT 1`,
    [handle, data.name, handle, platform],
  );

  if (duplicate.rows.length > 0) {
    const error = new Error(
      "A creator with this name, handle, and platform already exists.",
    );
    error.status = 409;
    throw error;
  }

  const result = await query(
    `INSERT INTO creators
       (name, handle, bio, avatar_url, platform, is_active, sort_order)
     VALUES (
       $1, $2, $3, $4, $5, $6,
       COALESCE($7::int, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM creators))
     )
     RETURNING uid`,
    [
      data.name,
      handle,
      data.bio || null,
      data.avatarUrl || null,
      platform,
      data.isActive,
      data.sortOrder ?? null,
    ],
  );

  return getAdminCreatorByUid(result.rows[0].uid);
}

async function updateAdminCreator(uid, data) {
  const existing = await getAdminCreatorByUid(uid);
  if (!existing) return null;

  const handle = data.handle === "" ? null : data.handle;
  const platform = data.platform === "" ? null : data.platform;

  const duplicate = await query(
    `SELECT id FROM creators
     WHERE id <> $1
       AND (
         ($2::text IS NOT NULL AND LOWER(handle) = LOWER($2))
         OR (name = $3
             AND COALESCE(handle, '') = COALESCE($4, '')
             AND COALESCE(platform, '') = COALESCE($5, ''))
       )
     LIMIT 1`,
    [existing.id, handle, data.name, handle, platform],
  );

  if (duplicate.rows.length > 0) {
    const error = new Error(
      "A creator with this name, handle, and platform already exists.",
    );
    error.status = 409;
    throw error;
  }

  const result = await query(
    `UPDATE creators
     SET name = $1,
         handle = $2,
         bio = $3,
         avatar_url = $4,
         platform = $5,
         is_active = $6,
         sort_order = CASE
           WHEN $7::int IS NULL THEN sort_order
           ELSE $7::int
         END,
         updated_at = CURRENT_TIMESTAMP
     WHERE uid = $8
     RETURNING uid`,
    [
      data.name,
      handle,
      data.bio || null,
      data.avatarUrl || null,
      platform,
      data.isActive,
      data.sortOrder === undefined ? null : data.sortOrder,
      uid,
    ],
  );

  if (result.rows.length === 0) return null;
  return getAdminCreatorByUid(uid);
}

async function setAdminCreatorStatus(uid, isActive) {
  const result = await query(
    `UPDATE creators
     SET is_active = $1, updated_at = CURRENT_TIMESTAMP
     WHERE uid = $2
     RETURNING uid`,
    [isActive, uid],
  );

  if (result.rows.length === 0) return null;
  return getAdminCreatorByUid(uid);
}

async function deleteAdminCreator(uid) {
  if (!isCreatorUid(uid)) return { deleted: false, reason: "not_found" };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const found = await client.query(
      "SELECT id FROM creators WHERE uid = $1::uuid FOR UPDATE",
      [uid],
    );

    if (found.rows.length === 0) {
      await client.query("ROLLBACK");
      return { deleted: false, reason: "not_found" };
    }

    const unlinked = await client.query(
      `UPDATE product_creator_content
       SET creator_id = NULL
       WHERE creator_id = $1
       RETURNING id`,
      [found.rows[0].id],
    );

    await client.query("DELETE FROM creators WHERE id = $1", [
      found.rows[0].id,
    ]);
    await client.query("COMMIT");

    return {
      deleted: true,
      unlinkedCount: unlinked.rowCount,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function listAdminCreatorDresses(uid, { page, limit }) {
  const creator = await getAdminCreatorByUid(uid);
  if (!creator) return null;

  const countResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM product_creator_content pcc
     JOIN items i ON i.id = pcc.item_id
     WHERE pcc.creator_id = (SELECT id FROM creators WHERE uid = $1::uuid)`,
    [uid],
  );

  const result = await query(
    `SELECT
       i.id AS item_id,
       i.uid,
       i.name,
       i.price,
       i.original_price,
       i.image_url,
       i.is_active AS item_is_active,
       i.sku,
       i.brand,
       cat.name AS category_name,
       cat.slug AS category_slug,
       pcc.is_active AS link_is_active,
       pcc.sort_order
     FROM product_creator_content pcc
     JOIN items i ON i.id = pcc.item_id
     LEFT JOIN categories cat ON i.category_id = cat.id
     WHERE pcc.creator_id = (SELECT id FROM creators WHERE uid = $1::uuid)
     ORDER BY pcc.is_active DESC, pcc.sort_order ASC, i.id ASC
     LIMIT $2 OFFSET $3`,
    [uid, limit, (page - 1) * limit],
  );

  const total = countResult.rows[0]?.total ?? 0;
  return {
    creator,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page < Math.ceil(total / limit),
      hasPreviousPage: page > 1,
    },
    products: result.rows.map((row) => ({
      uid: row.uid,
      itemId: String(row.item_id),
      name: row.name,
      price: parseFloat(row.price),
      originalPrice: row.original_price
        ? parseFloat(row.original_price)
        : null,
      imageUrl: row.image_url || null,
      isActive: Boolean(row.item_is_active),
      linkActive: Boolean(row.link_is_active),
      categoryName: row.category_name,
      categorySlug: row.category_slug,
      sku: row.sku,
      brand: row.brand,
    })),
  };
}

async function listAssignableCreatorDresses(uid, { q, page, limit }) {
  const creator = await getAdminCreatorByUid(uid);
  if (!creator) return null;

  const conditions = [
    "c.uid = $1::uuid",
    "i.is_active = TRUE",
    "cat.slug = 'dresses'",
    `NOT EXISTS (
      SELECT 1
      FROM product_creator_content existing
      WHERE existing.item_id = i.id
        AND existing.creator_id = c.id
    )`,
  ];
  const params = [uid];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(i.name ILIKE $${params.length} OR i.sku ILIKE $${params.length}
        OR i.brand ILIKE $${params.length} OR i.brand_name ILIKE $${params.length})`,
    );
  }

  const where = `WHERE ${conditions.join(" AND ")}`;
  const countResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM creators c
     JOIN items i ON i.is_active = TRUE
     LEFT JOIN categories cat ON i.category_id = cat.id
     ${where}`,
    params,
  );

  const dataParams = [...params, limit, (page - 1) * limit];
  const result = await query(
    `SELECT
       i.id AS item_id,
       i.uid,
       i.name,
       i.price,
       i.original_price,
       i.image_url,
       i.sku,
       i.brand,
       i.brand_name,
       cat.name AS category_name,
       cat.slug AS category_slug
     FROM creators c
     JOIN items i ON i.is_active = TRUE
     LEFT JOIN categories cat ON i.category_id = cat.id
     ${where}
     ORDER BY i.name ASC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );

  const total = countResult.rows[0]?.total ?? 0;
  return {
    creator,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page < Math.ceil(total / limit),
      hasPreviousPage: page > 1,
    },
    products: result.rows.map((row) => ({
      uid: row.uid,
      itemId: String(row.item_id),
      name: row.name,
      price: parseFloat(row.price),
      originalPrice: row.original_price
        ? parseFloat(row.original_price)
        : null,
      imageUrl: row.image_url || null,
      sku: row.sku,
      brand: row.brand,
      brandName: row.brand_name,
      categoryName: row.category_name,
      categorySlug: row.category_slug,
    })),
  };
}

async function assignCreatorDresses(uid, itemUids) {
  const creator = await getAdminCreatorByUid(uid);
  if (!creator) {
    return { success: false, status: 404, message: "Creator not found." };
  }

  const uids = normalizeUidList(itemUids);
  if (!uids || uids.length === 0) {
    return {
      success: false,
      status: 400,
      message: "Select at least one dress to assign.",
    };
  }

  if (uids.length > 100) {
    return {
      success: false,
      status: 400,
      message: "You can assign up to 100 dresses at a time.",
    };
  }

  const valid = await query(
    `SELECT i.uid
     FROM items i
     JOIN categories cat ON cat.id = i.category_id
     WHERE i.uid = ANY($1::uuid[])
       AND i.is_active = TRUE
       AND cat.slug = 'dresses'`,
    [uids],
  );

  if (valid.rows.length !== uids.length) {
    return {
      success: false,
      status: 400,
      message:
        "One or more selected dresses are unavailable or are not in the Dresses category.",
    };
  }

  const result = await query(
    `WITH selected AS (
       SELECT item_uid, ord
       FROM unnest($2::uuid[]) WITH ORDINALITY AS t(item_uid, ord)
     ),
     base AS (
       SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_sort
       FROM product_creator_content
       WHERE creator_id = (SELECT id FROM creators WHERE uid = $1::uuid)
     )
     INSERT INTO product_creator_content
       (item_id, product_uid, creator_id, creator_name, creator_handle,
        platform, title, description, sort_order, is_active)
     SELECT
       i.id,
       i.uid,
       c.id,
       c.name,
       c.handle,
       c.platform,
       i.name,
       i.description,
       b.next_sort + (s.ord - 1),
       TRUE
     FROM selected s
     JOIN items i ON i.uid = s.item_uid AND i.is_active = TRUE
     JOIN categories cat ON cat.id = i.category_id AND cat.slug = 'dresses'
     JOIN creators c ON c.uid = $1::uuid
     CROSS JOIN base b
     WHERE NOT EXISTS (
       SELECT 1
       FROM product_creator_content existing
       WHERE existing.item_id = i.id
         AND existing.creator_id = c.id
     )
     ORDER BY s.ord
     ON CONFLICT (creator_id, item_id) DO NOTHING`,
    [uid, uids],
  );

  const totalResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM product_creator_content pcc
     JOIN items i ON i.id = pcc.item_id
     JOIN categories cat ON cat.id = i.category_id
     WHERE pcc.creator_id = (SELECT id FROM creators WHERE uid = $1::uuid)
       AND pcc.is_active = TRUE
       AND i.is_active = TRUE
       AND cat.slug = 'dresses'`,
    [uid],
  );

  return {
    success: true,
    added: result.rowCount,
    total: totalResult.rows[0]?.total ?? 0,
  };
}

async function removeCreatorDress(uid, itemUid) {
  const creator = await getAdminCreatorByUid(uid);
  if (!creator) {
    return { success: false, status: 404, message: "Creator not found." };
  }

  if (!UUID_PATTERN.test(itemUid)) {
    return {
      success: false,
      status: 400,
      message: "A valid dress identifier is required.",
    };
  }

  const item = await query("SELECT id FROM items WHERE uid = $1::uuid", [
    itemUid,
  ]);
  if (item.rows.length === 0) {
    return { success: false, status: 404, message: "Dress not found." };
  }

  const removed = await query(
    `DELETE FROM product_creator_content pcc
     USING items i
     WHERE pcc.item_id = i.id
       AND i.uid = $1::uuid
       AND pcc.creator_id = (SELECT id FROM creators WHERE uid = $2::uuid)
     RETURNING pcc.id`,
    [itemUid, uid],
  );

  if (removed.rows.length === 0) {
    return {
      success: false,
      status: 404,
      message: "This dress is not assigned to the selected creator.",
    };
  }

  const totalResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM product_creator_content pcc
     JOIN items i ON i.id = pcc.item_id
     JOIN categories cat ON cat.id = i.category_id
     WHERE pcc.creator_id = (SELECT id FROM creators WHERE uid = $1::uuid)
       AND pcc.is_active = TRUE
       AND i.is_active = TRUE
       AND cat.slug = 'dresses'`,
    [uid],
  );

  return {
    success: true,
    remaining: totalResult.rows[0]?.total ?? 0,
  };
}

module.exports = {
  listAdminCreators,
  getAdminCreatorByUid,
  createAdminCreator,
  updateAdminCreator,
  setAdminCreatorStatus,
  deleteAdminCreator,
  listAdminCreatorDresses,
  listAssignableCreatorDresses,
  assignCreatorDresses,
  removeCreatorDress,
};