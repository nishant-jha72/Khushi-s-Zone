"use strict";

const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const supplierController = require("../controllers/supplier.controller");

const router = express.Router();

router.get("/suppliers", authenticateToken, requireAdmin, supplierController.listSuppliers);
router.get("/suppliers/:id", authenticateToken, requireAdmin, supplierController.getSupplier);
router.post("/suppliers", authenticateToken, requireAdmin, supplierController.createSupplier);
router.put("/suppliers/:id", authenticateToken, requireAdmin, supplierController.updateSupplier);
router.post("/suppliers/:id/products", authenticateToken, requireAdmin, supplierController.mapSupplierProduct);

module.exports = router;
