"use strict";

const express = require("express");
const { query, pool } = require("../config/db");
const { authenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const { upload, validateFileMagicBytes } = require("../middleware/upload.middleware");
const { uploadMedia } = require("../services/cloudinary.service");

const publicRouter = express.Router();
const adminRouter = express.Router();

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  await query(`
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
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_vertical_ads_active_order
      ON vertical_ads (is_active, sort_order, id);
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS vertical_ad_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      interval_ms INTEGER NOT NULL DEFAULT 5000 CHECK (interval_ms >= 1500 AND interval_ms <= 30000),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await query(`
    INSERT INTO vertical_ad_settings (id, interval_ms)
    VALUES (1, 5000)
    ON CONFLICT (id) DO NOTHING;
  `);
  schemaReady = true;
}

function isValidTargetUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Allow internal paths starting with single "/"
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidImageUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function mapSlide(row) {
  return {
    id: row.id,
    productId: row.product_id,
    targetUrl: row.target_url,
    imageUrl: row.image_url,
    imageAlt: row.image_alt || "",
    imageFit: row.image_fit === "contain" ? "contain" : "cover",
    title: row.title || "",
    price: parseFloat(row.price),
    compareAtPrice: row.compare_at_price !== null ? parseFloat(row.compare_at_price) : null,
    discountLabel: row.discount_label || null,
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getIntervalMs() {
  const res = await query("SELECT interval_ms FROM vertical_ad_settings WHERE id = 1");
  return res.rows[0] ? Number(res.rows[0].interval_ms) : 5000;
}

// ─── Public Storefront Route ─────────────────────────────────────────────────

/**
 * @route   GET /api/vertical-ads
 * @desc    Get active vertical advertisement slides sorted by sort_order
 * @access  Public
 */
publicRouter.get("/", async (req, res) => {
  try {
    await ensureSchema();
    const [slidesRes, intervalMs] = await Promise.all([
      query(
        `SELECT * FROM vertical_ads
         WHERE is_active = TRUE
         ORDER BY sort_order ASC, id ASC`
      ),
      getIntervalMs(),
    ]);

    return res.json({
      success: true,
      slides: slidesRes.rows.map(mapSlide),
      intervalMs,
    });
  } catch (error) {
    console.error("Error fetching vertical ads:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch vertical advertisements",
    });
  }
});

// ─── Admin Routes ────────────────────────────────────────────────────────────

adminRouter.use(authenticateToken, requireAdmin);

/**
 * @route   GET /api/admin/vertical-ads
 * @desc    Get all vertical ads (active & inactive) and settings
 * @access  Admin
 */
adminRouter.get("/", async (req, res) => {
  try {
    await ensureSchema();
    const [slidesRes, intervalMs] = await Promise.all([
      query("SELECT * FROM vertical_ads ORDER BY sort_order ASC, id ASC"),
      getIntervalMs(),
    ]);

    return res.json({
      success: true,
      slides: slidesRes.rows.map(mapSlide),
      intervalMs,
    });
  } catch (error) {
    console.error("Error fetching admin vertical ads:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch vertical advertisements",
    });
  }
});

/**
 * @route   POST /api/admin/vertical-ads/upload-image
 * @desc    Upload a single image to Cloudinary using the existing upload pipeline
 * @access  Admin
 */
adminRouter.post(
  "/upload-image",
  upload.single("image"),
  validateFileMagicBytes,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please select an image file to upload.",
        });
      }
      if (!req.file.mimetype.startsWith("image/")) {
        return res.status(400).json({
          success: false,
          message: "Only image files are supported for vertical ad slides.",
        });
      }

      const result = await uploadMedia(req.file, "vertical-ads");
      return res.status(201).json({
        success: true,
        imageUrl: result.secureUrl,
        publicId: result.publicId,
      });
    } catch (error) {
      console.error("Error uploading vertical ad image:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to upload image.",
      });
    }
  }
);

/**
 * @route   PUT /api/admin/vertical-ads/settings
 * @desc    Update auto-advance interval in milliseconds
 * @access  Admin
 */
adminRouter.put("/settings", async (req, res) => {
  try {
    await ensureSchema();
    const intervalMs = parseInt(req.body.intervalMs, 10);
    if (isNaN(intervalMs) || intervalMs < 1500 || intervalMs > 30000) {
      return res.status(400).json({
        success: false,
        message: "Transition interval must be between 1500ms (1.5s) and 30000ms (30s).",
      });
    }

    await query(
      `INSERT INTO vertical_ad_settings (id, interval_ms, updated_at)
       VALUES (1, $1, CURRENT_TIMESTAMP)
       ON CONFLICT (id)
       DO UPDATE SET interval_ms = EXCLUDED.interval_ms, updated_at = CURRENT_TIMESTAMP`,
      [intervalMs]
    );

    return res.json({
      success: true,
      message: "Slide transition interval updated.",
      intervalMs,
    });
  } catch (error) {
    console.error("Error updating vertical ad settings:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update settings",
    });
  }
});

/**
 * @route   PATCH /api/admin/vertical-ads/reorder
 * @desc    Reorder slides by ordered array of IDs
 * @access  Admin
 */
adminRouter.patch("/reorder", async (req, res) => {
  const client = await pool.connect();
  try {
    await ensureSchema();
    const { orderedIds } = req.body;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "orderedIds must be a non-empty array of slide IDs.",
      });
    }

    const ids = orderedIds.map((id) => parseInt(id, 10));
    if (ids.some((id) => isNaN(id))) {
      return res.status(400).json({
        success: false,
        message: "All orderedIds must be valid integers.",
      });
    }

    await client.query("BEGIN");
    for (let i = 0; i < ids.length; i++) {
      await client.query(
        "UPDATE vertical_ads SET sort_order = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
        [i, ids[i]]
      );
    }
    await client.query("COMMIT");

    const updatedRes = await query("SELECT * FROM vertical_ads ORDER BY sort_order ASC, id ASC");
    return res.json({
      success: true,
      message: "Slide order updated.",
      slides: updatedRes.rows.map(mapSlide),
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Error reordering vertical ads:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to reorder slides",
    });
  } finally {
    client.release();
  }
});

/**
 * @route   POST /api/admin/vertical-ads
 * @desc    Create a new vertical ad slide
 * @access  Admin
 */
adminRouter.post("/", async (req, res) => {
  try {
    await ensureSchema();
    const {
      productId,
      targetUrl,
      imageUrl,
      imageAlt,
      imageFit,
      title,
      price,
      compareAtPrice,
      discountLabel,
      isActive,
      sortOrder,
    } = req.body;

    if (!isValidTargetUrl(targetUrl)) {
      return res.status(400).json({
        success: false,
        message: "targetUrl must be an internal path starting with '/' or a valid HTTPS URL.",
      });
    }
    if (!isValidImageUrl(imageUrl)) {
      return res.status(400).json({
        success: false,
        message: "A valid imageUrl is required.",
      });
    }

    const parsedPrice = parseFloat(price);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({
        success: false,
        message: "price must be a non-negative number.",
      });
    }

    let parsedCompareAt = null;
    if (compareAtPrice !== undefined && compareAtPrice !== null && compareAtPrice !== "") {
      parsedCompareAt = parseFloat(compareAtPrice);
      if (isNaN(parsedCompareAt) || parsedCompareAt < 0) {
        return res.status(400).json({
          success: false,
          message: "compareAtPrice must be a non-negative number if provided.",
        });
      }
    }

    const fit = imageFit === "contain" ? "contain" : "cover";
    const parsedProductId =
      productId !== undefined && productId !== null && productId !== ""
        ? parseInt(productId, 10)
        : null;

    let order = sortOrder !== undefined ? parseInt(sortOrder, 10) : NaN;
    if (isNaN(order)) {
      const maxRes = await query("SELECT COALESCE(MAX(sort_order), -1)::int AS max_order FROM vertical_ads");
      order = (maxRes.rows[0]?.max_order ?? -1) + 1;
    }

    const insertRes = await query(
      `INSERT INTO vertical_ads (
        product_id, target_url, image_url, image_alt, image_fit,
        title, price, compare_at_price, discount_label, is_active, sort_order
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        parsedProductId && !isNaN(parsedProductId) ? parsedProductId : null,
        targetUrl.trim(),
        imageUrl.trim(),
        (imageAlt || title || "").trim(),
        fit,
        title ? title.trim().slice(0, 160) : null,
        parsedPrice,
        parsedCompareAt,
        discountLabel ? discountLabel.trim().slice(0, 64) : null,
        isActive !== undefined ? Boolean(isActive) : true,
        order,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Vertical ad slide created successfully.",
      slide: mapSlide(insertRes.rows[0]),
    });
  } catch (error) {
    console.error("Error creating vertical ad:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create vertical ad slide",
    });
  }
});

