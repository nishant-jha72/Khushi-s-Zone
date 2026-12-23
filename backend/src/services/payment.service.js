"use strict";

const { pool, query } = require("../config/db");
const {
  getRazorpayInstance,
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
  isRazorpayConfigured,
} = require("../config/razorpay");
const {
  verifyPaymentSignature,
  verifyWebhookSignature,
  computeFallbackEventId,
} = require("../utils/razorpaySignature");
const {
  PAYMENT_STATUS,
  normalizePaymentStatus,
  canTransitionPaymentStatus,
  sanitizePayment,
  getPaymentsByOrderId,
  getPaymentByOrderAndRazorpayOrder,
} = require("../models/payment.model");
const {
  createOrderInTransaction,
  loadUserCartItems,
  sendOrderConfirmationEmailAsync,
  toPaise,
  toRupees,
} = require("./orderService");

const MIN_RAZORPAY_AMOUNT_PAISE = 100; // ₹1.00 minimum for INR
const ORDER_REUSE_WINDOW_MINUTES = 15;

function createHttpError(message, statusCode = 400, code = "PAYMENT_ERROR") {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function sanitizeText(value, maxLen = 500) {
  if (value === null || value === undefined) return null;
  return String(value).replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen) || null;
}

function buildCartFingerprint(items) {
  return items
    .map((i) => `${Number(i.itemId)}:${String(i.size || "M").trim().toLowerCase()}:${Number(i.quantity)}`)
    .sort()
    .join("|");
}

function getCustomerInfo(userRow, addressRow = null) {
  return {
    name: addressRow?.full_name || userRow?.name || "",
    email: userRow?.email || "",
    contact: addressRow?.phone_number || userRow?.phone || "",
  };
}

/**
 * Resolves an order by numeric ID or order_number (e.g. "KZ-2026-12345").
 */
async function resolveOrder(orderIdentifier, dbClient = null) {
  const db = dbClient || { query };
  const raw = String(orderIdentifier || "").trim();
  if (!raw) return null;

  if (/^\d+$/.test(raw)) {
    const res = await db.query(
      `SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       WHERE o.id = $1`,
      [parseInt(raw, 10)]
    );
    return res.rows[0] || null;
  }

  const res = await db.query(
    `SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
     FROM orders o
     LEFT JOIN users u ON o.user_id = u.id
     WHERE UPPER(o.order_number) = UPPER($1)`,
    [raw]
  );
  return res.rows[0] || null;
}

/**
 * Public Razorpay configuration (NEVER exposes secrets).
 */
function getPublicConfig() {
  const configured = isRazorpayConfigured();
  return {
    enabled: configured,
    keyId: configured ? getRazorpayKeyId() : null,
    currency: "INR",
  };
}

/**
 * Attempts to find an identical recent unpaid Razorpay order for the user
 * to prevent duplicate order creation on double-clicks or repeated checkout attempts.
 */
async function findReusablePendingOrder(client, { userId, addressId, promoCode, cartFingerprint }) {
  const normalizedPromo = promoCode && String(promoCode).trim()
    ? String(promoCode).trim().toUpperCase()
    : null;

  const recentRes = await client.query(
    `SELECT o.id, o.order_number, o.total_amount, o.total_amount_paise, o.subtotal,
            o.discount_amount, o.promo_code, o.currency, o.shipping_address,
            p.id as payment_row_id, p.razorpay_order_id, p.amount_paise, p.payment_status
     FROM orders o
     JOIN payments p ON p.order_id = o.id
     WHERE o.user_id = $1
       AND o.address_id = $2
       AND UPPER(COALESCE(o.payment_method, '')) = 'RAZORPAY'
       AND UPPER(COALESCE(o.payment_status, 'PENDING')) IN ('CREATED', 'PENDING')
       AND LOWER(COALESCE(o.order_status, 'pending')) = 'pending'
       AND COALESCE(o.promo_code, '') = COALESCE($3, '')
       AND p.razorpay_order_id IS NOT NULL
       AND p.payment_status IN ('CREATED', 'PENDING')
       AND o.created_at >= CURRENT_TIMESTAMP - ($4 || ' minutes')::INTERVAL
     ORDER BY o.created_at DESC, p.created_at DESC
     LIMIT 5`,
    [userId, parseInt(addressId, 10), normalizedPromo, String(ORDER_REUSE_WINDOW_MINUTES)]
  );

  for (const row of recentRes.rows) {
    const orderItemsRes = await client.query(
      `SELECT item_id, size, quantity FROM order_items WHERE order_id = $1`,
      [row.id]
    );
    const existingFingerprint = buildCartFingerprint(
      orderItemsRes.rows.map((oi) => ({
        itemId: oi.item_id,
        size: oi.size,
        quantity: oi.quantity,
      }))
    );

    if (existingFingerprint === cartFingerprint) {
      return row;
    }
  }

  return null;
}

/**
 * Compensating rollback if Razorpay order creation API call fails after pending DB order commit.
 * Releases promo code usage so customer is not locked out of a single-use coupon.
 */
async function handleRazorpayOrderCreationFailure(orderId, reason) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const usageRes = await client.query(
      `DELETE FROM promo_code_usage WHERE order_id = $1 RETURNING promo_code_id`,
      [orderId]
    );
    for (const row of usageRes.rows) {
      await client.query(
        `UPDATE promo_codes
         SET usage_count = GREATEST(0, usage_count - 1), updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [row.promo_code_id]
      );
    }

    await client.query(
      `UPDATE orders
       SET payment_status = 'FAILED', order_status = 'cancelled', status = 'Cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [orderId]
    );

    await client.query(
      `UPDATE payments
       SET payment_status = 'FAILED', status = 'failed', failure_reason = $2, updated_at = CURRENT_TIMESTAMP
       WHERE order_id = $1 AND payment_status IN ('PENDING', 'CREATED')`,
      [orderId, sanitizeText(reason, 500)]
    );

    await client.query(
      `INSERT INTO order_status_history (order_id, status, old_status, new_status, notes, note, actor_type)
       VALUES ($1, 'cancelled', 'pending', 'cancelled', $2, $2, 'system')`,
      [orderId, `Razorpay order creation failed: ${sanitizeText(reason, 200) || "Gateway error"}`]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Failed to run compensating rollback for order", orderId, err.message);
  } finally {
    client.release();
  }
}

