"use strict";

const adminCreatorModel = require("../models/adminCreator.model");
const {
  uploadCreatorAvatar,
} = require("../services/cloudinary.service");

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_NAME = 150;
const MAX_HANDLE = 100;
const MAX_BIO = 1000;
const MAX_URL_LENGTH = 2048;
const MAX_PLATFORM = 50;
const MAX_SEARCH = 100;
const MAX_SORT_ORDER = 1000000;

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function parsePagination(queryParams) {
  const parsedPage = Number.parseInt(queryParams.page, 10);
  const parsedLimit = Number.parseInt(queryParams.limit, 10);

  const page =
    Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const limit =
    Number.isSafeInteger(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  return { page, limit };
}

function normalizeText(value, maxLength, field) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (trimmed.length > maxLength) {
    throw badRequest(`${field} must be ${maxLength} characters or fewer.`);
  }
  return trimmed === "" ? null : trimmed;
}

function normalizeUrl(value, field) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_URL_LENGTH) {
    throw badRequest(`${field} is too long.`);
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    // Fall through to validation error.
  }
  throw badRequest(`${field} must be a valid http(s) URL or an internal path.`);
}

function normalizeSortOrder(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (
    !Number.isInteger(parsed) ||
    parsed < 0 ||
    parsed > MAX_SORT_ORDER
  ) {
    throw badRequest(
      "Display order must be a whole number between 0 and 1,000,000.",
    );
  }
  return parsed;
}

function normalizeCreatorBody(body, existing = null) {
  const source = body || {};

  const name =
    source.name === undefined || source.name === null
      ? existing?.name || ""
      : String(source.name).trim();
  if (!name) throw badRequest("Creator name is required.");
  if (name.length > MAX_NAME) {
    throw badRequest(`Creator name must be ${MAX_NAME} characters or fewer.`);
  }

  const handle =
    source.handle === undefined
      ? existing?.handle || ""
      : source.handle;
  const bio =
    source.bio === undefined ? existing?.bio || "" : source.bio;
  const avatarUrl =
    source.avatarUrl === undefined ? existing?.avatarUrl || "" : source.avatarUrl;
  const platform =
    source.platform === undefined ? existing?.platform || "" : source.platform;
  const isActive =
    source.isActive === undefined
      ? existing?.isActive ?? true
      : source.isActive;

  if (typeof isActive !== "boolean") {
    throw badRequest("Status must be either active or hidden.");
  }

  return {
    name,
    handle: normalizeText(handle, MAX_HANDLE, "Social handle / link"),
    bio: normalizeText(bio, MAX_BIO, "Bio / tagline"),
    avatarUrl: normalizeUrl(avatarUrl, "Profile image URL"),
    platform: normalizeText(platform, MAX_PLATFORM, "Platform"),
    isActive,
    sortOrder: normalizeSortOrder(
      source.sortOrder === undefined
        ? existing?.sortOrder
        : source.sortOrder,
    ),
  };
}

function sendError(res, error) {
  const status =
    error && Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500;
  if (status >= 500) {
    console.error("Admin creator request failed:", error.message);
  }
  return res.status(status).json({
    success: false,
    message: error?.message || "Something went wrong. Please try again.",
  });
}

/**
 * GET /api/admin/creators
 * List all creators (active and hidden) with dress counts.
 * Admin only.
 */
