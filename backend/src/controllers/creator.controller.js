"use strict";

const itemModel = require("../models/item.model");

const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 100;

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

function serializeCreator(creator) {
  if (!creator) return null;
  return {
    id: String(creator.id),
    uid: creator.uid,
    name: creator.name,
    handle: creator.handle || null,
    bio: creator.bio || null,
    avatarUrl: creator.avatar_url || null,
    platform: creator.platform || null,
    dressCount: Number(creator.dress_count || 0),
    itemCount: Number(creator.item_count || 0),
    featuredProduct:
      creator.featured_image && creator.featured_uid
        ? {
            uid: creator.featured_uid,
            name: creator.featured_name,
            image: creator.featured_image,
            price: parseFloat(creator.featured_price),
          }
        : null,
  };
}

/**
 * GET /api/creators
 * Public list of curated creators with dress counts and a featured piece.
 */
async function listCreators(req, res) {
  try {
    const creators = await itemModel.listCreators();
    return res.json({ success: true, creators });
  } catch (error) {
    console.error("Error fetching creators:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch creators" });
  }
}

/**
 * GET /api/creators/dresses
 * Public catalog of dresses curated by creators, with creator metadata.
 */
async function listCreatorDressCatalog(req, res) {
  try {
    const { page, limit } = parsePagination(req.query);
    const result = await itemModel.listCreatorDressCatalog(page, limit);

    return res.json({
      success: true,
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        hasNextPage: result.page < result.totalPages,
        hasPreviousPage: result.page > 1,
      },
      products: result.items,
    });
  } catch (error) {
    console.error("Error fetching creator dress catalog:", error);
    return res
      .status(500)
      .json({
        success: false,
        message: "Failed to fetch creator dresses",
      });
  }
}

/**
 * GET /api/creators/:uid
 * Public creator metadata by opaque UUID.
 */
async function getCreator(req, res) {
  try {
    const creator = await itemModel.getCreatorByUid(req.params.uid);
    if (!creator) {
      return res
        .status(404)
        .json({ success: false, message: "Creator not found" });
    }
    return res.json({ success: true, creator: serializeCreator(creator) });
  } catch (error) {
    console.error("Error fetching creator:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch creator" });
  }
}

/**
 * GET /api/creators/:uid/dresses
 * Public paginated dress collection for a creator, keyed by opaque UUID.
 */
async function getCreatorDresses(req, res) {
  try {
    const { page, limit } = parsePagination(req.query);
    const creator = await itemModel.getCreatorByUid(req.params.uid);

    if (!creator) {
      return res
        .status(404)
        .json({ success: false, message: "Creator not found" });
    }

    const result = await itemModel.listCreatorDresses(creator.id, page, limit);

    return res.json({
      success: true,
      creator: serializeCreator(creator),
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        hasNextPage: result.page < result.totalPages,
        hasPreviousPage: result.page > 1,
      },
      products: result.items,
    });
  } catch (error) {
    console.error("Error fetching creator dresses:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch creator dresses" });
  }
}

module.exports = {
  listCreators,
  listCreatorDressCatalog,
  getCreator,
  getCreatorDresses,
};