/**
 * Creates a pending PostgreSQL order from the authenticated user's DB cart
 * and initializes a corresponding Razorpay order.
 * NEVER trusts amount, currency, prices, orderId, or payment status from frontend.
 */
async function createRazorpayOrderForUserCart({
  userId,
  addressId,
  customerNotes = null,
  promoCode = null,
}) {
  const razorpay = getRazorpayInstance();
  const keyId = getRazorpayKeyId();

  const parsedAddressId = parseInt(addressId, 10);
  if (isNaN(parsedAddressId) || parsedAddressId <= 0) {
    throw createHttpError("Please select a valid delivery address", 400, "INVALID_ADDRESS");
  }

  // Phase 1: Validate cart, address, promo & create pending order in DB transaction
  const client = await pool.connect();
  let orderResult;
  let reusedExisting = false;
  let userRow;

  try {
    await client.query("BEGIN");

    const userRes = await client.query(
      `SELECT id, name, email, phone FROM users WHERE id = $1`,
      [userId]
    );
    userRow = userRes.rows[0] || {};

    const cartItems = await loadUserCartItems(client, userId);
    if (cartItems.length === 0) {
      throw createHttpError("Your cart is empty", 400, "EMPTY_CART");
    }

    const cartFingerprint = buildCartFingerprint(cartItems);

    // Check for an identical recent unpaid order to prevent duplicate order spam
    const reusable = await findReusablePendingOrder(client, {
      userId,
      addressId: parsedAddressId,
      promoCode,
      cartFingerprint,
    });

    if (reusable) {
      // Verify current product prices still match the reusable order's total
      const currentItemsRes = await client.query(
        `SELECT ci.item_id, ci.quantity, i.price, i.is_active
         FROM cart_items ci
         JOIN items i ON ci.item_id = i.id
         WHERE ci.user_id = $1`,
        [userId]
      );
      const allActive = currentItemsRes.rows.every((r) => r.is_active);
      const currentSubtotalPaise = currentItemsRes.rows.reduce(
        (sum, r) => sum + toPaise(r.price) * Number(r.quantity),
        0
      );
      const expectedSubtotalPaise = toPaise(reusable.subtotal);

      if (allActive && currentSubtotalPaise === expectedSubtotalPaise) {
        let parsedAddr = null;
        try {
          parsedAddr =
            typeof reusable.shipping_address === "string"
              ? JSON.parse(reusable.shipping_address)
              : reusable.shipping_address;
        } catch {
          parsedAddr = null;
        }

        await client.query("COMMIT");
        reusedExisting = true;
        return {
          internalOrderId: reusable.id,
          orderNumber: reusable.order_number,
          razorpayOrderId: reusable.razorpay_order_id,
          razorpayKeyId: keyId,
          amount: Number(reusable.amount_paise),
          amountPaise: Number(reusable.amount_paise),
          amountRupees: Number(reusable.total_amount),
          subtotal: Number(reusable.subtotal),
          discountAmount: Number(reusable.discount_amount || 0),
          promoCode: reusable.promo_code || null,
          currency: (reusable.currency || "INR").trim(),
          reused: reusedExisting,
          customer: getCustomerInfo(userRow, parsedAddr),
        };
      }
    }

    // Create new pending order WITHOUT clearing cart (cart cleared only on capture!)
    orderResult = await createOrderInTransaction(client, {
      userId,
      addressId: parsedAddressId,
      items: cartItems,
      paymentMethod: "RAZORPAY",
      customerNotes: sanitizeText(customerNotes, 1000),
      promoCode,
      clearCart: false,
      createPaymentRecord: false,
    });

    if (orderResult.totalAmountPaise < MIN_RAZORPAY_AMOUNT_PAISE) {
      throw createHttpError(
        "Order total must be at least ₹1.00 for online payment.",
        400,
        "AMOUNT_TOO_LOW"
      );
    }

    // Insert placeholder payment record before calling Razorpay API
    const payRes = await client.query(
      `INSERT INTO payments (
         order_id, user_id, provider, provider_reference,
         amount, amount_paise, currency, payment_method, payment_status, status,
         created_at, updated_at
       ) VALUES (
         $1, $2, 'RAZORPAY', $3,
         $4, $5, 'INR', 'RAZORPAY', 'PENDING', 'pending',
         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
       ) RETURNING *`,
      [
        orderResult.orderId,
        userId,
        `REF-${orderResult.orderNumber}`,
        orderResult.totalAmount,
        orderResult.totalAmountPaise,
      ]
    );
    orderResult.paymentRowId = payRes.rows[0].id;

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Phase 2: Create Razorpay order outside the DB transaction
  let rzpOrder;
  try {
    rzpOrder = await razorpay.orders.create({
      amount: orderResult.totalAmountPaise,
      currency: "INR",
      receipt: orderResult.orderNumber,
      notes: {
        internalOrderId: String(orderResult.orderId),
        orderNumber: orderResult.orderNumber,
        userId: String(userId),
      },
    });
  } catch (rzpErr) {
    const reason =
      rzpErr?.error?.description || rzpErr?.message || "Unable to initialize Razorpay order";
    console.error("Razorpay orders.create error:", reason);
    await handleRazorpayOrderCreationFailure(orderResult.orderId, reason);
    throw createHttpError(
      "Payment gateway is temporarily unavailable. Please try again in a moment.",
      502,
      "RAZORPAY_ORDER_FAILED"
    );
  }

  // Phase 3: Save Razorpay order ID and transition payment status to CREATED
  await query(
    `UPDATE payments
     SET razorpay_order_id = $1,
         provider_reference = $1,
         payment_status = 'CREATED',
         status = 'created',
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $2`,
    [rzpOrder.id, orderResult.paymentRowId]
  );

  return {
    internalOrderId: orderResult.orderId,
    orderNumber: orderResult.orderNumber,
    razorpayOrderId: rzpOrder.id,
    razorpayKeyId: keyId,
    amount: Number(rzpOrder.amount),
    amountPaise: Number(rzpOrder.amount),
    amountRupees: orderResult.totalAmount,
    subtotal: orderResult.subtotal,
    discountAmount: orderResult.discountAmount,
    promoCode: orderResult.promoCode,
    currency: rzpOrder.currency || "INR",
    reused: false,
    customer: getCustomerInfo(userRow, orderResult.address),
  };
}

/**
 * Atomically applies a verified payment state update inside a PostgreSQL transaction.
 * Used identically by /verify, /webhook, and status reconciliation.
 * Guarantees:
 * - Row-level locking (FOR UPDATE)
 * - No status downgrades (CAPTURED -> FAILED impossible)
 * - Cart cleared only once on transition to CAPTURED
 * - Order confirmation email sent only once on first capture
 */
async function applyPaymentUpdateInTransaction({
  client,
  paymentId,
  nextStatus,
  razorpayPaymentId = null,
  razorpaySignature = null,
  paymentMethod = null,
  failureReason = null,
  failureCode = null,
  refundEventId = null,
  refundAmountPaise = null,
  source = "verify",
  extraMetadata = null,
}) {
  const payRes = await client.query(
    `SELECT * FROM payments WHERE id = $1 FOR UPDATE`,
    [paymentId]
  );
  if (payRes.rows.length === 0) {
    throw createHttpError("Payment record not found", 404, "PAYMENT_NOT_FOUND");
  }
  const payment = payRes.rows[0];

  const orderRes = await client.query(
    `SELECT * FROM orders WHERE id = $1 FOR UPDATE`,
    [payment.order_id]
  );
  if (orderRes.rows.length === 0) {
    throw createHttpError("Order record not found", 404, "ORDER_NOT_FOUND");
  }
  const order = orderRes.rows[0];

  const currentPayStatus = normalizePaymentStatus(payment.payment_status || payment.status);
  let targetStatus = normalizePaymentStatus(nextStatus);

  // Prevent attaching a different razorpay_payment_id to an already-captured payment
  if (
    currentPayStatus === PAYMENT_STATUS.CAPTURED &&
    razorpayPaymentId &&
    payment.razorpay_payment_id &&
    payment.razorpay_payment_id !== razorpayPaymentId
  ) {
    return {
      updated: false,
      skipped: true,
      reason: "DIFFERENT_PAYMENT_ALREADY_CAPTURED",
      payment,
      order,
      newlyCaptured: false,
    };
  }

  // Handle cumulative refund tracking idempotently
  let newRefundedPaise = Number(payment.refunded_amount_paise || 0);
  const metadata = payment.metadata && typeof payment.metadata === "object"
    ? { ...payment.metadata }
    : {};
  if (extraMetadata && typeof extraMetadata === "object") {
    Object.assign(metadata, extraMetadata);
  }

  if (
    (targetStatus === PAYMENT_STATUS.REFUNDED || targetStatus === PAYMENT_STATUS.PARTIALLY_REFUNDED) &&
    refundAmountPaise !== null &&
    refundAmountPaise !== undefined
  ) {
    const processedRefundIds = Array.isArray(metadata.processedRefundIds)
      ? [...metadata.processedRefundIds]
      : [];

    if (!refundEventId || !processedRefundIds.includes(refundEventId)) {
      newRefundedPaise += Math.max(0, Math.round(Number(refundAmountPaise)));
      if (refundEventId) {
        processedRefundIds.push(refundEventId);
        metadata.processedRefundIds = processedRefundIds;
      }
    }

    const totalPaise =
      payment.amount_paise !== null && payment.amount_paise !== undefined
        ? Number(payment.amount_paise)
        : toPaise(payment.amount);

    targetStatus =
      newRefundedPaise >= totalPaise && totalPaise > 0
        ? PAYMENT_STATUS.REFUNDED
        : PAYMENT_STATUS.PARTIALLY_REFUNDED;
  }

  // Enforce strict state machine (never downgrade CAPTURED -> FAILED, etc.)
  if (!canTransitionPaymentStatus(currentPayStatus, targetStatus)) {
    return {
      updated: false,
      skipped: true,
      reason: `TRANSITION_NOT_ALLOWED_${currentPayStatus}_TO_${targetStatus}`,
      payment,
      order,
      newlyCaptured: false,
    };
  }

  const newlyCaptured =
    targetStatus === PAYMENT_STATUS.CAPTURED &&
    currentPayStatus !== PAYMENT_STATUS.CAPTURED;

  const updatedPayRes = await client.query(
    `UPDATE payments
     SET razorpay_payment_id = COALESCE($1, razorpay_payment_id),
         razorpay_signature = COALESCE($2, razorpay_signature),
         payment_method = COALESCE($3, payment_method),
         payment_status = $4,
         status = $5,
         failure_reason = CASE WHEN $4 IN ('CAPTURED', 'AUTHORIZED', 'REFUNDED', 'PARTIALLY_REFUNDED') THEN NULL ELSE COALESCE($6, failure_reason) END,
         failure_code = CASE WHEN $4 IN ('CAPTURED', 'AUTHORIZED', 'REFUNDED', 'PARTIALLY_REFUNDED') THEN NULL ELSE COALESCE($7, failure_code) END,
         refunded_amount_paise = $8,
         metadata = $9,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $10
     RETURNING *`,
    [
      razorpayPaymentId || null,
      razorpaySignature || null,
      paymentMethod ? String(paymentMethod).toUpperCase().slice(0, 50) : null,
      targetStatus,
      targetStatus.toLowerCase(),
      sanitizeText(failureReason, 500),
      sanitizeText(failureCode, 100),
      newRefundedPaise,
      Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : null,
      payment.id,
    ]
  );
  const updatedPayment = updatedPayRes.rows[0];

  // Determine order status update (keep payment_status and order_status separate)
  let updatedOrder = order;
  const currentOrderStatus = String(order.order_status || "pending").toLowerCase();
  const currentOrderPayStatus = normalizePaymentStatus(order.payment_status);

  let shouldUpdateOrder = false;
  let newOrderPaymentStatus = currentOrderPayStatus;
  let newOrderStatus = currentOrderStatus;
  let newOrderDisplayStatus = order.status;

  if (targetStatus === PAYMENT_STATUS.CAPTURED) {
    newOrderPaymentStatus = PAYMENT_STATUS.CAPTURED;
    shouldUpdateOrder = true;
    if (["pending", "payment_failed", "created"].includes(currentOrderStatus)) {
      newOrderStatus = "confirmed";
      newOrderDisplayStatus = "Confirmed";
    }
  } else if (targetStatus === PAYMENT_STATUS.AUTHORIZED) {
    if (canTransitionPaymentStatus(currentOrderPayStatus, PAYMENT_STATUS.AUTHORIZED)) {
      newOrderPaymentStatus = PAYMENT_STATUS.AUTHORIZED;
      shouldUpdateOrder = true;
    }
  } else if (targetStatus === PAYMENT_STATUS.FAILED) {
    if (canTransitionPaymentStatus(currentOrderPayStatus, PAYMENT_STATUS.FAILED)) {
      newOrderPaymentStatus = PAYMENT_STATUS.FAILED;
      shouldUpdateOrder = true;
    }
  } else if (
    targetStatus === PAYMENT_STATUS.REFUNDED ||
    targetStatus === PAYMENT_STATUS.PARTIALLY_REFUNDED
  ) {
    if (canTransitionPaymentStatus(currentOrderPayStatus, targetStatus)) {
      newOrderPaymentStatus = targetStatus;
      shouldUpdateOrder = true;
    }
  }

  if (shouldUpdateOrder) {
    const updOrderRes = await client.query(
      `UPDATE orders
       SET payment_status = $1,
           order_status = $2,
           status = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING *`,
      [newOrderPaymentStatus, newOrderStatus, newOrderDisplayStatus, order.id]
    );
    updatedOrder = updOrderRes.rows[0];
  }

  // Record audit trail only when status meaningfully changes
  if (currentPayStatus !== targetStatus || (shouldUpdateOrder && currentOrderStatus !== newOrderStatus)) {
    const noteMap = {
      CAPTURED: `Payment captured (${razorpayPaymentId || payment.razorpay_payment_id || "verified"}) via ${source}`,
      AUTHORIZED: `Payment authorized awaiting capture via ${source}`,
      FAILED: `Payment failed (${sanitizeText(failureReason, 160) || "declined"}) via ${source}`,
      REFUNDED: `Payment fully refunded via ${source}`,
      PARTIALLY_REFUNDED: `Payment partially refunded (₹${toRupees(newRefundedPaise).toFixed(2)}) via ${source}`,
    };
    const note = noteMap[targetStatus] || `Payment status updated to ${targetStatus} via ${source}`;

    await client.query(
      `INSERT INTO order_status_history (order_id, status, old_status, new_status, notes, note, actor_type)
       VALUES ($1, $2, $3, $2, $4, $4, 'system')`,
      [order.id, newOrderStatus, currentOrderStatus, note]
    );
  }

  // Clear customer's cart ONLY after confirmed capture
  if (newlyCaptured) {
    await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [order.user_id]);
  }

  return {
    updated: true,
    skipped: false,
    payment: updatedPayment,
    order: updatedOrder,
    newlyCaptured,
  };
}

