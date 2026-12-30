const express = require("express");
const { query } = require("../config/db");
const { authenticateToken } = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/adminMiddleware");
const { createOrder, sendOrderConfirmationEmailAsync } = require("../services/orderService");
const { sanitizePayment, normalizePaymentStatus } = require("../models/payment.model");

const router = express.Router();

/**
 * @route   GET /api/orders
 * @desc    Fetch past orders for authenticated user
 */
router.get("/", authenticateToken, async (req, res) => {
  try {
    const ordersRes = await query(
      `SELECT o.id, o.order_number, o.total_amount, o.subtotal, o.delivery_fee, o.discount_amount, o.promo_code,
              o.order_status as status, o.payment_method, o.payment_status, o.shipping_address, o.created_at,
              lp.razorpay_order_id, lp.razorpay_payment_id, lp.failure_reason
       FROM orders o
       LEFT JOIN LATERAL (
         SELECT razorpay_order_id, razorpay_payment_id, failure_reason
         FROM payments p
         WHERE p.order_id = o.id
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT 1
       ) lp ON TRUE
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC;`,
      [req.user.userId],
    );

    const orders = [];

    for (const order of ordersRes.rows) {
      const itemsRes = await query(
        `SELECT oi.id, oi.quantity, oi.price, oi.unit_price, oi.size, oi.product_name,
                i.id as item_id, i.name, i.image_url, i.type
         FROM order_items oi
         LEFT JOIN items i ON oi.item_id = i.id
         WHERE oi.order_id = $1;`,
        [order.id],
      );

      orders.push({
        id: order.id,
        orderNumber: order.order_number,
        totalAmount: parseFloat(order.total_amount),
        subtotal: parseFloat(order.subtotal || order.total_amount),
        discountAmount: parseFloat(order.discount_amount || 0),
        promoCode: order.promo_code || null,
        status: order.status || order.order_status,
        paymentMethod: order.payment_method,
        paymentStatus: normalizePaymentStatus(order.payment_status),
        razorpayOrderId: order.razorpay_order_id || null,
        razorpayPaymentId: order.razorpay_payment_id || null,
        paymentFailureReason: order.failure_reason || null,
        shippingAddress: order.shipping_address,
        createdAt: order.created_at,
        items: itemsRes.rows.map((item) => ({
          id: item.id,
          itemId: item.item_id,
          name: item.product_name || item.name,
          image: item.image_url,
          price: parseFloat(item.unit_price || item.price || 0),
          quantity: item.quantity,
          size: item.size,
          type: item.type,
        })),
      });
    }

    res.json({
      success: true,
      orders,
    });
  } catch (error) {
    console.error("Error fetching orders:", error);
    res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

/**
 * @route   GET /api/orders/my-orders
 * @desc    Retrieve the authenticated user's orders (alias)
 */
router.get("/my-orders", authenticateToken, async (req, res) => {
  try {
    const ordersRes = await query(
      `SELECT o.id, o.order_number, o.total_amount, o.order_status as status, o.payment_method, o.payment_status,
              o.shipping_address, o.created_at, o.address_id,
              lp.razorpay_order_id, lp.razorpay_payment_id, lp.failure_reason
       FROM orders o
       LEFT JOIN LATERAL (
         SELECT razorpay_order_id, razorpay_payment_id, failure_reason
         FROM payments p
         WHERE p.order_id = o.id
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT 1
       ) lp ON TRUE
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC;`,
      [req.user.userId],
    );

    const orders = [];

    for (const order of ordersRes.rows) {
      const itemsRes = await query(
        `SELECT oi.id, oi.quantity, oi.unit_price, oi.price, oi.size, oi.product_name, oi.manufacturer_id,
                i.id as item_id, i.image_url
         FROM order_items oi
         LEFT JOIN items i ON oi.item_id = i.id
         WHERE oi.order_id = $1;`,
        [order.id],
      );

      const fulfillmentsRes = await query(
        `SELECT of.*, md.shop_name 
         FROM order_fulfillments of
         LEFT JOIN manufacturer_details md ON of.manufacturer_id = md.id
         WHERE of.order_id = $1;`,
        [order.id],
      );

      orders.push({
        id: order.id,
        orderNumber: order.order_number,
        totalAmount: parseFloat(order.total_amount),
        status: order.status,
        paymentMethod: order.payment_method,
        paymentStatus: normalizePaymentStatus(order.payment_status),
        razorpayOrderId: order.razorpay_order_id || null,
        razorpayPaymentId: order.razorpay_payment_id || null,
        paymentFailureReason: order.failure_reason || null,
        shippingAddress: order.shipping_address,
        createdAt: order.created_at,
        items: itemsRes.rows.map((item) => ({
          id: item.id,
          itemId: item.item_id,
          name: item.product_name,
          image: item.image_url,
          price: parseFloat(item.unit_price || item.price || 0),
          quantity: item.quantity,
          size: item.size,
          manufacturerId: item.manufacturer_id,
        })),
        fulfillments: fulfillmentsRes.rows,
      });
    }

    res.json({
      success: true,
      orders,
    });
  } catch (error) {
    console.error("Error fetching orders:", error);
    res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

/**
 * @route   GET /api/orders/admin/all
 * @desc    Fetch all orders with payment status details for Admin Portal
 * @access  Admin
 */
router.get("/admin/all", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const ordersRes = await query(
      `SELECT o.id, o.order_number, o.user_id, o.total_amount, o.subtotal, o.delivery_fee,
              o.discount_amount, o.promo_code, o.currency, o.status, o.order_status,
              o.payment_method, o.payment_status, o.shipping_address, o.created_at, o.updated_at,
              u.name as customer_name, u.email as customer_email, u.phone as customer_phone,
              lp.razorpay_order_id, lp.razorpay_payment_id, lp.payment_status as latest_payment_status,
              lp.payment_method as latest_payment_method, lp.failure_reason, lp.refunded_amount_paise
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT razorpay_order_id, razorpay_payment_id, payment_status, payment_method,
                failure_reason, refunded_amount_paise
         FROM payments p
         WHERE p.order_id = o.id
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT 1
       ) lp ON TRUE
       ORDER BY o.created_at DESC
       LIMIT $1`,
      [limit],
    );

    const orders = ordersRes.rows.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      userId: o.user_id,
      customerName: o.customer_name || "Customer",
      customerEmail: o.customer_email || "",
      customerPhone: o.customer_phone || "",
      totalAmount: parseFloat(o.total_amount || 0),
      subtotal: parseFloat(o.subtotal || o.total_amount || 0),
      discountAmount: parseFloat(o.discount_amount || 0),
      promoCode: o.promo_code || null,
      currency: (o.currency || "INR").trim(),
      orderStatus: String(o.order_status || "pending").toLowerCase(),
      paymentMethod: o.payment_method || "COD",
      paymentStatus: normalizePaymentStatus(o.payment_status),
      razorpayOrderId: o.razorpay_order_id || null,
      razorpayPaymentId: o.razorpay_payment_id || null,
      paymentFailureReason: o.failure_reason || null,
      refundedAmountPaise: Number(o.refunded_amount_paise || 0),
      shippingAddress: o.shipping_address,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    }));

    return res.json({ success: true, orders, total: orders.length });
  } catch (error) {
    console.error("Error fetching admin orders:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

/**
 * @route   GET /api/orders/:orderId
 * @desc    Retrieve an order's details (supports numeric id or order_number)
 */
router.get("/:orderId", authenticateToken, async (req, res) => {
  try {
    const rawId = String(req.params.orderId || "").trim();
    const isNumeric = /^\d+$/.test(rawId);

    const orderRes = await query(
      `SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       WHERE ${isNumeric ? "o.id = $1" : "UPPER(o.order_number) = UPPER($1)"}`,
      [isNumeric ? parseInt(rawId, 10) : rawId],
    );

    if (orderRes.rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    const order = orderRes.rows[0];

    // Check authorization
    if (order.user_id !== req.user.userId && !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    const itemsRes = await query(
      `SELECT oi.*, i.image_url, md.shop_name, md.owner_name, md.personal_number
       FROM order_items oi
       LEFT JOIN items i ON oi.item_id = i.id
       LEFT JOIN manufacturer_details md ON oi.manufacturer_id = md.id
       WHERE oi.order_id = $1`,
      [order.id],
    );

    const fulfillmentsRes = await query(
      `SELECT of.*, md.shop_name, md.owner_name, md.personal_number
       FROM order_fulfillments of
       LEFT JOIN manufacturer_details md ON of.manufacturer_id = md.id
       WHERE of.order_id = $1`,
      [order.id],
    );

    const [historyRes, paymentsRes, shipmentsRes] = await Promise.all([
      query(
        `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`,
        [order.id],
      ),
      query(
        `SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at ASC`,
        [order.id],
      ),
      query(
        `SELECT s.*, sup.name as supplier_name, sup.contact_email, sup.contact_phone
         FROM shipments s
         LEFT JOIN suppliers sup ON s.supplier_id = sup.id
         WHERE s.order_id = $1 ORDER BY s.created_at ASC`,
        [order.id],
      ),
    ]);

    res.json({
      success: true,
      order: {
        ...order,
        payment_status: normalizePaymentStatus(order.payment_status),
        items: itemsRes.rows,
        fulfillments: fulfillmentsRes.rows,
        statusHistory: historyRes.rows,
        payments: paymentsRes.rows.map(sanitizePayment),
        shipments: shipmentsRes.rows,
      },
    });
  } catch (error) {
    console.error("Error fetching order:", error);
    res.status(500).json({ success: false, message: "Failed to fetch order" });
  }
});

/**
 * @route   GET /api/orders/:orderId/tracking
 * @desc    Retrieve tracking information and status history
 */
router.get("/:orderId/tracking", authenticateToken, async (req, res) => {
  try {
    const rawId = String(req.params.orderId || "").trim();
    const isNumeric = /^\d+$/.test(rawId);

    const orderRes = await query(
      `SELECT o.*
       FROM orders o
       WHERE ${isNumeric ? "o.id = $1" : "UPPER(o.order_number) = UPPER($1)"}`,
      [isNumeric ? parseInt(rawId, 10) : rawId]
    );

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const order = orderRes.rows[0];
    if (order.user_id !== req.user.userId && !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    const fulfillmentsRes = await query(
      `SELECT of.*, md.shop_name 
       FROM order_fulfillments of
       LEFT JOIN manufacturer_details md ON of.manufacturer_id = md.id
       WHERE of.order_id = $1`,
      [order.id],
    );

    const historyRes = await query(
      `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`,
      [order.id],
    );

    res.json({
      success: true,
      tracking: {
        orderNumber: order.order_number,
        overallStatus: order.order_status,
        paymentStatus: order.payment_status,
        fulfillments: fulfillmentsRes.rows,
        history: historyRes.rows,
      },
    });
  } catch (error) {
    console.error("Error fetching tracking:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch tracking" });
  }
});

/**
 * @route   POST /api/orders
 * @desc    Place a new order from active cart items
 */
router.post("/", authenticateToken, async (req, res) => {
  try {
    const {
      items,
      shippingAddress,
      paymentMethod,
      addressId,
      customerNotes,
      promoCode,
    } = req.body;

    if (!items || items.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "Cart items are required" });
    }

    if (!addressId && !shippingAddress) {
      return res
        .status(400)
        .json({ success: false, message: "Delivery address is required" });
    }

    let shippingAddressParsed = null;
    try {
      shippingAddressParsed =
        typeof shippingAddress === "string"
          ? JSON.parse(shippingAddress)
          : shippingAddress;
    } catch {
      shippingAddressParsed = null;
    }

    const resolvedAddressId = addressId || shippingAddressParsed?.addressId;
    if (!resolvedAddressId) {
      return res
        .status(400)
        .json({ success: false, message: "Valid delivery address ID is required" });
    }

    // Security: Online Razorpay payments MUST go through /api/payments/create-order and /verify
    const normalizedMethod = String(paymentMethod || "COD").trim().toUpperCase();
    if (normalizedMethod !== "COD" && normalizedMethod !== "CASH ON DELIVERY") {
      return res.status(400).json({
        success: false,
        code: "USE_PAYMENT_GATEWAY",
        message: "Online payments must be initiated through /api/payments/create-order",
      });
    }

    const result = await createOrder({
      userId: req.user.userId,
      addressId: resolvedAddressId,
      items,
      paymentMethod: "COD",
      customerNotes,
      promoCode,
    });

    sendOrderConfirmationEmailAsync(result.orderId).catch(() => {});

    res.status(201).json({
      success: true,
      message: "Order placed successfully!",
      orderNumber: result.orderNumber,
      orderId: result.orderId,
      totalAmount: result.totalAmount,
      subtotal: result.subtotal,
      discountAmount: result.discountAmount,
      promoCode: result.promoCode,
      paymentMethod: result.paymentMethod,
      paymentStatus: result.paymentStatus,
      orderStatus: result.status,
    });
  } catch (error) {
    console.error("Error creating order:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to place order",
    });
  }
});

/**
 * @route   PATCH /api/admin/orders/:orderId/status
 * @desc    Update order status for authorized administrators
 */
router.patch(
  "/admin/orders/:orderId/status",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const { status, notes, fulfillmentId, trackingNumber, courierName } =
        req.body;

      const orderRes = await query("SELECT * FROM orders WHERE id = $1", [
        req.params.orderId,
      ]);
      if (orderRes.rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, message: "Order not found" });
      }

      const validStatuses = [
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "returned",
      ];
      if (status && !validStatuses.includes(status)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid status" });
      }

      if (status) {
        await query(
          "UPDATE orders SET order_status = $1, status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3",
          [
            status,
            status.charAt(0).toUpperCase() + status.slice(1),
            req.params.orderId,
          ],
        );

        await query(
          `INSERT INTO order_status_history (order_id, status, old_status, new_status, notes, note, actor_type, actor_id)
         VALUES ($1, $2, $3, $2, $4, $4, $5, $6)`,
          [
            req.params.orderId,
            status,
            orderRes.rows[0].order_status || orderRes.rows[0].status || "pending",
            notes || `Status updated to ${status}`,
            "admin",
            req.user.userId,
          ],
        );

        // Also update shipments status
        await query(
          `UPDATE shipments SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE order_id = $2`,
          [status, req.params.orderId],
        );
      }

      if (fulfillmentId) {
        const updates = [];
        const params = [];
        let idx = 1;

        if (status === "shipped") {
          updates.push(
            `fulfillment_status = $${idx++}`,
            `shipped_at = CURRENT_TIMESTAMP`,
          );
          params.push(status);
        } else if (status === "delivered") {
          updates.push(
            `fulfillment_status = $${idx++}`,
            `delivered_at = CURRENT_TIMESTAMP`,
          );
          params.push(status);
        } else if (status) {
          updates.push(`fulfillment_status = $${idx++}`);
          params.push(status);
        }

        if (trackingNumber) {
          updates.push(`tracking_number = $${idx++}`);
          params.push(trackingNumber);
        }
        if (courierName) {
          updates.push(`courier_name = $${idx++}`);
          params.push(courierName);
        }
        updates.push(`updated_at = CURRENT_TIMESTAMP`);

        params.push(fulfillmentId);
        await query(
          `UPDATE order_fulfillments SET ${updates.join(", ")} WHERE id = $${idx}`,
          params,
        );
      }

      res.json({ success: true, message: "Order updated successfully" });
    } catch (error) {
      console.error("Error updating order:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to update order" });
    }
  },
);

module.exports = router;
