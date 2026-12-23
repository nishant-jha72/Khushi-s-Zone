"use strict";

const { query } = require("../config/db");

/**
 * supplier.model.js
 * Data-access layer for suppliers and supplier-to-variant sourcing mapping.
 */

async function listSuppliers({ status } = {}) {
  let sql = `SELECT * FROM suppliers`;
  const params = [];
  if (status) {
    sql += ` WHERE status = $1`;
    params.push(status);
  }
  sql += ` ORDER BY id ASC`;
  const result = await query(sql, params);
  return result.rows;
}

async function getSupplierById(id) {
  const result = await query(`SELECT * FROM suppliers WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

async function createSupplier({ name, contactEmail, contactPhone, status = "active" }) {
  const result = await query(
    `INSERT INTO suppliers (name, contact_email, contact_phone, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     RETURNING *`,
    [name, contactEmail || null, contactPhone || null, status]
  );
  return result.rows[0];
}

async function updateSupplier(id, { name, contactEmail, contactPhone, status }) {
  const updates = [];
  const params = [];
  let idx = 1;

  if (name !== undefined) {
    updates.push(`name = $${idx++}`);
    params.push(name);
  }
  if (contactEmail !== undefined) {
    updates.push(`contact_email = $${idx++}`);
    params.push(contactEmail);
  }
  if (contactPhone !== undefined) {
    updates.push(`contact_phone = $${idx++}`);
    params.push(contactPhone);
  }
  if (status !== undefined) {
    updates.push(`status = $${idx++}`);
    params.push(status);
  }

  if (updates.length === 0) return getSupplierById(id);

  updates.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(id);

  const result = await query(
    `UPDATE suppliers SET ${updates.join(", ")} WHERE id = $${idx} RETURNING *`,
    params
  );
  return result.rows[0] || null;
}

async function getSupplierProducts(supplierId) {
  const result = await query(
    `SELECT sp.*, pv.sku AS variant_sku, pv.selling_price, i.id as product_id, i.name AS product_name
     FROM supplier_products sp
     JOIN product_variants pv ON sp.variant_id = pv.id
     JOIN items i ON pv.product_id = i.id
     WHERE sp.supplier_id = $1
     ORDER BY sp.id ASC`,
    [supplierId]
  );
  return result.rows;
}

async function upsertSupplierProduct({ supplierId, variantId, supplierSku, supplierCost, available = true }) {
  const result = await query(
    `INSERT INTO supplier_products (supplier_id, variant_id, supplier_sku, supplier_cost, available, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     ON CONFLICT (supplier_id, variant_id)
     DO UPDATE SET
       supplier_sku = COALESCE(EXCLUDED.supplier_sku, supplier_products.supplier_sku),
       supplier_cost = EXCLUDED.supplier_cost,
       available = EXCLUDED.available,
       updated_at = CURRENT_TIMESTAMP
     RETURNING *`,
    [supplierId, variantId, supplierSku || null, supplierCost, available]
  );
  return result.rows[0];
}

module.exports = {
  listSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  getSupplierProducts,
  upsertSupplierProduct,
};