async function listCreators(req, res) {
  try {
    const { page, limit } = parsePagination(req.query);
    const rawQuery = req.query.q;
    const q =
      rawQuery === undefined || rawQuery === null
        ? ""
        : String(rawQuery).trim();
    if (q.length > MAX_SEARCH) {
      return res.status(400).json({
        success: false,
        message: `Search query cannot exceed ${MAX_SEARCH} characters.`,
      });
    }

    const rawStatus = req.query.status;
    const status =
      rawStatus === undefined || rawStatus === null || rawStatus === ""
        ? "all"
        : String(rawStatus);
    if (!["all", "active", "hidden"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status filter must be one of all, active, or hidden.",
      });
    }

    const data = await adminCreatorModel.listAdminCreators({
      page,
      limit,
      q: q || null,
      status,
    });

    return res.json({ success: true, ...data });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * GET /api/admin/creators/:uid
 * Fetch a single creator, including hidden ones.
 * Admin only.
 */
async function getCreator(req, res) {
  try {
    const creator = await adminCreatorModel.getAdminCreatorByUid(
      req.params.uid,
    );
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }
    return res.json({ success: true, creator });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * POST /api/admin/creators
 * Create a creator.
 * Admin only.
 */
async function createCreator(req, res) {
  try {
    const payload = normalizeCreatorBody(req.body);
    const creator = await adminCreatorModel.createAdminCreator(payload);
    if (!creator) {
      return res.status(400).json({
        success: false,
        message: "Creator could not be created.",
      });
    }
    return res.status(201).json({
      success: true,
      message: "Creator created successfully.",
      creator,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * PUT /api/admin/creators/:uid
 * Update a creator's profile, status, and display order.
 * Admin only.
 */
async function updateCreator(req, res) {
  try {
    const existing = await adminCreatorModel.getAdminCreatorByUid(
      req.params.uid,
    );
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }

    const payload = normalizeCreatorBody(req.body, existing);
    const creator = await adminCreatorModel.updateAdminCreator(
      req.params.uid,
      payload,
    );
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }

    return res.json({
      success: true,
      message: "Creator updated successfully.",
      creator,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * PATCH /api/admin/creators/:uid/status
 * Toggle a creator's active/hidden status.
 * Admin only.
 */
async function setCreatorStatus(req, res) {
  try {
    if (typeof req.body?.isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be a boolean.",
      });
    }

    const creator = await adminCreatorModel.setAdminCreatorStatus(
      req.params.uid,
      req.body.isActive,
    );
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }

    return res.json({
      success: true,
      message: creator.isActive
        ? "Creator is now visible in the public section."
        : "Creator is now hidden from the public section.",
      creator,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * DELETE /api/admin/creators/:uid
 * Remove a creator and unlink their dresses. Products are not deleted.
 * Admin only.
 */
async function deleteCreator(req, res) {
  try {
    const result = await adminCreatorModel.deleteAdminCreator(req.params.uid);
    if (!result.deleted) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }

    return res.json({
      success: true,
      message:
        "Creator removed. Linked dresses were unlinked, but the products remain in your catalog.",
      unlinkedCount: result.unlinkedCount,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * POST /api/admin/creators/upload-image
 * Upload a creator avatar to Cloudinary.
 * Admin only.
 */
async function uploadAvatar(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select an image file.",
      });
    }
    if (!req.file.mimetype.startsWith("image/")) {
      return res.status(400).json({
        success: false,
        message: "Only image files are supported for creator avatars.",
      });
    }

    const result = await uploadCreatorAvatar(req.file);
    return res.status(201).json({
      success: true,
      imageUrl: result.secureUrl,
      publicId: result.publicId,
    });
  } catch (error) {
    console.error("Error uploading creator avatar:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to upload creator avatar.",
    });
  }
}

/**
 * GET /api/admin/creators/:uid/dresses
 * List dresses currently linked to a creator.
 * Admin only.
 */
async function listCreatorDresses(req, res) {
  try {
    const { page, limit } = parsePagination(req.query);
    const data = await adminCreatorModel.listAdminCreatorDresses(req.params.uid, {
      page,
      limit,
    });
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }
    return res.json({ success: true, ...data });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * GET /api/admin/creators/:uid/dresses/assignable
 * List active dresses that can be added to a creator.
 * Admin only.
 */
async function listAssignableDresses(req, res) {
  try {
    const { page, limit } = parsePagination(req.query);
    const rawQuery = req.query.q;
    const q =
      rawQuery === undefined || rawQuery === null
        ? ""
        : String(rawQuery).trim();
    if (q.length > MAX_SEARCH) {
      return res.status(400).json({
        success: false,
        message: `Search query cannot exceed ${MAX_SEARCH} characters.`,
      });
    }

    const data = await adminCreatorModel.listAssignableCreatorDresses(
      req.params.uid,
      { q: q || null, page, limit },
    );
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Creator not found.",
      });
    }
    return res.json({ success: true, ...data });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * POST /api/admin/creators/:uid/dresses
 * Assign one or more existing dresses to a creator.
 * Body: { itemUids: string[] }
 * Admin only.
 */
async function assignDresses(req, res) {
  try {
    if (!Array.isArray(req.body?.itemUids)) {
      return res.status(400).json({
        success: false,
        message: "itemUids must be an array of dress UIDs.",
      });
    }

    const result = await adminCreatorModel.assignCreatorDresses(
      req.params.uid,
      req.body.itemUids,
    );

    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
      });
    }

    return res.json({
      success: true,
      message:
        result.added > 0
          ? `${result.added} dress${result.added === 1 ? "" : "es"} assigned to the creator.`
          : "All selected dresses are already assigned to this creator.",
      added: result.added,
      total: result.total,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

/**
 * DELETE /api/admin/creators/:uid/dresses/:itemUid
 * Unlink a dress from a creator. The product is not deleted.
 * Admin only.
 */
async function removeDress(req, res) {
  try {
    const result = await adminCreatorModel.removeCreatorDress(
      req.params.uid,
      req.params.itemUid,
    );

    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
      });
    }

    return res.json({
      success: true,
      message:
        "Dress unlinked from the creator. The product remains in your store catalog.",
      remaining: result.remaining,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

module.exports = {
  listCreators,
  getCreator,
  createCreator,
  updateCreator,
  setCreatorStatus,
  deleteCreator,
  uploadAvatar,
  listCreatorDresses,
  listAssignableDresses,
  assignDresses,
  removeDress,
};