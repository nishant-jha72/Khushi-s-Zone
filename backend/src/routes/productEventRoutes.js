"use strict";

const express = require("express");
const { authenticateToken, optionalAuthenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const productEventController = require("../controllers/productEvent.controller");

const router = express.Router();

router.post("/events", optionalAuthenticateToken, productEventController.trackEvent);
router.get("/admin/events/funnel", authenticateToken, requireAdmin, productEventController.getFunnelAnalytics);

module.exports = router;