/**
 * Verifies payment signature and fetches authoritative payment state from Razorpay API.
 * Never marks an order paid merely because frontend reports success.
 */
async function verifyAndCapturePayment({
  userId,
  internalOrderId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  if (!internalOrderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw createHttpError(
      "razorpay_order_id, razorpay_payment_id, razorpay_signature, and internalOrderId are required",
      400,
      "MISSING_PAYMENT_FIELDS"
    );
  }

  const order = await resolveOrder(internalOrderId);
  if (!order) {
    throw createHttpError("Order not found", 404, "ORDER_NOT_FOUND");
  }
  if (order.user_id !== userId) {
    throw createHttpError("You are not authorized to verify this order", 403, "FORBIDDEN");
  }

  const payment = await getPaymentByOrderAndRazorpayOrder(order.id, razorpayOrderId);
  if (!payment) {
    throw createHttpError(
      "Payment record does not match the specified order",
      400,
      "ORDER_PAYMENT_MISMATCH"
    );
  }

  const existingStatus = normalizePaymentStatus(payment.payment_status || payment.status);

  // Idempotent duplicate verification handling
  if (existingStatus === PAYMENT_STATUS.CAPTURED) {
    if (payment.razorpay_payment_id === razorpayPaymentId) {
      return {
        verified: true,
        alreadyVerified: true,
        orderId: order.id,
        orderNumber: order.order_number,
        orderStatus: order.order_status,
        paymentStatus: PAYMENT_STATUS.CAPTURED,
        payment: sanitizePayment(payment),
        message: "Payment already verified and confirmed.",
      };
    }
    throw createHttpError(
      "This order has already been paid with another transaction.",
      409,
      "ORDER_ALREADY_PAID"
    );
  }

  const secret = getRazorpayKeySecret();
  if (!secret) {
    throw createHttpError(
      "Razorpay payment verification is not configured on the server.",
      503,
      "RAZORPAY_NOT_CONFIGURED"
    );
  }

  // 1. Constant-time HMAC-SHA256 signature verification
  const isSignatureValid = verifyPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    secret,
  });

  if (!isSignatureValid) {
    throw createHttpError(
      "Payment signature verification failed. Payment could not be confirmed.",
      400,
      "INVALID_SIGNATURE"
    );
  }

  // 2. Authoritative server-side verification via Razorpay API
  const razorpay = getRazorpayInstance();
  let rzpPayment;
  try {
    rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);
  } catch (err) {
    console.error("Razorpay payments.fetch failed:", err?.error?.description || err?.message);
    throw createHttpError(
      "Unable to verify payment status with Razorpay right now. If money was deducted, your order will confirm automatically.",
      502,
      "RAZORPAY_FETCH_FAILED"
    );
  }

  if (!rzpPayment || rzpPayment.order_id !== payment.razorpay_order_id) {
    throw createHttpError(
      "Payment does not belong to this Razorpay order.",
      400,
      "PAYMENT_ORDER_MISMATCH"
    );
  }

  const expectedAmountPaise =
    payment.amount_paise !== null && payment.amount_paise !== undefined
      ? Number(payment.amount_paise)
      : toPaise(payment.amount);

  if (Number(rzpPayment.amount) !== expectedAmountPaise) {
    throw createHttpError(
      "Payment amount does not match the order total.",
      400,
      "AMOUNT_MISMATCH"
    );
  }

  const expectedCurrency = String(payment.currency || "INR").trim().toUpperCase();
  const actualCurrency = String(rzpPayment.currency || "").trim().toUpperCase();
  if (actualCurrency !== expectedCurrency) {
    throw createHttpError(
      "Payment currency does not match the order currency.",
      400,
      "CURRENCY_MISMATCH"
    );
  }

  const rzpStatus = String(rzpPayment.status || "").toLowerCase();
  let targetStatus = PAYMENT_STATUS.PENDING;
  if (rzpStatus === "captured") {
    targetStatus = PAYMENT_STATUS.CAPTURED;
  } else if (rzpStatus === "authorized") {
    targetStatus = PAYMENT_STATUS.AUTHORIZED;
  } else if (rzpStatus === "failed") {
    targetStatus = PAYMENT_STATUS.FAILED;
  }

  // 3. Transactionally update payment + order + clear cart if captured
  const client = await pool.connect();
  let txResult;
  try {
    await client.query("BEGIN");
    txResult = await applyPaymentUpdateInTransaction({
      client,
      paymentId: payment.id,
      nextStatus: targetStatus,
      razorpayPaymentId,
      razorpaySignature,
      paymentMethod: rzpPayment.method || "RAZORPAY",
      failureReason: rzpPayment.error_description || null,
      failureCode: rzpPayment.error_code || null,
      source: "verify",
      extraMetadata: {
        razorpayStatus: rzpStatus,
        bank: rzpPayment.bank || null,
        wallet: rzpPayment.wallet || null,
        vpa: rzpPayment.vpa || null,
        cardLast4: rzpPayment.card?.last4 || null,
      },
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") {
      throw createHttpError(
        "This payment ID has already been applied to another order.",
        409,
        "DUPLICATE_PAYMENT_ID"
      );
    }
    throw err;
  } finally {
    client.release();
  }

  if (txResult.newlyCaptured) {
    sendOrderConfirmationEmailAsync(order.id).catch(() => {});
  }

  const finalPayStatus = normalizePaymentStatus(txResult.payment.payment_status);

  if (finalPayStatus === PAYMENT_STATUS.FAILED) {
    throw createHttpError(
      rzpPayment.error_description || "Payment was declined by your bank or payment provider.",
      400,
      "PAYMENT_FAILED"
    );
  }

  return {
    verified: finalPayStatus === PAYMENT_STATUS.CAPTURED,
    alreadyVerified: Boolean(txResult.skipped && finalPayStatus === PAYMENT_STATUS.CAPTURED),
    pendingCapture: finalPayStatus === PAYMENT_STATUS.AUTHORIZED || finalPayStatus === PAYMENT_STATUS.PENDING,
    orderId: txResult.order.id,
    orderNumber: txResult.order.order_number,
    orderStatus: txResult.order.order_status,
    paymentStatus: finalPayStatus,
    payment: sanitizePayment(txResult.payment),
    message:
      finalPayStatus === PAYMENT_STATUS.CAPTURED
        ? "Payment verified and order confirmed!"
        : finalPayStatus === PAYMENT_STATUS.AUTHORIZED
          ? "Payment authorized and awaiting capture confirmation."
          : "Payment verification is pending. Please check back shortly.",
  };
}