/**
 * @route   PUT /api/admin/vertical-ads/:id
 * @desc    Update an existing vertical ad slide
 * @access  Admin
 */
adminRouter.put("/:id", async (req, res) => {
  try {
    await ensureSchema();
    const slideId = parseInt(req.params.id, 10);
    if (isNaN(slideId)) {
      return res.status(400).json({ success: false, message: "Invalid slide ID" });
    }

    const existingRes = await query("SELECT * FROM vertical_ads WHERE id = $1", [slideId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Slide not found" });
    }
    const existing = existingRes.rows[0];

    const {
      productId,
      targetUrl,
      imageUrl,
      imageAlt,
      imageFit,
      title,
      price,
      compareAtPrice,
      discountLabel,
      isActive,
      sortOrder,
    } = req.body;

    const nextTargetUrl = targetUrl !== undefined ? targetUrl : existing.target_url;
    if (!isValidTargetUrl(nextTargetUrl)) {
      return res.status(400).json({
        success: false,
        message: "targetUrl must be an internal path starting with '/' or a valid HTTPS URL.",
      });
    }

    const nextImageUrl = imageUrl !== undefined ? imageUrl : existing.image_url;
    if (!isValidImageUrl(nextImageUrl)) {
      return res.status(400).json({
        success: false,
        message: "A valid imageUrl is required.",
      });
    }

    const nextPrice = price !== undefined ? parseFloat(price) : parseFloat(existing.price);
    if (isNaN(nextPrice) || nextPrice < 0) {
      return res.status(400).json({
        success: false,
        message: "price must be a non-negative number.",
      });
    }

    let nextCompareAt = existing.compare_at_price;
    if (compareAtPrice !== undefined) {
      if (compareAtPrice === null || compareAtPrice === "") {
        nextCompareAt = null;
      } else {
        nextCompareAt = parseFloat(compareAtPrice);
        if (isNaN(nextCompareAt) || nextCompareAt < 0) {
          return res.status(400).json({
            success: false,
            message: "compareAtPrice must be a non-negative number if provided.",
          });
        }
      }
    }

    const nextFit =
      imageFit !== undefined
        ? imageFit === "contain"
          ? "contain"
          : "cover"
        : existing.image_fit;

    let nextProductId = existing.product_id;
    if (productId !== undefined) {
      if (productId === null || productId === "") nextProductId = null;
      else {
        const parsed = parseInt(productId, 10);
        nextProductId = isNaN(parsed) ? null : parsed;
      }
    }

    const nextSortOrder =
      sortOrder !== undefined && !isNaN(parseInt(sortOrder, 10))
        ? parseInt(sortOrder, 10)
        : existing.sort_order;

    const updateRes = await query(
      `UPDATE vertical_ads
       SET product_id = $1,
           target_url = $2,
           image_url = $3,
           image_alt = $4,
           image_fit = $5,
           title = $6,
           price = $7,
           compare_at_price = $8,
           discount_label = $9,
           is_active = $10,
           sort_order = $11,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $12
       RETURNING *`,
      [
        nextProductId,
        nextTargetUrl.trim(),
        nextImageUrl.trim(),
        imageAlt !== undefined ? imageAlt.trim() : existing.image_alt,
        nextFit,
        title !== undefined ? (title ? title.trim().slice(0, 160) : null) : existing.title,
        nextPrice,
        nextCompareAt,
        discountLabel !== undefined
          ? discountLabel
            ? discountLabel.trim().slice(0, 64)
            : null
          : existing.discount_label,
        isActive !== undefined ? Boolean(isActive) : existing.is_active,
        nextSortOrder,
        slideId,
      ]
    );

    return res.json({
      success: true,
      message: "Vertical ad slide updated successfully.",
      slide: mapSlide(updateRes.rows[0]),
    });
  } catch (error) {
    console.error("Error updating vertical ad:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update vertical ad slide",
    });
  }
});

