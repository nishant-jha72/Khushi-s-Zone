"use strict";

const supplierModel = require("../models/supplier.model");

async function listSuppliers(req, res) {
  try {
    const suppliers = await supplierModel.listSuppliers({ status: req.query.status });
    res.json({ success: true, suppliers });
  } catch (error) {
    console.error("Error listing suppliers:", error);
    res.status(500).json({ success: false, message: "Failed to list suppliers" });
  }
}

async function getSupplier(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const supplier = await supplierModel.getSupplierById(id);
    if (!supplier) {
      return res.status(404).json({ success: false, message: "Supplier not found" });
    }
    const products = await supplierModel.getSupplierProducts(id);
    res.json({ success: true, supplier, products });
  } catch (error) {
    console.error("Error getting supplier:", error);
    res.status(500).json({ success: false, message: "Failed to fetch supplier" });
  }
}

async function createSupplier(req, res) {
  try {
    const { name, contactEmail, contactPhone, status } = req.body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ success: false, message: "Supplier name is required" });
    }

    const supplier = await supplierModel.createSupplier({
      name: name.trim(),
      contactEmail,
      contactPhone,
      status: status || "active",
    });

    res.status(201).json({ success: true, message: "Supplier created", supplier });
  } catch (error) {
    console.error("Error creating supplier:", error);
    res.status(500).json({ success: false, message: "Failed to create supplier" });
  }
}

async function updateSupplier(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const supplier = await supplierModel.updateSupplier(id, req.body);
    if (!supplier) {
      return res.status(404).json({ success: false, message: "Supplier not found" });
    }
    res.json({ success: true, message: "Supplier updated", supplier });
  } catch (error) {
    console.error("Error updating supplier:", error);
    res.status(500).json({ success: false, message: "Failed to update supplier" });
  }
}

async function mapSupplierProduct(req, res) {
  try {
    const supplierId = parseInt(req.params.id, 10);
    const { variantId, supplierSku, supplierCost, available } = req.body;

    if (!variantId || supplierCost === undefined) {
      return res.status(400).json({
        success: false,
        message: "variantId and supplierCost are required",
      });
    }

    const mapping = await supplierModel.upsertSupplierProduct({
      supplierId,
      variantId: parseInt(variantId, 10),
      supplierSku,
      supplierCost: parseFloat(supplierCost),
      available: available !== false,
    });

    res.json({ success: true, message: "Supplier product mapped", mapping });
  } catch (error) {
    console.error("Error mapping supplier product:", error);
    res.status(500).json({ success: false, message: "Failed to map supplier product" });
  }
}

module.exports = {
  listSuppliers,
  getSupplier,
  createSupplier,
  updateSupplier,
  mapSupplierProduct,
};