/**
 * Reconciles an unpaid Razorpay order against Razorpay API (best effort).
 * Recovers orders when the customer closes the browser before /verify finishes.
 */
async function reconcileOrderPaymentIfNeeded(order, payments) {
  if (!isRazorpayConfigured()) return { reconciled: false, order, payments };

  const orderPayStatus = normalizePaymentStatus(order.payment_status);
  if (
    orderPayStatus === PAYMENT_STATUS.CAPTURED ||
    orderPayStatus === PAYMENT_STATUS.REFUNDED ||
    orderPayStatus === PAYMENT_STATUS.PARTIALLY_REFUNDED
  ) {
    return { reconciled: false, order, payments };
  }

  const candidates = payments.filter((p) => p.razorpay_order_id).slice(0, 3);
  if (candidates.length === 0) {
    return { reconciled: false, order, payments };
  }

  const razorpay = getRazorpayInstance();
  let newlyCaptured = false;

  for (const payment of candidates) {
    try {
      const rzpList = await razorpay.orders.fetchPayments(payment.razorpay_order_id);
      const items = Array.isArray(rzpList?.items) ? rzpList.items : [];

      const expectedPaise =
        payment.amount_paise !== null && payment.amount_paise !== undefined
          ? Number(payment.amount_paise)
          : toPaise(payment.amount);
      const expectedCurrency = String(payment.currency || "INR").trim().toUpperCase();

      const captured = items.find(
        (it) =>
          it.status === "captured" &&
          Number(it.amount) === expectedPaise &&
          String(it.currency || "").toUpperCase() === expectedCurrency
      );

      const authorized = !captured
        ? items.find(
            (it) =>
              it.status === "authorized" &&
              Number(it.amount) === expectedPaise &&
              String(it.currency || "").toUpperCase() === expectedCurrency
          )
        : null;

      const matched = captured || authorized;
      if (!matched) continue;

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const tx = await applyPaymentUpdateInTransaction({
          client,
          paymentId: payment.id,
          nextStatus: captured ? PAYMENT_STATUS.CAPTURED : PAYMENT_STATUS.AUTHORIZED,
          razorpayPaymentId: matched.id,
          paymentMethod: matched.method || "RAZORPAY",
          source: "reconciliation",
          extraMetadata: { razorpayStatus: matched.status },
        });
        await client.query("COMMIT");
        if (tx.newlyCaptured) {
          newlyCaptured = true;
        }
        if (captured) break;
      } catch (err) {
        await client.query("ROLLBACK");
        console.error("Reconciliation DB error:", err.message);
      } finally {
        client.release();
      }
    } catch (err) {
      // Transient gateway failure must not block reading current DB status
      console.warn("Razorpay reconciliation check skipped:", err?.message || "unavailable");
    }
  }

  if (newlyCaptured) {
    sendOrderConfirmationEmailAsync(order.id).catch(() => {});
  }

  const refreshedOrder = await resolveOrder(order.id);
  const refreshedPayments = await getPaymentsByOrderId(order.id);
  return { reconciled: true, order: refreshedOrder || order, payments: refreshedPayments };
}

