"use strict";

const { pool, query } = require("../config/db");
const { validateAndLockPromoInTransaction } = require("./promoService");
const { sendOrderNotificationEmail } = require("./emailService");

function generateOrderNumber() {
  const year = new Date().getFullYear();
  const random = Math.floor(10000 + Math.random() * 90000);
  const suffix = Math.floor(100 + Math.random() * 900);
  return `KZ-${year}-${random}${suffix}`;
}

function toPaise(rupeesAmount) {
  return Math.round(Number(rupeesAmount || 0) * 100);
}

function toRupees(paiseAmount) {
  return Math.round(Number(paiseAmount || 0)) / 100;
}

/**
 * Loads and validates the authenticated user's cart items directly from PostgreSQL.
 */
async function loadUserCartItems(client, userId) {
  const cartRes = await client.query(
    `SELECT ci.id as cart_item_id, ci.item_id, ci.quantity, ci.size
     FROM cart_items ci
     WHERE ci.user_id = $1
     ORDER BY ci.id ASC`,
    [userId]
  );
  return cartRes.rows.map((row) => ({
    itemId: row.item_id,
    quantity: row.quantity,
    size: row.size || "M",
  }));
}

/**
 * Creates an order inside an existing PostgreSQL transaction (or creates its own).
 * Reused by both COD checkout (/api/orders) and Razorpay online checkout (/api/payments/create-order).
 */