/**
 * @route   PATCH /api/admin/vertical-ads/:id/status
 * @desc    Toggle active state for a slide
 * @access  Admin
 */
adminRouter.patch("/:id/status", async (req, res) => {
  try {
    await ensureSchema();
    const slideId = parseInt(req.params.id, 10);
    const { isActive } = req.body;
    if (isNaN(slideId)) {
      return res.status(400).json({ success: false, message: "Invalid slide ID" });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ success: false, message: "isActive boolean is required." });
    }

    const updateRes = await query(
      `UPDATE vertical_ads
       SET is_active = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [isActive, slideId]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Slide not found" });
    }

    return res.json({
      success: true,
      message: `Slide ${isActive ? "activated" : "deactivated"}.`,
      slide: mapSlide(updateRes.rows[0]),
    });
  } catch (error) {
    console.error("Error toggling vertical ad status:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update slide status",
    });
  }
});

/**
 * @route   DELETE /api/admin/vertical-ads/:id
 * @desc    Delete a vertical ad slide
 * @access  Admin
 */
adminRouter.delete("/:id", async (req, res) => {
  try {
    await ensureSchema();
    const slideId = parseInt(req.params.id, 10);
    if (isNaN(slideId)) {
      return res.status(400).json({ success: false, message: "Invalid slide ID" });
    }

    const deleteRes = await query("DELETE FROM vertical_ads WHERE id = $1 RETURNING id", [slideId]);
    if (deleteRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Slide not found" });
    }

    return res.json({
      success: true,
      message: "Vertical ad slide deleted.",
    });
  } catch (error) {
    console.error("Error deleting vertical ad:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete vertical ad slide",
    });
  }
});

module.exports = { publicRouter, adminRouter };