/**
 * Fetches payment status for an order belonging to the authenticated user (or admin).
 */
async function getOrderPaymentStatus({ orderIdentifier, userId, isAdmin = false, reconcile = true }) {
  const order = await resolveOrder(orderIdentifier);
  if (!order) {
    throw createHttpError("Order not found", 404, "ORDER_NOT_FOUND");
  }
  if (order.user_id !== userId && !isAdmin) {
    throw createHttpError("You are not authorized to view this order", 403, "FORBIDDEN");
  }

  let currentOrder = order;
  let payments = await getPaymentsByOrderId(order.id);

  if (reconcile && String(order.payment_method || "").toUpperCase() === "RAZORPAY") {
    const result = await reconcileOrderPaymentIfNeeded(currentOrder, payments);
    currentOrder = result.order;
    payments = result.payments;
  }

  const latestPayment = payments[0] || null;
  const orderPaymentStatus = normalizePaymentStatus(currentOrder.payment_status);

  return {
    orderId: currentOrder.id,
    orderNumber: currentOrder.order_number,
    orderStatus: currentOrder.order_status,
    paymentMethod: currentOrder.payment_method,
    paymentStatus: orderPaymentStatus,
    totalAmount: Number(currentOrder.total_amount),
    totalAmountPaise:
      currentOrder.total_amount_paise !== null && currentOrder.total_amount_paise !== undefined
        ? Number(currentOrder.total_amount_paise)
        : toPaise(currentOrder.total_amount),
    currency: (currentOrder.currency || "INR").trim(),
    canRetry:
      String(currentOrder.payment_method || "").toUpperCase() === "RAZORPAY" &&
      !["CAPTURED", "REFUNDED", "PARTIALLY_REFUNDED", "AUTHORIZED"].includes(orderPaymentStatus) &&
      !["cancelled", "delivered", "returned"].includes(String(currentOrder.order_status || "").toLowerCase()),
    latestPayment: sanitizePayment(latestPayment),
    payments: payments.map(sanitizePayment),
  };
}