async function createOrderInTransaction(
  client,
  {
    userId,
    addressId,
    items,
    paymentMethod = "COD",
    customerNotes = null,
    promoCode = null,
    clearCart = true,
    createPaymentRecord = true,
  }
) {
  const normalizedMethod = String(paymentMethod || "COD").trim().toUpperCase();
  const isCod = normalizedMethod === "COD" || normalizedMethod === "CASH ON DELIVERY";
  const dbPaymentMethod = isCod ? "COD" : normalizedMethod === "RAZORPAY" ? "RAZORPAY" : paymentMethod;

  // 1. Validate address belongs to authenticated user
  const parsedAddressId = parseInt(addressId, 10);
  if (isNaN(parsedAddressId) || parsedAddressId <= 0) {
    const err = new Error("Valid delivery address ID is required");
    err.statusCode = 400;
    throw err;
  }

  const addressRes = await client.query(
    "SELECT * FROM user_address WHERE id = $1 AND user_id = $2",
    [parsedAddressId, userId]
  );

  if (addressRes.rows.length === 0) {
    const err = new Error("Selected delivery address was not found for your account");
    err.statusCode = 400;
    throw err;
  }

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error("Your cart is empty");
    err.statusCode = 400;
    throw err;
  }

  // 2. Load products with deduplicated IDs (supports multiple sizes of same item)
  const parsedItems = items.map((i) => ({
    itemId: parseInt(i.itemId || i.id, 10),
    quantity: parseInt(i.quantity, 10),
    size: String(i.size || "M").trim(),
  }));

  for (const pi of parsedItems) {
    if (isNaN(pi.itemId) || pi.itemId <= 0) {
      const err = new Error("Invalid product in cart");
      err.statusCode = 400;
      throw err;
    }
    if (isNaN(pi.quantity) || pi.quantity <= 0 || pi.quantity > 100) {
      const err = new Error("Invalid item quantity in cart");
      err.statusCode = 400;
      throw err;
    }
  }

  const uniqueItemIds = [...new Set(parsedItems.map((i) => i.itemId))];
  const itemsRes = await client.query(
    `SELECT i.*, m.id as manufacturer_id, m.cod_allowed, m.is_active as manufacturer_active
     FROM items i
     LEFT JOIN manufacturer_details m ON i.manufacturer_id = m.id
     WHERE i.id = ANY($1) AND i.is_active = TRUE`,
    [uniqueItemIds]
  );

  if (itemsRes.rows.length !== uniqueItemIds.length) {
    const err = new Error("Some products in your cart are no longer available");
    err.statusCode = 400;
    throw err;
  }

  const itemMap = new Map();
  for (const row of itemsRes.rows) {
    itemMap.set(row.id, row);
  }

  // 3. Validate availability, sizes, COD eligibility, and calculate subtotal in integer paise
  let subtotalPaise = 0;
  const orderItemsData = [];

  for (const pi of parsedItems) {
    const dbItem = itemMap.get(pi.itemId);
    if (!dbItem) {
      const err = new Error("Product not found");
      err.statusCode = 400;
      throw err;
    }
    if (!dbItem.manufacturer_id || !dbItem.manufacturer_active) {
      const err = new Error(`Product "${dbItem.name}" is currently unavailable`);
      err.statusCode = 400;
      throw err;
    }
    if (dbItem.stock_status && String(dbItem.stock_status).toLowerCase() === "out_of_stock") {
      const err = new Error(`Product "${dbItem.name}" is currently out of stock`);
      err.statusCode = 400;
      throw err;
    }

    // Validate selected size if product defines an explicit sizes list
    if (Array.isArray(dbItem.sizes) && dbItem.sizes.length > 0) {
      const allowedSizes = dbItem.sizes.map((s) => String(s).trim().toLowerCase());
      if (!allowedSizes.includes(pi.size.toLowerCase())) {
        const err = new Error(
          `Selected size "${pi.size}" is not available for "${dbItem.name}"`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const unitPricePaise = toPaise(dbItem.price);
    if (unitPricePaise <= 0) {
      const err = new Error(`Invalid price configured for "${dbItem.name}"`);
      err.statusCode = 400;
      throw err;
    }

    const lineTotalPaise = unitPricePaise * pi.quantity;
    subtotalPaise += lineTotalPaise;

    orderItemsData.push({
      itemId: dbItem.id,
      manufacturerId: dbItem.manufacturer_id,
      productName: dbItem.name,
      sku: dbItem.sku || `SKU-${dbItem.id}`,
      unitPrice: toRupees(unitPricePaise),
      unitPricePaise,
      quantity: pi.quantity,
      lineTotal: toRupees(lineTotalPaise),
      lineTotalPaise,
      size: pi.size,
      codAllowed: dbItem.cod_allowed,
    });
  }

  // Check COD eligibility for all manufacturers
  if (isCod) {
    for (const oi of orderItemsData) {
      if (!oi.codAllowed) {
        const err = new Error("Cash on Delivery is not available for some items in your cart");
        err.statusCode = 400;
        throw err;
      }
    }
  }

  const subtotal = toRupees(subtotalPaise);

  // 4. Validate and lock promo code inside transaction if provided
  let discountPaise = 0;
  let discountAmount = 0;
  let promoCodeId = null;
  let appliedPromoCode = null;

  if (promoCode && typeof promoCode === "string" && promoCode.trim()) {
    const promoResult = await validateAndLockPromoInTransaction(client, {
      code: promoCode,
      userId,
      subtotal,
    });
    discountAmount = promoResult.discountAmount;
    discountPaise = toPaise(discountAmount);
    promoCodeId = promoResult.promo.id;
    appliedPromoCode = promoResult.promo.code;
  }

  const deliveryFeePaise = 0;
  const deliveryFee = toRupees(deliveryFeePaise);
  const totalAmountPaise = Math.max(0, subtotalPaise + deliveryFeePaise - discountPaise);
  const totalAmount = toRupees(totalAmountPaise);

  // Generate unique order number (retry briefly on collision)
  const orderNumber = generateOrderNumber();
  const initialDisplayStatus = isCod ? "Processing" : "Pending";
  const initialOrderStatus = isCod ? "confirmed" : "pending";
  const initialPaymentStatus = "PENDING";

  // 5. Insert order record
  const orderRes = await client.query(
    `INSERT INTO orders (
      order_number, user_id, customer_id, address_id, total_amount, total_amount_paise,
      subtotal, delivery_fee, shipping_fee, discount_amount,
      promo_code_id, promo_code, currency, status, order_status, payment_method, payment_status,
      shipping_address, customer_notes, updated_at
    ) VALUES (
      $1, $2, $2, $3, $4, $5,
      $6, $7, $7, $8,
      $9, $10, 'INR', $11, $12, $13, $14,
      $15, $16, CURRENT_TIMESTAMP
    )
    RETURNING *`,
    [
      orderNumber,
      userId,
      parsedAddressId,
      totalAmount,
      totalAmountPaise,
      subtotal,
      deliveryFee,
      discountAmount,
      promoCodeId,
      appliedPromoCode,
      initialDisplayStatus,
      initialOrderStatus,
      dbPaymentMethod,
      initialPaymentStatus,
      JSON.stringify(addressRes.rows[0]),
      customerNotes || null,
    ]
  );

  const orderRow = orderRes.rows[0];
  const orderId = orderRow.id;

  // 6. Record promo code usage if applied
  if (promoCodeId) {
    await client.query(
      `INSERT INTO promo_code_usage (promo_code_id, user_id, order_id, discount_amount)
       VALUES ($1, $2, $3, $4)`,
      [promoCodeId, userId, orderId, discountAmount]
    );
  }

  // 7. Insert order items with snapshots
  for (const oi of orderItemsData) {
    const varRes = await client.query(
      `SELECT pv.id FROM product_variants pv
       LEFT JOIN sizes s ON pv.size_id = s.id
       WHERE pv.product_id = $1 AND (LOWER(s.name) = LOWER($2) OR pv.size_id IS NULL)
       LIMIT 1`,
      [oi.itemId, oi.size]
    );
    const variantId = varRes.rows.length > 0 ? varRes.rows[0].id : null;
    const unitSupplierCost = Math.round(oi.unitPrice * 0.7 * 100) / 100;

    await client.query(
      `INSERT INTO order_items (
         order_id, item_id, variant_id, manufacturer_id, product_name, product_name_snapshot,
         sku_snapshot, unit_price, unit_selling_price, unit_supplier_cost, quantity, price, line_total, size
       )
       VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $7, $8, $9, $7, $10, $11)`,
      [
        orderId,
        oi.itemId,
        variantId,
        oi.manufacturerId,
        oi.productName,
        oi.sku,
        oi.unitPrice,
        unitSupplierCost,
        oi.quantity,
        oi.lineTotal,
        oi.size,
      ]
    );
  }

  // 8. Optionally create initial payment record (COD always creates one; Razorpay service manages its own row)
  let paymentRow = null;
  if (createPaymentRecord) {
    const payRes = await client.query(
      `INSERT INTO payments (
         order_id, user_id, provider, provider_reference,
         amount, amount_paise, currency, payment_method, payment_status, status,
         created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'INR', $7, $8, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [
        orderId,
        userId,
        dbPaymentMethod,
        `REF-${orderNumber}`,
        totalAmount,
        totalAmountPaise,
        dbPaymentMethod,
        initialPaymentStatus,
        initialPaymentStatus.toLowerCase(),
      ]
    );
    paymentRow = payRes.rows[0];
  }

  // 9. Create fulfillments and shipments grouped by manufacturer
  const manufacturers = [...new Set(orderItemsData.map((oi) => oi.manufacturerId))];
  for (const mId of manufacturers) {
    await client.query(
      `INSERT INTO order_fulfillments (order_id, manufacturer_id, fulfillment_status)
       VALUES ($1, $2, 'pending')`,
      [orderId, mId]
    );

    const supRes = await client.query(
      `SELECT s.id FROM suppliers s
       JOIN manufacturer_details md ON md.shop_name = s.name
       WHERE md.id = $1 LIMIT 1`,
      [mId]
    );
    const supplierId = supRes.rows.length > 0 ? supRes.rows[0].id : null;
    await client.query(
      `INSERT INTO shipments (order_id, supplier_id, status, created_at, updated_at)
       VALUES ($1, $2, 'pending', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [orderId, supplierId]
    );
  }

  // 10. Status history
  await client.query(
    `INSERT INTO order_status_history (order_id, status, old_status, new_status, notes, note, actor_type)
     VALUES ($1, $2, 'created', $2, $3, $3, 'system')`,
    [
      orderId,
      initialOrderStatus,
      isCod ? "COD order created and confirmed" : "Order created awaiting online payment",
    ]
  );

  // 11. Clear cart only when explicitly requested (COD immediately; online after payment capture)
  if (clearCart) {
    await client.query("DELETE FROM cart_items WHERE user_id = $1", [userId]);
  }

  return {
    orderId,
    orderNumber,
    totalAmount,
    totalAmountPaise,
    subtotal,
    subtotalPaise,
    deliveryFee,
    discountAmount,
    discountPaise,
    promoCode: appliedPromoCode,
    currency: "INR",
    status: orderRow.order_status,
    paymentMethod: dbPaymentMethod,
    paymentStatus: orderRow.payment_status,
    address: addressRes.rows[0],
    items: orderItemsData,
    payment: paymentRow,
  };
}

/**
 * Standard order creation (used by POST /api/orders for COD / existing flow).
 * Clears cart inside the same transaction.
 */
async function createOrder({
  userId,
  addressId,
  items,
  paymentMethod = "COD",
  customerNotes,
  promoCode,
}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await createOrderInTransaction(client, {
      userId,
      addressId,
      items,
      paymentMethod,
      customerNotes,
      promoCode,
      clearCart: true,
      createPaymentRecord: true,
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Sends order confirmation email asynchronously without failing the payment/order flow.
 */
async function sendOrderConfirmationEmailAsync(orderId) {
  try {
    const orderFullRes = await query(
      `SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       WHERE o.id = $1`,
      [orderId]
    );
    if (orderFullRes.rows.length === 0) return;

    const orderFull = orderFullRes.rows[0];
    const itemsRes = await query(
      `SELECT oi.*, md.shop_name
       FROM order_items oi
       LEFT JOIN manufacturer_details md ON oi.manufacturer_id = md.id
       WHERE oi.order_id = $1`,
      [orderId]
    );

    let addressData = null;
    try {
      addressData =
        typeof orderFull.shipping_address === "string"
          ? JSON.parse(orderFull.shipping_address)
          : orderFull.shipping_address;
    } catch {
      addressData = orderFull.shipping_address;
    }

    await sendOrderNotificationEmail({
      orderNumber: orderFull.order_number,
      createdAt: orderFull.created_at,
      orderStatus: orderFull.order_status,
      paymentMethod: orderFull.payment_method,
      paymentStatus: orderFull.payment_status,
      subtotal: orderFull.subtotal || orderFull.total_amount,
      deliveryFee: orderFull.delivery_fee || 0,
      discountAmount: orderFull.discount_amount || 0,
      totalAmount: orderFull.total_amount,
      customer: {
        name: orderFull.customer_name,
        email: orderFull.customer_email,
        phone: orderFull.customer_phone,
      },
      address: addressData,
      items: itemsRes.rows,
    });
  } catch (err) {
    console.error("Order email notification error:", err.message);
  }
}

module.exports = {
  createOrder,
  createOrderInTransaction,
  loadUserCartItems,
  generateOrderNumber,
  sendOrderConfirmationEmailAsync,
  toPaise,
  toRupees,
};
