"use strict";

const { query } = require("../config/db");

/**
 * payment.model.js
 * Data-access layer for payments and Razorpay webhook idempotency tracking.
 */

const PAYMENT_STATUS = {
  CREATED: "CREATED",
  PENDING: "PENDING",
  AUTHORIZED: "AUTHORIZED",
  CAPTURED: "CAPTURED",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
};

/**
 * Normalizes legacy lowercase/mixed-case payment statuses to canonical uppercase values.
 */
function normalizePaymentStatus(status) {
  const s = String(status || "PENDING").trim().toUpperCase();
  if (s === "SUCCEEDED" || s === "PAID" || s === "CAPTURED") {
    return PAYMENT_STATUS.CAPTURED;
  }
  if (s in PAYMENT_STATUS) {
    return PAYMENT_STATUS[s];
  }
  return PAYMENT_STATUS.PENDING;
}

/**
 * Explicit transition rules to guarantee out-of-order webhooks and delayed failures
 * NEVER downgrade a captured or refunded payment.
 */
const ALLOWED_TRANSITIONS = {
  CREATED: new Set(["CREATED", "PENDING", "AUTHORIZED", "CAPTURED", "FAILED"]),
  PENDING: new Set(["CREATED", "PENDING", "AUTHORIZED", "CAPTURED", "FAILED"]),
  FAILED: new Set(["CREATED", "PENDING", "AUTHORIZED", "CAPTURED", "FAILED"]),
  AUTHORIZED: new Set(["AUTHORIZED", "CAPTURED", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]),
  CAPTURED: new Set(["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"]),
  PARTIALLY_REFUNDED: new Set(["PARTIALLY_REFUNDED", "REFUNDED"]),
  REFUNDED: new Set(["REFUNDED"]),
};

function canTransitionPaymentStatus(currentStatus, nextStatus) {
  const current = normalizePaymentStatus(currentStatus);
  const next = normalizePaymentStatus(nextStatus);
  const allowed = ALLOWED_TRANSITIONS[current];
  if (!allowed) return false;
  return allowed.has(next);
}

/**
 * Public-safe projection of a payment row (excludes raw signature & internal secrets).
 */
function sanitizePayment(row) {
  if (!row) return null;
  const amountPaise =
    row.amount_paise !== null && row.amount_paise !== undefined
      ? Number(row.amount_paise)
      : Math.round(Number(row.amount || 0) * 100);
  return {
    id: row.id,
    orderId: row.order_id,
    userId: row.user_id,
    provider: row.provider,
    razorpayOrderId: row.razorpay_order_id || null,
    razorpayPaymentId: row.razorpay_payment_id || null,
    amount: Number(row.amount),
    amountPaise,
    currency: (row.currency || "INR").trim(),
    paymentMethod: row.payment_method || row.provider || null,
    paymentStatus: normalizePaymentStatus(row.payment_status || row.status),
    failureReason: row.failure_reason || null,
    failureCode: row.failure_code || null,
    refundedAmountPaise: Number(row.refunded_amount_paise || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}

async function getPaymentsByOrderId(orderId, dbClient = null) {
  const db = dbClient || { query };
  const result = await db.query(
    `SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC, id DESC`,
    [orderId]
  );
  return result.rows;
}

async function getPaymentByRazorpayOrderId(razorpayOrderId, dbClient = null, forUpdate = false) {
  const db = dbClient || { query };
  const lock = forUpdate ? " FOR UPDATE" : "";
  const result = await db.query(
    `SELECT * FROM payments WHERE razorpay_order_id = $1${lock}`,
    [razorpayOrderId]
  );
  return result.rows[0] || null;
}

async function getPaymentByRazorpayPaymentId(razorpayPaymentId, dbClient = null, forUpdate = false) {
  const db = dbClient || { query };
  const lock = forUpdate ? " FOR UPDATE" : "";
  const result = await db.query(
    `SELECT * FROM payments WHERE razorpay_payment_id = $1${lock}`,
    [razorpayPaymentId]
  );
  return result.rows[0] || null;
}

async function getPaymentByOrderAndRazorpayOrder(orderId, razorpayOrderId, dbClient = null, forUpdate = false) {
  const db = dbClient || { query };
  const lock = forUpdate ? " FOR UPDATE" : "";
  const result = await db.query(
    `SELECT * FROM payments WHERE order_id = $1 AND razorpay_order_id = $2${lock}`,
    [orderId, razorpayOrderId]
  );
  return result.rows[0] || null;
}

async function recordPayment({
  orderId,
  userId = null,
  provider,
  providerReference = null,
  razorpayOrderId = null,
  razorpayPaymentId = null,
  amount,
  amountPaise = null,
  currency = "INR",
  paymentMethod = null,
  status = "pending",
  paymentStatus = null,
  metadata = null,
}, dbClient = null) {
  const db = dbClient || { query };
  const canonicalStatus = normalizePaymentStatus(paymentStatus || status);
  const resolvedAmountPaise =
    amountPaise !== null && amountPaise !== undefined
      ? Math.round(Number(amountPaise))
      : Math.round(Number(amount || 0) * 100);
  const resolvedAmount = amount !== undefined ? Number(amount) : resolvedAmountPaise / 100;

  const result = await db.query(
    `INSERT INTO payments (
       order_id, user_id, provider, provider_reference,
       razorpay_order_id, razorpay_payment_id,
       amount, amount_paise, currency, payment_method, payment_status, status,
       metadata, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     RETURNING *`,
    [
      orderId,
      userId,
      provider,
      providerReference || razorpayOrderId || null,
      razorpayOrderId,
      razorpayPaymentId,
      resolvedAmount,
      resolvedAmountPaise,
      currency,
      paymentMethod || provider,
      canonicalStatus,
      canonicalStatus.toLowerCase(),
      metadata ? JSON.stringify(metadata) : null,
    ]
  );
  return result.rows[0];
}

async function updatePaymentStatus(paymentId, status, dbClient = null) {
  const db = dbClient || { query };
  const canonical = normalizePaymentStatus(status);
  const result = await db.query(
    `UPDATE payments
     SET status = $1, payment_status = $2, updated_at = CURRENT_TIMESTAMP
     WHERE id = $3
     RETURNING *`,
    [canonical.toLowerCase(), canonical, paymentId]
  );
  return result.rows[0] || null;
}

module.exports = {
  PAYMENT_STATUS,
  normalizePaymentStatus,
  canTransitionPaymentStatus,
  sanitizePayment,
  getPaymentsByOrderId,
  getPaymentByRazorpayOrderId,
  getPaymentByRazorpayPaymentId,
  getPaymentByOrderAndRazorpayOrder,
  recordPayment,
  updatePaymentStatus,
};
