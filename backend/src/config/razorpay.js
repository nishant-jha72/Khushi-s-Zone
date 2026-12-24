"use strict";

const Razorpay = require("razorpay");
const dotenv = require("dotenv");

dotenv.config();

let razorpayInstance = null;

function getRazorpayKeyId() {
  return (process.env.RAZORPAY_KEY_ID || "").trim();
}

function getRazorpayKeySecret() {
  return (process.env.RAZORPAY_KEY_SECRET || "").trim();
}

function getRazorpayWebhookSecret() {
  return (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
}

/**
 * Checks whether Razorpay API credentials are configured.
 * Never returns or logs secret values.
 */
function isRazorpayConfigured() {
  return Boolean(getRazorpayKeyId() && getRazorpayKeySecret());
}

/**
 * Detects current mode based on key prefix without exposing the key.
 * @returns {"test" | "live" | "unconfigured" | "unknown"}
 */
function getRazorpayMode() {
  const keyId = getRazorpayKeyId();
  if (!keyId) return "unconfigured";
  if (keyId.startsWith("rzp_test_")) return "test";
  if (keyId.startsWith("rzp_live_")) return "live";
  return "unknown";
}

/**
 * Validates Razorpay environment configuration during application startup.
 * Never prints secrets to logs.
 */
function validateRazorpayConfig() {
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();
  const webhookSecret = getRazorpayWebhookSecret();

  const missing = [];
  if (!keyId) missing.push("RAZORPAY_KEY_ID");
  if (!keySecret) missing.push("RAZORPAY_KEY_SECRET");
  if (!webhookSecret) missing.push("RAZORPAY_WEBHOOK_SECRET");

  if (missing.length > 0) {
    console.warn(
      `⚠️ Razorpay config incomplete. Missing env var(s): ${missing.join(", ")}. Online payments/webhooks requiring these variables will be unavailable until configured.`,
    );
    return { valid: false, mode: getRazorpayMode(), missing };
  }

  const mode = getRazorpayMode();
  if (mode === "unknown") {
    console.warn(
      "⚠️ RAZORPAY_KEY_ID does not start with 'rzp_test_' or 'rzp_live_'. Verify your Razorpay credentials.",
    );
  } else {
    console.log(`💳 Razorpay SDK configured (${mode.toUpperCase()} mode).`);
  }

  return { valid: true, mode, missing: [] };
}

/**
 * Returns a reusable singleton Razorpay SDK instance.
 * Throws a structured error if credentials are missing.
 */
function getRazorpayInstance() {
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();

  if (!keyId || !keySecret) {
    const err = new Error(
      "Razorpay payment gateway is not configured on the server.",
    );
    err.statusCode = 503;
    err.code = "RAZORPAY_NOT_CONFIGURED";
    throw err;
  }

  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }

  return razorpayInstance;
}

/**
 * Allows injecting a mock client in automated tests or resetting cached instance.
 */
function setRazorpayInstanceForTesting(mockClient) {
  razorpayInstance = mockClient;
}

module.exports = {
  getRazorpayInstance,
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
  getRazorpayMode,
  isRazorpayConfigured,
  validateRazorpayConfig,
  setRazorpayInstanceForTesting,
};
