"use strict";

const express = require("express");
const { query } = require("../config/db");
const { authenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const { upload, validateFileMagicBytes } = require("../middleware/upload.middleware");
const { uploadMedia } = require("../services/cloudinary.service");

const router = express.Router();

let schemaReady = false;
async function ensureCategoryColumns() {
  if (schemaReady) return;
  await query("ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE");
  await query("ALTER TABLE categories ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0");
  schemaReady = true;
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function mapCategory(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description || "",
    imageUrl: row.image_url || "",
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    sortOrder: Number(row.sort_order || 0),
    productCount: Number(row.product_count || 0),
  };
}

router.use(authenticateToken, requireAdmin);

router.get("/", async (req, res) => {
  try {
    await ensureCategoryColumns();
    const result = await query(`
      SELECT
        c.id,
        c.name,
        c.slug,
        c.description,
        c.image_url,
        c.is_active,
        c.sort_order,
        COUNT(i.id)::int AS product_count
      FROM categories c
      LEFT JOIN items i ON i.category_id = c.id
      GROUP BY c.id
      ORDER BY c.sort_order ASC, c.id ASC
    `);

    return res.json({
      success: true,
      categories: result.rows.map(mapCategory),
    });
  } catch (error) {
    console.error("Error fetching admin categories:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch categories",
    });
  }
});

router.post(
  "/upload-image",
  upload.single("image"),
  validateFileMagicBytes,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: "Please select an image file." });
      }
      if (!req.file.mimetype.startsWith("image/")) {
        return res.status(400).json({ success: false, message: "Only image files are supported." });
      }
      const result = await uploadMedia(req.file, "categories");
      return res.status(201).json({
        success: true,
        imageUrl: result.secureUrl,
        publicId: result.publicId,
      });
    } catch (error) {
      console.error("Error uploading category image:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to upload category image.",
      });
    }
  }
);

router.post("/", async (req, res) => {
  try {
    await ensureCategoryColumns();
    const { name, slug, description, imageUrl, isActive, sortOrder } = req.body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ success: false, message: "Category name is required." });
    }

    const normalizedSlug = slugify(slug || name);
    if (!normalizedSlug) {
      return res.status(400).json({ success: false, message: "A valid category slug is required." });
    }

    const dup = await query("SELECT id FROM categories WHERE LOWER(slug) = LOWER($1)", [normalizedSlug]);
    if (dup.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Category slug "${normalizedSlug}" already exists.`,
      });
    }

    let order = sortOrder !== undefined ? parseInt(sortOrder, 10) : NaN;
    if (isNaN(order)) {
      const maxRes = await query("SELECT COALESCE(MAX(sort_order), -1)::int AS max_order FROM categories");
      order = (maxRes.rows[0]?.max_order ?? -1) + 1;
    }

    const insertRes = await query(
      `INSERT INTO categories (name, slug, description, image_url, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, slug, description, image_url, is_active, sort_order`,
      [
        name.trim(),
        normalizedSlug,
        description ? description.trim() : null,
        imageUrl ? imageUrl.trim() : null,
        isActive !== undefined ? Boolean(isActive) : true,
        order,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Category created successfully.",
      category: mapCategory({ ...insertRes.rows[0], product_count: 0 }),
    });
  } catch (error) {
    console.error("Error creating category:", error);
    return res.status(500).json({ success: false, message: "Failed to create category." });
  }
});

router.put("/:id", async (req, res) => {
  try {
    await ensureCategoryColumns();
    const categoryId = parseInt(req.params.id, 10);
    if (isNaN(categoryId)) {
      return res.status(400).json({ success: false, message: "Invalid category ID." });
    }

    const existingRes = await query("SELECT * FROM categories WHERE id = $1", [categoryId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }
    const existing = existingRes.rows[0];

    const { name, slug, description, imageUrl, isActive, sortOrder } = req.body;
    const nextName = name !== undefined ? String(name).trim() : existing.name;
    if (!nextName) {
      return res.status(400).json({ success: false, message: "Category name is required." });
    }

    const nextSlug = slug !== undefined ? slugify(slug || nextName) : existing.slug;
    if (!nextSlug) {
      return res.status(400).json({ success: false, message: "A valid category slug is required." });
    }

    const dup = await query(
      "SELECT id FROM categories WHERE LOWER(slug) = LOWER($1) AND id != $2",
      [nextSlug, categoryId]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Category slug "${nextSlug}" is already in use.`,
      });
    }

    const nextOrder =
      sortOrder !== undefined && !isNaN(parseInt(sortOrder, 10))
        ? parseInt(sortOrder, 10)
        : existing.sort_order;

    const updateRes = await query(
      `UPDATE categories
       SET name = $1,
           slug = $2,
           description = $3,
           image_url = $4,
           is_active = $5,
           sort_order = $6
       WHERE id = $7
       RETURNING id, name, slug, description, image_url, is_active, sort_order`,
      [
        nextName,
        nextSlug,
        description !== undefined ? (description ? String(description).trim() : null) : existing.description,
        imageUrl !== undefined ? (imageUrl ? String(imageUrl).trim() : null) : existing.image_url,
        isActive !== undefined ? Boolean(isActive) : existing.is_active,
        nextOrder,
        categoryId,
      ]
    );

    const countRes = await query("SELECT COUNT(*)::int AS cnt FROM items WHERE category_id = $1", [categoryId]);
    return res.json({
      success: true,
      message: "Category updated successfully.",
      category: mapCategory({ ...updateRes.rows[0], product_count: countRes.rows[0]?.cnt || 0 }),
    });
  } catch (error) {
    console.error("Error updating category:", error);
    return res.status(500).json({ success: false, message: "Failed to update category." });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    await ensureCategoryColumns();
    const categoryId = parseInt(req.params.id, 10);
    const { isActive } = req.body;
    if (isNaN(categoryId) || typeof isActive !== "boolean") {
      return res.status(400).json({ success: false, message: "Invalid category ID or isActive flag." });
    }

    const updateRes = await query(
      `UPDATE categories SET is_active = $1 WHERE id = $2
       RETURNING id, name, slug, description, image_url, is_active, sort_order`,
      [isActive, categoryId]
    );
    if (updateRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }
    return res.json({
      success: true,
      message: `Category ${isActive ? "activated" : "deactivated"}.`,
      category: mapCategory(updateRes.rows[0]),
    });
  } catch (error) {
    console.error("Error toggling category status:", error);
    return res.status(500).json({ success: false, message: "Failed to update category status." });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    await ensureCategoryColumns();
    const categoryId = parseInt(req.params.id, 10);
    if (isNaN(categoryId)) {
      return res.status(400).json({ success: false, message: "Invalid category ID." });
    }

    const countRes = await query("SELECT COUNT(*)::int AS cnt FROM items WHERE category_id = $1", [categoryId]);
    const assignedCount = countRes.rows[0]?.cnt || 0;
    if (assignedCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete this category because ${assignedCount} product(s) are assigned to it. Reassign or deactivate it instead.`,
      });
    }

    const deleteRes = await query("DELETE FROM categories WHERE id = $1 RETURNING id", [categoryId]);
    if (deleteRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }

    return res.json({ success: true, message: "Category deleted successfully." });
  } catch (error) {
    console.error("Error deleting category:", error);
    return res.status(500).json({ success: false, message: "Failed to delete category." });
  }
});

module.exports = router;
