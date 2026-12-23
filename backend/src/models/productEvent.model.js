"use strict";

const { query } = require("../config/db");

/**
 * productEvent.model.js
 * Tracks conversion funnel events as per PDF blueprint Section 7.3
 */

const VALID_EVENT_TYPES = [
  "product_view",
  "gallery_view",
  "continue_clicked",
  "size_selected",
  "add_to_cart",
  "checkout_started",
  "purchase_completed",
];

async function recordEvent({ productId, sessionId, customerId, eventType }) {
  if (!VALID_EVENT_TYPES.includes(eventType)) {
    throw new Error(`Invalid event type: ${eventType}`);
  }

  const result = await query(
    `INSERT INTO product_events (product_id, session_id, customer_id, event_type, created_at)
     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
     RETURNING id, product_id AS "productId", session_id AS "sessionId",
               customer_id AS "customerId", event_type AS "eventType",
               created_at AS "createdAt"`,
    [productId, sessionId || null, customerId || null, eventType]
  );
  return result.rows[0];
}

async function getFunnelStats({ startDate, endDate, productId } = {}) {
  const params = [];
  const filters = [];

  if (productId) {
    params.push(productId);
    filters.push(`product_id = $${params.length}`);
  }

  if (startDate) {
    params.push(startDate);
    filters.push(`created_at >= $${params.length}::timestamptz`);
  }

  if (endDate) {
    params.push(endDate);
    filters.push(`created_at <= $${params.length}::timestamptz`);
  }

  const whereClause = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

  const result = await query(
    `SELECT event_type AS "eventType", COUNT(*)::int AS count
     FROM product_events
     ${whereClause}
     GROUP BY event_type
     ORDER BY count DESC`,
    params
  );

  return result.rows;
}

module.exports = {
  VALID_EVENT_TYPES,
  recordEvent,
  getFunnelStats,
};
