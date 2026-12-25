"use strict";

const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const { paymentRateLimiter } = require("../middleware/rateLimitMiddleware");
const paymentController = require("../controllers/payment.controller");

const router = express.Router();

// Public safe checkout configuration (Key ID only, never secrets)
router.get("/payments/config", paymentController.getPaymentConfig);

// Razorpay webhook (raw body middleware MUST run in server.js before express.json)
router.post("/payments/webhook", paymentController.handleWebhook);

// Authenticated customer payment APIs
router.post("/payments/create-order", authenticateToken, paymentRateLimiter, paymentController.createRazorpayOrder);
router.post("/payments/verify", authenticateToken, paymentRateLimiter, paymentController.verifyPayment);
router.get("/payments/status/:orderId", authenticateToken, paymentController.getPaymentStatus);
router.post("/payments/retry/:orderId", authenticateToken, paymentRateLimiter, paymentController.retryPayment);
router.post("/payments/failure", authenticateToken, paymentRateLimiter, paymentController.handlePaymentFailure);

// Existing endpoint preserved (returns sanitized payments for an order)
router.get("/payments/order/:orderId", authenticateToken, paymentController.getOrderPayments);

module.exports = router;
