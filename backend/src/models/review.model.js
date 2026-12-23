"use strict";

const { query } = require("../config/db");

/**
 * review.model.js
 * Data-access layer for customer product reviews & ratings.
 */

async function createReview({ productId, customerId, orderItemId, rating, reviewText }) {
  const result = await query(
    `INSERT INTO reviews (product_id, customer_id, order_item_id, rating, review_text, created_at)
     VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
     RETURNING id, product_id AS "productId", customer_id AS "customerId",
               order_item_id AS "orderItemId", rating, review_text AS "reviewText",
               created_at AS "createdAt"`,
    [productId, customerId, orderItemId || null, rating, reviewText || ""]
  );

  // Recalculate average rating on items table
  await recalculateProductRating(productId);

  return result.rows[0];
}

async function getProductReviews(productId, { page = 1, limit = 20 } = {}) {
  const offset = (page - 1) * limit;

  const [reviewsRes, statsRes] = await Promise.all([
    query(
      `SELECT r.id, r.product_id AS "productId", r.customer_id AS "customerId",
              r.order_item_id AS "orderItemId", r.rating, r.review_text AS "reviewText",
              r.created_at AS "createdAt",
              u.name AS "authorName", u.avatar AS "authorAvatar"
       FROM reviews r
       JOIN users u ON r.customer_id = u.id
       WHERE r.product_id = $1
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [productId, limit, offset]
    ),
    query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(ROUND(AVG(rating), 2), 0)::numeric AS "averageRating"
       FROM reviews
       WHERE product_id = $1`,
      [productId]
    ),
  ]);

  const total = statsRes.rows[0].count;
  const averageRating = parseFloat(statsRes.rows[0].averageRating);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    averageRating,
    reviews: reviewsRes.rows,
  };
}

async function getCustomerReviews(customerId) {
  const result = await query(
    `SELECT r.id, r.product_id AS "productId", i.name AS "productName",
            i.image_url AS "productImage", r.rating, r.review_text AS "reviewText",
            r.created_at AS "createdAt"
     FROM reviews r
     JOIN items i ON r.product_id = i.id
     WHERE r.customer_id = $1
     ORDER BY r.created_at DESC`,
    [customerId]
  );
  return result.rows;
}

async function recalculateProductRating(productId) {
  const result = await query(
    `SELECT COALESCE(ROUND(AVG(rating), 2), 4.8) AS avg_rating
     FROM reviews WHERE product_id = $1`,
    [productId]
  );
  const avg = parseFloat(result.rows[0].avg_rating);
  await query(
    `UPDATE items SET rating = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
    [avg, productId]
  );
}

module.exports = {
  createReview,
  getProductReviews,
  getCustomerReviews,
  recalculateProductRating,
};