/**
 * Allows customer to retry payment for an eligible unpaid/failed Razorpay order.
 * Never creates duplicate orders or duplicate successful payments.
 */
async function retryRazorpayPayment({ orderIdentifier, userId }) {
  const razorpay = getRazorpayInstance();
  const keyId = getRazorpayKeyId();

  const order = await resolveOrder(orderIdentifier);
  if (!order) {
    throw createHttpError("Order not found", 404, "ORDER_NOT_FOUND");
  }
  if (order.user_id !== userId) {
    throw createHttpError("You are not authorized to pay for this order", 403, "FORBIDDEN");
  }
  if (String(order.payment_method || "").toUpperCase() !== "RAZORPAY") {
    throw createHttpError("Payment retry is only available for online Razorpay orders.", 400, "NOT_RAZORPAY_ORDER");
  }
  if (["cancelled", "delivered", "returned"].includes(String(order.order_status || "").toLowerCase())) {
    throw createHttpError("This order is no longer eligible for payment.", 400, "ORDER_NOT_ELIGIBLE");
  }

  let payments = await getPaymentsByOrderId(order.id);
  // First reconcile with Razorpay so we never charge twice if payment actually succeeded
  const rec = await reconcileOrderPaymentIfNeeded(order, payments);
  const currentOrder = rec.order;
  payments = rec.payments;

  const currentPayStatus = normalizePaymentStatus(currentOrder.payment_status);
  if (currentPayStatus === PAYMENT_STATUS.CAPTURED) {
    return {
      alreadyPaid: true,
      internalOrderId: currentOrder.id,
      orderNumber: currentOrder.order_number,
      paymentStatus: PAYMENT_STATUS.CAPTURED,
      orderStatus: currentOrder.order_status,
      message: "This order has already been paid.",
    };
  }
  if (currentPayStatus === PAYMENT_STATUS.AUTHORIZED) {
    throw createHttpError(
      "A payment is already authorized and awaiting confirmation for this order.",
      409,
      "PAYMENT_AUTHORIZED"
    );
  }
  if (
    currentPayStatus === PAYMENT_STATUS.REFUNDED ||
    currentPayStatus === PAYMENT_STATUS.PARTIALLY_REFUNDED
  ) {
    throw createHttpError("This order cannot be paid again.", 409, "ORDER_REFUNDED");
  }

  const amountPaise =
    currentOrder.total_amount_paise !== null && currentOrder.total_amount_paise !== undefined
      ? Number(currentOrder.total_amount_paise)
      : toPaise(currentOrder.total_amount);

  if (amountPaise < MIN_RAZORPAY_AMOUNT_PAISE) {
    throw createHttpError("Invalid order amount for online payment.", 400, "AMOUNT_TOO_LOW");
  }

  let addressObj = null;
  try {
    addressObj =
      typeof currentOrder.shipping_address === "string"
        ? JSON.parse(currentOrder.shipping_address)
        : currentOrder.shipping_address;
  } catch {
    addressObj = null;
  }

  const customer = getCustomerInfo(
    { name: currentOrder.customer_name, email: currentOrder.customer_email, phone: currentOrder.customer_phone },
    addressObj ? { full_name: addressObj.fullName || addressObj.full_name, phone_number: addressObj.phoneNumber || addressObj.phone_number } : null
  );

  // Check if latest Razorpay order can still be reused
  const latest = payments.find((p) => p.razorpay_order_id);
  if (
    latest &&
    ["CREATED", "PENDING"].includes(normalizePaymentStatus(latest.payment_status)) &&
    Number(latest.amount_paise || toPaise(latest.amount)) === amountPaise
  ) {
    try {
      const rzpExisting = await razorpay.orders.fetch(latest.razorpay_order_id);
      if (rzpExisting && ["created", "attempted"].includes(String(rzpExisting.status).toLowerCase())) {
        return {
          alreadyPaid: false,
          reused: true,
          internalOrderId: currentOrder.id,
          orderNumber: currentOrder.order_number,
          razorpayOrderId: latest.razorpay_order_id,
          razorpayKeyId: keyId,
          amount: amountPaise,
          amountPaise,
          amountRupees: toRupees(amountPaise),
          currency: (currentOrder.currency || "INR").trim(),
          customer,
        };
      }
    } catch {
      // Fall through to create a fresh Razorpay order
    }
  }

  // Create a new Razorpay order for the same internal order
  let rzpOrder;
  try {
    rzpOrder = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: `${currentOrder.order_number}-R${payments.length + 1}`,
      notes: {
        internalOrderId: String(currentOrder.id),
        orderNumber: currentOrder.order_number,
        userId: String(userId),
        retryAttempt: String(payments.length + 1),
      },
    });
  } catch (err) {
    console.error("Razorpay retry order creation failed:", err?.error?.description || err?.message);
    throw createHttpError(
      "Unable to start payment retry right now. Please try again shortly.",
      502,
      "RAZORPAY_ORDER_FAILED"
    );
  }

  await query(
    `INSERT INTO payments (
       order_id, user_id, provider, provider_reference, razorpay_order_id,
       amount, amount_paise, currency, payment_method, payment_status, status,
       created_at, updated_at
     ) VALUES (
       $1, $2, 'RAZORPAY', $3, $3,
       $4, $5, 'INR', 'RAZORPAY', 'CREATED', 'created',
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     )`,
    [currentOrder.id, userId, rzpOrder.id, toRupees(amountPaise), amountPaise]
  );

  return {
    alreadyPaid: false,
    reused: false,
    internalOrderId: currentOrder.id,
    orderNumber: currentOrder.order_number,
    razorpayOrderId: rzpOrder.id,
    razorpayKeyId: keyId,
    amount: Number(rzpOrder.amount),
    amountPaise: Number(rzpOrder.amount),
    amountRupees: toRupees(rzpOrder.amount),
    currency: rzpOrder.currency || "INR",
    customer,
  };
}

