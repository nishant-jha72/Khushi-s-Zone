"use strict";

const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const paymentController = require("../controllers/payment.controller");

const router = express.Router();

// Public safe checkout configuration (Key ID only, never secrets)
router.get("/payments/config", paymentController.getPaymentConfig);

// Razorpay webhook (raw body middleware MUST run in server.js before express.json)
router.post("/payments/webhook", paymentController.handleWebhook);

// Authenticated customer payment APIs
router.post("/payments/create-order", authenticateToken, paymentController.createRazorpayOrder);
router.post("/payments/verify", authenticateToken, paymentController.verifyPayment);
router.get("/payments/status/:orderId", authenticateToken, paymentController.getPaymentStatus);
router.post("/payments/retry/:orderId", authenticateToken, paymentController.retryPayment);
router.post("/payments/failure", authenticateToken, paymentController.handlePaymentFailure);

// Existing endpoint preserved (returns sanitized payments for an order)
router.get("/payments/order/:orderId", authenticateToken, paymentController.getOrderPayments);

module.exports = router;
