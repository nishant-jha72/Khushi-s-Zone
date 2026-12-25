"use strict";

const { query } = require("../config/db");

/**
 * adminMiddleware.js
 * Restricts access to routes to users with is_admin = true in the database
 * (does not trust the JWT isAdmin claim alone so revocations take effect immediately).
 */

async function requireAdmin(req, res, next) {
  if (!req.user || !req.user.userId) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  try {
    const result = await query("SELECT is_admin FROM users WHERE id = $1", [req.user.userId]);
    if (result.rows.length === 0 || !result.rows[0].is_admin) {
      return res.status(403).json({ success: false, message: "Access denied: Admin permissions required" });
    }
    return next();
  } catch (error) {
    console.error("Admin authorization check failed:", error.message);
    return res.status(500).json({ success: false, message: "Authorization check failed" });
  }
}

module.exports = { requireAdmin };