/**
 * Records frontend-reported payment failure or checkout cancellation safely.
 * NEVER marks an order as paid and NEVER downgrades CAPTURED/AUTHORIZED/REFUNDED payments.
 */
async function recordPaymentFailure({
  userId,
  internalOrderId,
  razorpayOrderId,
  razorpayPaymentId = null,
  reason = "Payment was cancelled or failed",
  code = null,
}) {
  if (!internalOrderId) {
    throw createHttpError("internalOrderId is required", 400, "MISSING_ORDER_ID");
  }

  const order = await resolveOrder(internalOrderId);
  if (!order) {
    throw createHttpError("Order not found", 404, "ORDER_NOT_FOUND");
  }
  if (order.user_id !== userId) {
    throw createHttpError("You are not authorized to update this order", 403, "FORBIDDEN");
  }

  const payments = await getPaymentsByOrderId(order.id);
  const payment = razorpayOrderId
    ? payments.find((p) => p.razorpay_order_id === razorpayOrderId)
    : payments[0];

  if (!payment) {
    throw createHttpError("Matching payment record not found", 404, "PAYMENT_NOT_FOUND");
  }

  const currentStatus = normalizePaymentStatus(payment.payment_status || payment.status);
  // Protect captured, authorized, or refunded payments from frontend interference
  if (["CAPTURED", "AUTHORIZED", "REFUNDED", "PARTIALLY_REFUNDED"].includes(currentStatus)) {
    return {
      updated: false,
      orderId: order.id,
      orderNumber: order.order_number,
      paymentStatus: normalizePaymentStatus(order.payment_status),
      orderStatus: order.order_status,
      message: "Payment is already confirmed or awaiting capture and was not modified.",
    };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tx = await applyPaymentUpdateInTransaction({
      client,
      paymentId: payment.id,
      nextStatus: PAYMENT_STATUS.FAILED,
      razorpayPaymentId: razorpayPaymentId || null,
      failureReason: sanitizeText(reason, 500) || "Payment failed or cancelled",
      failureCode: sanitizeText(code, 100),
      source: "client_failure_report",
    });
    await client.query("COMMIT");

    return {
      updated: tx.updated,
      orderId: tx.order.id,
      orderNumber: tx.order.order_number,
      paymentStatus: normalizePaymentStatus(tx.order.payment_status),
      orderStatus: tx.order.order_status,
      payment: sanitizePayment(tx.payment),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Processes Razorpay webhook events securely with:
 * - Raw-body HMAC-SHA256 signature verification
 * - Persistent event-ID idempotency log
 * - Transactional state transitions that prevent out-of-order downgrades
 */
async function processWebhookEvent({ rawBody, signature, eventIdHeader }) {
  const webhookSecret = getRazorpayWebhookSecret();
  if (!webhookSecret) {
    throw createHttpError(
      "Razorpay webhook secret is not configured.",
      503,
      "WEBHOOK_NOT_CONFIGURED"
    );
  }

  if (!rawBody || (Buffer.isBuffer(rawBody) && rawBody.length === 0)) {
    throw createHttpError("Empty webhook payload", 400, "EMPTY_PAYLOAD");
  }

  const isValid = verifyWebhookSignature({
    rawBody,
    signature,
    secret: webhookSecret,
  });

  if (!isValid) {
    throw createHttpError("Invalid webhook signature", 400, "INVALID_WEBHOOK_SIGNATURE");
  }

  let event;
  try {
    const rawStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody);
    event = JSON.parse(rawStr);
  } catch {
    throw createHttpError("Malformed JSON webhook payload", 400, "INVALID_JSON");
  }

  const eventType = String(event?.event || "").trim();
  if (!eventType) {
    throw createHttpError("Missing event type in webhook payload", 400, "MISSING_EVENT_TYPE");
  }

  const paymentEntity = event?.payload?.payment?.entity || null;
  const orderEntity = event?.payload?.order?.entity || null;
  const refundEntity = event?.payload?.refund?.entity || null;

  const rzpOrderId = paymentEntity?.order_id || orderEntity?.id || null;
  const rzpPaymentId = paymentEntity?.id || refundEntity?.payment_id || null;
  const eventId =
    (eventIdHeader && String(eventIdHeader).trim()) || computeFallbackEventId(rawBody);

  // Atomically claim event ID for idempotent processing
  const claimRes = await query(
    `INSERT INTO payment_webhook_events (
       event_id, event_type, razorpay_order_id, razorpay_payment_id, payload, processing_status
     ) VALUES ($1, $2, $3, $4, $5, 'RECEIVED')
     ON CONFLICT (event_id) DO NOTHING
     RETURNING id`,
    [eventId, eventType, rzpOrderId, rzpPaymentId, JSON.stringify(event)]
  );

  let webhookLogId;
  if (claimRes.rows.length === 0) {
    // Allow retry ONLY if previous attempt explicitly FAILED
    const existingEvent = await query(
      `SELECT id, processing_status FROM payment_webhook_events WHERE event_id = $1`,
      [eventId]
    );
    const prev = existingEvent.rows[0];
    if (prev && prev.processing_status === "FAILED") {
      await query(
        `UPDATE payment_webhook_events
         SET processing_status = 'RECEIVED', error_message = NULL
         WHERE id = $1`,
        [prev.id]
      );
      webhookLogId = prev.id;
    } else {
      return {
        received: true,
        duplicate: true,
        eventId,
        eventType,
        processingStatus: prev?.processing_status || "PROCESSED",
      };
    }
  } else {
    webhookLogId = claimRes.rows[0].id;
  }

  let newlyCapturedOrderId = null;
  let finalLogStatus = "PROCESSED";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Locate matching payment row
    let paymentRow = null;
    if (rzpOrderId) {
      const r = await client.query(
        `SELECT * FROM payments WHERE razorpay_order_id = $1 FOR UPDATE`,
        [rzpOrderId]
      );
      paymentRow = r.rows[0] || null;
    }
    if (!paymentRow && rzpPaymentId) {
      const r = await client.query(
        `SELECT * FROM payments WHERE razorpay_payment_id = $1 FOR UPDATE`,
        [rzpPaymentId]
      );
      paymentRow = r.rows[0] || null;
    }

    const supportedEvents = new Set([
      "payment.authorized",
      "payment.captured",
      "payment.failed",
      "order.paid",
      "refund.created",
      "refund.processed",
    ]);

    if (!supportedEvents.has(eventType)) {
      finalLogStatus = "IGNORED";
    } else if (!paymentRow) {
      finalLogStatus = "UNMATCHED";
    } else {
      const expectedPaise =
        paymentRow.amount_paise !== null && paymentRow.amount_paise !== undefined
          ? Number(paymentRow.amount_paise)
          : toPaise(paymentRow.amount);
      const expectedCurrency = String(paymentRow.currency || "INR").trim().toUpperCase();

      const assertAmountAndCurrency = (entity) => {
        if (!entity) return true;
        if (entity.amount !== undefined && entity.amount !== null) {
          if (Number(entity.amount) !== expectedPaise) {
            throw createHttpError("Webhook amount mismatch", 400, "AMOUNT_MISMATCH");
          }
        }
        if (entity.currency) {
          if (String(entity.currency).trim().toUpperCase() !== expectedCurrency) {
            throw createHttpError("Webhook currency mismatch", 400, "CURRENCY_MISMATCH");
          }
        }
        return true;
      };

      if (eventType === "payment.authorized") {
        assertAmountAndCurrency(paymentEntity);
        await applyPaymentUpdateInTransaction({
          client,
          paymentId: paymentRow.id,
          nextStatus: PAYMENT_STATUS.AUTHORIZED,
          razorpayPaymentId: paymentEntity?.id || null,
          paymentMethod: paymentEntity?.method || "RAZORPAY",
          source: `webhook:${eventType}`,
          extraMetadata: { lastWebhookEventId: eventId },
        });
      } else if (eventType === "payment.captured" || eventType === "order.paid") {
        assertAmountAndCurrency(paymentEntity || orderEntity);
        const tx = await applyPaymentUpdateInTransaction({
          client,
          paymentId: paymentRow.id,
          nextStatus: PAYMENT_STATUS.CAPTURED,
          razorpayPaymentId: paymentEntity?.id || null,
          paymentMethod: paymentEntity?.method || paymentRow.payment_method || "RAZORPAY",
          source: `webhook:${eventType}`,
          extraMetadata: { lastWebhookEventId: eventId },
        });
        if (tx.newlyCaptured) {
          newlyCapturedOrderId = tx.order.id;
        }
      } else if (eventType === "payment.failed") {
        await applyPaymentUpdateInTransaction({
          client,
          paymentId: paymentRow.id,
          nextStatus: PAYMENT_STATUS.FAILED,
          razorpayPaymentId: paymentEntity?.id || null,
          paymentMethod: paymentEntity?.method || null,
          failureReason:
            paymentEntity?.error_description ||
            paymentEntity?.error_reason ||
            "Payment failed",
          failureCode: paymentEntity?.error_code || null,
          source: `webhook:${eventType}`,
          extraMetadata: { lastWebhookEventId: eventId },
        });
      } else if (eventType === "refund.created") {
        // Log refund initiation without changing CAPTURED status yet
        await client.query(
          `INSERT INTO order_status_history (order_id, status, old_status, new_status, notes, note, actor_type)
           SELECT order_id, order_status, order_status, order_status, $2, $2, 'system'
           FROM orders WHERE id = $1`,
          [
            paymentRow.order_id,
            `Refund initiated (${refundEntity?.id || "pending"}) for ₹${toRupees(refundEntity?.amount || 0).toFixed(2)}`,
          ]
        );
        await client.query(
          `UPDATE payments
           SET metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [
            paymentRow.id,
            JSON.stringify({
              lastRefundId: refundEntity?.id || null,
              lastRefundStatus: "created",
              lastWebhookEventId: eventId,
            }),
          ]
        );
      } else if (eventType === "refund.processed") {
        const refundAmt = Number(refundEntity?.amount || 0);
        const refundId = refundEntity?.id || eventId;
        await applyPaymentUpdateInTransaction({
          client,
          paymentId: paymentRow.id,
          nextStatus: PAYMENT_STATUS.PARTIALLY_REFUNDED, // applyPaymentUpdateInTransaction promotes to REFUNDED when full amount refunded
          refundEventId: refundId,
          refundAmountPaise: refundAmt,
          source: `webhook:${eventType}`,
          extraMetadata: { lastRefundId: refundId, lastRefundStatus: "processed" },
        });
      }
    }

    await client.query(
      `UPDATE payment_webhook_events
       SET processing_status = $1, processed_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [finalLogStatus, webhookLogId]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    await query(
      `UPDATE payment_webhook_events
       SET processing_status = 'FAILED', error_message = $1
       WHERE id = $2`,
      [sanitizeText(err.message, 500), webhookLogId]
    ).catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (newlyCapturedOrderId) {
    sendOrderConfirmationEmailAsync(newlyCapturedOrderId).catch(() => {});
  }

  return {
    received: true,
    duplicate: false,
    eventId,
    eventType,
    processingStatus: finalLogStatus,
  };
}

module.exports = {
  getPublicConfig,
  createRazorpayOrderForUserCart,
  verifyAndCapturePayment,
  getOrderPaymentStatus,
  retryRazorpayPayment,
  recordPaymentFailure,
  processWebhookEvent,
  applyPaymentUpdateInTransaction,
};
