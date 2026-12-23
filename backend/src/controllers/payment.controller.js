"use strict";

const paymentModel = require("../models/payment.model");
const paymentService = require("../services/payment.service");
const { query } = require("../config/db");

function handleControllerError(res, error, fallbackMessage) {
  const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 600
    ? error.statusCode
    : 500;

  if (status >= 500) {
    console.error(`[Payment Error] ${fallbackMessage}:`, error.message);
  }

  return res.status(status).json({
    success: false,
    code: error.code || "PAYMENT_ERROR",
    message: status < 500 || error.statusCode ? error.message : fallbackMessage,
  });
}

/**
 * GET /api/payments/config
 * Public endpoint returning ONLY safe public Razorpay checkout config (Key ID).
 * Never exposes RAZORPAY_KEY_SECRET or RAZORPAY_WEBHOOK_SECRET.
 */
function getPaymentConfig(req, res) {
  const config = paymentService.getPublicConfig();
  return res.json({
    success: true,
    ...config,
  });
}

/**
 * POST /api/payments/create-order
 * Auth required. Ignores any amount/price/status from frontend.
 */
async function createRazorpayOrder(req, res) {
  try {
    const { addressId, customerNotes, promoCode } = req.body || {};

    if (!addressId) {
      return res.status(400).json({
        success: false,
        code: "INVALID_ADDRESS",
        message: "Delivery address ID is required",
      });
    }

    const result = await paymentService.createRazorpayOrderForUserCart({
      userId: req.user.userId,
      addressId,
      customerNotes: customerNotes || null,
      promoCode: promoCode || null,
    });

    return res.status(result.reused ? 200 : 201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to create Razorpay order");
  }
}

/**
 * POST /api/payments/verify
 * Auth required. Verifies HMAC-SHA256 signature + Razorpay API state.
 */
async function verifyPayment(req, res) {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      internalOrderId,
    } = req.body || {};

    const result = await paymentService.verifyAndCapturePayment({
      userId: req.user.userId,
      internalOrderId,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    const httpStatus = result.pendingCapture ? 202 : 200;
    return res.status(httpStatus).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to verify payment");
  }
}

/**
 * GET /api/payments/status/:orderId
 * Auth required. Returns payment status for an order owned by the user (or admin).
 */
async function getPaymentStatus(req, res) {
  try {
    const reconcile = req.query.reconcile !== "false";
    const statusData = await paymentService.getOrderPaymentStatus({
      orderIdentifier: req.params.orderId,
      userId: req.user.userId,
      isAdmin: Boolean(req.user.isAdmin),
      reconcile,
    });

    return res.json({
      success: true,
      ...statusData,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to fetch payment status");
  }
}

/**
 * POST /api/payments/retry/:orderId
 * Auth required. Retries payment for an eligible failed or pending Razorpay order.
 */
async function retryPayment(req, res) {
  try {
    const result = await paymentService.retryRazorpayPayment({
      orderIdentifier: req.params.orderId,
      userId: req.user.userId,
    });

    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to retry payment");
  }
}

/**
 * POST /api/payments/failure
 * Auth required. Records client-observed payment failure/cancellation safely.
 */
async function handlePaymentFailure(req, res) {
  try {
    const {
      internalOrderId,
      razorpay_order_id,
      razorpay_payment_id,
      reason,
      code,
    } = req.body || {};

    const result = await paymentService.recordPaymentFailure({
      userId: req.user.userId,
      internalOrderId,
      razorpayOrderId: razorpay_order_id || null,
      razorpayPaymentId: razorpay_payment_id || null,
      reason: reason || "Payment was cancelled or failed",
      code: code || null,
    });

    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to record payment failure");
  }
}

/**
 * POST /api/payments/webhook
 * Public endpoint authenticated via Razorpay raw-body HMAC-SHA256 signature.
 */
async function handleWebhook(req, res) {
  try {
    const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body : null);
    const signature = req.headers["x-razorpay-signature"];
    const eventIdHeader = req.headers["x-razorpay-event-id"];

    const result = await paymentService.processWebhookEvent({
      rawBody,
      signature,
      eventIdHeader,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Webhook processing failed");
  }
}

/**
 * GET /api/payments/order/:orderId (existing endpoint preserved)
 * Auth required. Returns sanitized payment records for an order.
 */
async function getOrderPayments(req, res) {
  try {
    const orderId = parseInt(req.params.orderId, 10);
    if (isNaN(orderId)) {
      return res.status(400).json({ success: false, message: "Invalid order ID" });
    }

    const orderRes = await query("SELECT user_id FROM orders WHERE id = $1", [orderId]);
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    if (orderRes.rows[0].user_id !== req.user.userId && !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    const payments = await paymentModel.getPaymentsByOrderId(orderId);
    res.json({
      success: true,
      payments: payments.map(paymentModel.sanitizePayment),
    });
  } catch (error) {
    console.error("Error fetching payments:", error.message);
    res.status(500).json({ success: false, message: "Failed to fetch payments" });
  }
}

module.exports = {
  getPaymentConfig,
  createRazorpayOrder,
  verifyPayment,
  getPaymentStatus,
  retryPayment,
  handlePaymentFailure,
  handleWebhook,
  getOrderPayments,
};
