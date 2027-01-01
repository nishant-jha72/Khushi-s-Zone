"use strict";

const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const { upload, validateFileMagicBytes } = require("../middleware/upload.middleware");
const adminCreatorController = require("../controllers/adminCreator.controller");

const router = express.Router();

// Every creator-management endpoint requires a valid session and the admin role.
router.use(authenticateToken, requireAdmin);

/**
 * @route   POST /api/admin/creators/upload-image
 * @desc    Upload a creator avatar to Cloudinary
 * @access  Admin
 */
router.post(
  "/upload-image",
  upload.single("image"),
  validateFileMagicBytes,
  adminCreatorController.uploadAvatar,
);

/**
 * @route   GET /api/admin/creators
 * @desc    List all creators (active and hidden) with dress counts
 * @access  Admin
 */
router.get("/", adminCreatorController.listCreators);

/**
 * @route   POST /api/admin/creators
 * @desc    Create a creator
 * @access  Admin
 */
router.post("/", adminCreatorController.createCreator);

/**
 * @route   GET /api/admin/creators/:uid
 * @desc    Get a single creator by opaque UUID
 * @access  Admin
 */
router.get("/:uid", adminCreatorController.getCreator);

/**
 * @route   PATCH /api/admin/creators/:uid/status
 * @desc    Show or hide a creator
 * @access  Admin
 */
router.patch("/:uid/status", adminCreatorController.setCreatorStatus);

/**
 * @route   PUT /api/admin/creators/:uid
 * @desc    Update a creator by opaque UUID
 * @access  Admin
 */
router.put("/:uid", adminCreatorController.updateCreator);

/**
 * @route   DELETE /api/admin/creators/:uid
 * @desc    Delete a creator and unlink its dresses (products remain)
 * @access  Admin
 */
router.delete("/:uid", adminCreatorController.deleteCreator);

/**
 * @route   GET /api/admin/creators/:uid/dresses
 * @desc    List dresses linked to a creator
 * @access  Admin
 */
router.get("/:uid/dresses", adminCreatorController.listCreatorDresses);

/**
 * @route   GET /api/admin/creators/:uid/dresses/assignable
 * @desc    List active dresses that can be added to a creator
 * @access  Admin
 */
router.get("/:uid/dresses/assignable", adminCreatorController.listAssignableDresses);

/**
 * @route   POST /api/admin/creators/:uid/dresses
 * @desc    Assign dresses to a creator
 * @access  Admin
 */
router.post("/:uid/dresses", adminCreatorController.assignDresses);

/**
 * @route   DELETE /api/admin/creators/:uid/dresses/:itemUid
 * @desc    Unlink a dress from a creator (product remains)
 * @access  Admin
 */
router.delete("/:uid/dresses/:itemUid", adminCreatorController.removeDress);

module.exports = router;