"use strict";

const productEventModel = require("../models/productEvent.model");

/**
 * POST /api/events
 */
async function trackEvent(req, res) {
  try {
    const { productId, sessionId, eventType } = req.body;
    const customerId = req.user ? req.user.userId : null;

    if (!productId || !eventType) {
      return res.status(400).json({
        success: false,
        message: "productId and eventType are required",
      });
    }

    const event = await productEventModel.recordEvent({
      productId: parseInt(productId, 10),
      sessionId: sessionId || req.headers["x-session-id"] || null,
      customerId,
      eventType,
    });

    res.status(201).json({ success: true, event });
  } catch (error) {
    console.error("Error recording event:", error);
    res.status(400).json({ success: false, message: error.message });
  }
}

/**
 * GET /api/admin/events/funnel
 */
async function getFunnelAnalytics(req, res) {
  try {
    const { startDate, endDate, productId } = req.query;
    const stats = await productEventModel.getFunnelStats({
      startDate,
      endDate,
      productId: productId ? parseInt(productId, 10) : undefined,
    });
    res.json({ success: true, stats });
  } catch (error) {
    console.error("Error getting funnel analytics:", error);
    res.status(500).json({ success: false, message: "Failed to fetch analytics" });
  }
}

module.exports = {
  trackEvent,
  getFunnelAnalytics,
};
