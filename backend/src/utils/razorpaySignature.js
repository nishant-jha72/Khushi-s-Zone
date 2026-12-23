"use strict";

const crypto = require("crypto");

/**
 * Performs a constant-time comparison of two lowercase hex signature strings.
 * Returns false if either string is missing, non-hex, or mismatched in length.
 */
function timingSafeHexEqual(expectedHex, receivedHex) {
  if (
    typeof expectedHex !== "string" ||
    typeof receivedHex !== "string" ||
    !expectedHex ||
    !receivedHex
  ) {
    return false;
  }

  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedReceived = receivedHex.trim().toLowerCase();

  // Only valid hex strings of equal even length may be compared safely
  if (
    normalizedExpected.length !== normalizedReceived.length ||
    normalizedExpected.length % 2 !== 0 ||
    !/^[0-9a-f]+$/.test(normalizedExpected) ||
    !/^[0-9a-f]+$/.test(normalizedReceived)
  ) {
    return false;
  }

  const expectedBuf = Buffer.from(normalizedExpected, "hex");
  const receivedBuf = Buffer.from(normalizedReceived, "hex");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Verifies a Razorpay Checkout payment signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
function verifyPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secret,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !secret) {
    return false;
  }

  const payload = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  return timingSafeHexEqual(expectedSignature, razorpaySignature);
}

/**
 * Verifies a Razorpay webhook signature using the raw request body bytes.
 * HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)
 */
function verifyWebhookSignature({ rawBody, signature, secret }) {
  if (!rawBody || !signature || !secret) {
    return false;
  }

  const bodyBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === "string" ? rawBody : "", "utf8");

  if (bodyBuffer.length === 0) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(bodyBuffer)
    .digest("hex");

  return timingSafeHexEqual(expectedSignature, signature);
}

/**
 * Computes a deterministic fallback webhook event ID when x-razorpay-event-id header is absent.
 */
function computeFallbackEventId(rawBody) {
  const bodyBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(String(rawBody || ""), "utf8");
  return `sha256_${crypto.createHash("sha256").update(bodyBuffer).digest("hex")}`;
}

module.exports = {
  timingSafeHexEqual,
  verifyPaymentSignature,
  verifyWebhookSignature,
  computeFallbackEventId,
};
