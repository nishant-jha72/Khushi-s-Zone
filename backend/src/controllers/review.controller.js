"use strict";

const reviewModel = require("../models/review.model");
const itemModel = require("../models/item.model");

/**
 * GET /api/products/:productId/reviews
 */
async function getProductReviews(req, res) {
  try {
    const productId = parseInt(req.params.productId, 10);
    if (isNaN(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product ID" });
    }

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;

    const data = await reviewModel.getProductReviews(productId, { page, limit });
    res.json({ success: true, ...data });
  } catch (error) {
    console.error("Error fetching product reviews:", error);
    res.status(500).json({ success: false, message: "Failed to fetch reviews" });
  }
}

/**
 * POST /api/products/:productId/reviews
 */
async function createReview(req, res) {
  try {
    const productId = parseInt(req.params.productId, 10);
    const { rating, reviewText, orderItemId } = req.body;

    if (isNaN(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product ID" });
    }

    const numRating = parseInt(rating, 10);
    if (isNaN(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be an integer between 1 and 5",
      });
    }

    const exists = await itemModel.itemExists(productId);
    if (!exists) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const review = await reviewModel.createReview({
      productId,
      customerId: req.user.userId,
      orderItemId: orderItemId ? parseInt(orderItemId, 10) : null,
      rating: numRating,
      reviewText: typeof reviewText === "string" ? reviewText.trim() : "",
    });

    res.status(201).json({
      success: true,
      message: "Review submitted successfully",
      review,
    });
  } catch (error) {
    console.error("Error creating review:", error);
    res.status(500).json({ success: false, message: "Failed to submit review" });
  }
}

/**
 * GET /api/reviews/my-reviews
 */
async function getMyReviews(req, res) {
  try {
    const reviews = await reviewModel.getCustomerReviews(req.user.userId);
    res.json({ success: true, reviews });
  } catch (error) {
    console.error("Error fetching user reviews:", error);
    res.status(500).json({ success: false, message: "Failed to fetch your reviews" });
  }
}

module.exports = {
  getProductReviews,
  createReview,
  getMyReviews,
};
