"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

// Configure test secrets before loading modules
process.env.RAZORPAY_KEY_ID = "rzp_test_khushizone123";
process.env.RAZORPAY_KEY_SECRET = "test_key_secret_abc123";
process.env.RAZORPAY_WEBHOOK_SECRET = "test_webhook_secret_xyz789";
process.env.JWT_ACCESS_SECRET = "test_jwt_secret_for_payment_tests";

const db = require("../src/config/db");
let activeDb = null;
const origDbQuery = db.query;
const origPoolConnect = db.pool.connect;
db.query = (...args) => (activeDb ? activeDb.query(...args) : origDbQuery(...args));
db.pool.connect = (...args) => (activeDb ? activeDb.connect(...args) : origPoolConnect(...args));

// Silence outbound email notifications BEFORE importing services that destructure it
const emailService = require("../src/services/emailService");
emailService.sendOrderNotificationEmail = async () => ({ skipped: true });

const { setRazorpayInstanceForTesting } = require("../src/config/razorpay");
const {
  verifyPaymentSignature,
  verifyWebhookSignature,
} = require("../src/utils/razorpaySignature");
const {
  canTransitionPaymentStatus,
  normalizePaymentStatus,
} = require("../src/models/payment.model");
const paymentRoutes = require("../src/routes/paymentRoutes");
const orderRoutes = require("../src/routes/orderRoutes");

// ─── In-memory PostgreSQL State Mock ──────────────────────────────────────────

function createMockDb() {
  const state = {
    users: [
      { id: 1, name: "Khushi", email: "khushi@example.com", phone: "9876543210", is_admin: false },
      { id: 2, name: "Other User", email: "other@example.com", phone: "9999999999", is_admin: false },
      { id: 99, name: "Admin", email: "admin@example.com", phone: "9000000000", is_admin: true },
    ],
    addresses: [
      {
        id: 10,
        user_id: 1,
        full_name: "Khushi Sharma",
        phone_number: "9876543210",
        address_line1: "42 MG Road",
        city: "Jaipur",
        state: "Rajasthan",
        postal_code: "302001",
        country: "India",
      },
      {
        id: 20,
        user_id: 2,
        full_name: "Other Person",
        phone_number: "9999999999",
        address_line1: "1 Main St",
        city: "Delhi",
        state: "Delhi",
        postal_code: "110001",
        country: "India",
      },
    ],
    items: [
      {
        id: 101,
        name: "Anarkali Kurta Set",
        price: "1999.00",
        sizes: ["XS", "S", "M", "L", "XL"],
        sku: "KZ-ANK-101",
        is_active: true,
        stock_status: "in_stock",
        manufacturer_id: 1,
        cod_allowed: true,
        manufacturer_active: true,
      },
      {
        id: 102,
        name: "Festive Dupatta",
        price: "500.00",
        sizes: ["Free Size", "M"],
        sku: "KZ-DUP-102",
        is_active: true,
        stock_status: "in_stock",
        manufacturer_id: 1,
        cod_allowed: true,
        manufacturer_active: true,
      },
    ],
    cart_items: [
      { id: 1, user_id: 1, item_id: 101, quantity: 1, size: "M" },
    ],
    promo_codes: [
      {
        id: 50,
        code: "WELCOME200",
        discount_type: "FIXED",
        discount_value: "200.00",
        max_discount: null,
        min_order_amount: "1000.00",
        usage_limit: 100,
        usage_count: 0,
        per_user_limit: 1,
        start_date: new Date(Date.now() - 86400000).toISOString(),
        expiry_date: new Date(Date.now() + 86400000 * 30).toISOString(),
        is_active: true,
      },
    ],
    promo_code_usage: [],
    orders: [],
    order_items: [],
    payments: [],
    order_fulfillments: [],
    shipments: [],
    order_status_history: [],
    payment_webhook_events: [],
    nextIds: {
      orders: 1,
      order_items: 1,
      payments: 1,
      order_status_history: 1,
      webhook: 1,
      promo_usage: 1,
    },
  };

  async function executeQuery(sqlRaw, params = []) {
    const sql = sqlRaw.replace(/\s+/g, " ").trim();

    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
      return { rows: [] };
    }

    // Users
    if (sql.startsWith("SELECT id, name, email, phone FROM users WHERE id = $1")) {
      const u = state.users.find((x) => x.id === Number(params[0]));
      return { rows: u ? [u] : [] };
    }

    // Cart items load
    if (sql.includes("FROM cart_items ci WHERE ci.user_id = $1")) {
      return { rows: state.cart_items.filter((c) => c.user_id === Number(params[0])) };
    }
    if (sql.includes("FROM cart_items ci JOIN items i ON ci.item_id = i.id WHERE ci.user_id = $1")) {
      return {
        rows: state.cart_items
          .filter((c) => c.user_id === Number(params[0]))
          .map((c) => {
            const it = state.items.find((x) => x.id === c.item_id);
            return { item_id: c.item_id, quantity: c.quantity, price: it.price, is_active: it.is_active };
          }),
      };
    }
    if (sql.startsWith("DELETE FROM cart_items WHERE user_id = $1")) {
      state.cart_items = state.cart_items.filter((c) => c.user_id !== Number(params[0]));
      return { rows: [] };
    }

    // Address lookup
    if (sql.startsWith("SELECT * FROM user_address WHERE id = $1 AND user_id = $2")) {
      const addr = state.addresses.find(
        (a) => a.id === Number(params[0]) && a.user_id === Number(params[1])
      );
      return { rows: addr ? [addr] : [] };
    }

    // Items lookup
    if (sql.includes("FROM items i LEFT JOIN manufacturer_details m")) {
      const ids = (params[0] || []).map(Number);
      return { rows: state.items.filter((it) => ids.includes(it.id) && it.is_active) };
    }

    // Product variant lookup
    if (sql.includes("FROM product_variants pv")) {
      return { rows: [] };
    }
    // Supplier lookup
    if (sql.includes("FROM suppliers s")) {
      return { rows: [] };
    }

    // Promo codes
    if (sql.startsWith("SELECT * FROM promo_codes WHERE code = $1")) {
      const p = state.promo_codes.find((x) => x.code === params[0]);
      return { rows: p ? [p] : [] };
    }
    if (sql.includes("FROM promo_code_usage WHERE promo_code_id = $1 AND user_id = $2")) {
      const count = state.promo_code_usage.filter(
        (u) => u.promo_code_id === Number(params[0]) && u.user_id === Number(params[1])
      ).length;
      return { rows: [{ count }] };
    }
    if (sql.startsWith("UPDATE promo_codes SET usage_count = usage_count + 1")) {
      const p = state.promo_codes.find((x) => x.id === Number(params[0]));
      if (!p || (p.usage_limit !== null && p.usage_count >= p.usage_limit)) {
        return { rows: [] };
      }
      p.usage_count += 1;
      return { rows: [{ usage_count: p.usage_count }] };
    }
    if (sql.startsWith("DELETE FROM promo_code_usage WHERE order_id = $1")) {
      const removed = state.promo_code_usage.filter((u) => u.order_id === Number(params[0]));
      state.promo_code_usage = state.promo_code_usage.filter((u) => u.order_id !== Number(params[0]));
      return { rows: removed.map((u) => ({ promo_code_id: u.promo_code_id })) };
    }
    if (sql.startsWith("UPDATE promo_codes SET usage_count = GREATEST(0, usage_count - 1)")) {
      const p = state.promo_codes.find((x) => x.id === Number(params[0]));
      if (p) p.usage_count = Math.max(0, p.usage_count - 1);
      return { rows: [] };
    }
    if (sql.startsWith("INSERT INTO promo_code_usage")) {
      const row = {
        id: state.nextIds.promo_usage++,
        promo_code_id: Number(params[0]),
        user_id: Number(params[1]),
        order_id: Number(params[2]),
        discount_amount: Number(params[3]),
      };
      state.promo_code_usage.push(row);
      return { rows: [row] };
    }

    // Reusable pending order check
    if (sql.includes("FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.user_id = $1")) {
      const userId = Number(params[0]);
      const addressId = Number(params[1]);
      const promo = params[2] || "";
      const rows = [];
      for (const o of state.orders) {
        if (
          o.user_id === userId &&
          o.address_id === addressId &&
          String(o.payment_method).toUpperCase() === "RAZORPAY" &&
          ["CREATED", "PENDING"].includes(normalizePaymentStatus(o.payment_status)) &&
          String(o.order_status).toLowerCase() === "pending" &&
          String(o.promo_code || "") === promo
        ) {
          const p = state.payments
            .filter((pay) => pay.order_id === o.id && pay.razorpay_order_id && ["CREATED", "PENDING"].includes(pay.payment_status))
            .sort((a, b) => b.id - a.id)[0];
          if (p) {
            rows.push({
              ...o,
              payment_row_id: p.id,
              razorpay_order_id: p.razorpay_order_id,
              amount_paise: p.amount_paise,
              payment_status: p.payment_status,
            });
          }
        }
      }
      return { rows };
    }

    // Order items for fingerprint or email notification
    if (sql.startsWith("SELECT item_id, size, quantity FROM order_items WHERE order_id = $1")) {
      return { rows: state.order_items.filter((oi) => oi.order_id === Number(params[0])) };
    }
    if (sql.includes("FROM order_items oi LEFT JOIN manufacturer_details md ON oi.manufacturer_id = md.id")) {
      return { rows: state.order_items.filter((oi) => oi.order_id === Number(params[0])) };
    }

    // Orders INSERT
    if (sql.startsWith("INSERT INTO orders")) {
      const row = {
        id: state.nextIds.orders++,
        order_number: params[0],
        user_id: Number(params[1]),
        customer_id: Number(params[1]),
        address_id: Number(params[2]),
        total_amount: Number(params[3]),
        total_amount_paise: Number(params[4]),
        subtotal: Number(params[5]),
        delivery_fee: Number(params[6]),
        shipping_fee: Number(params[6]),
        discount_amount: Number(params[7]),
        promo_code_id: params[8],
        promo_code: params[9],
        currency: "INR",
        status: params[10],
        order_status: params[11],
        payment_method: params[12],
        payment_status: params[13],
        shipping_address: params[14],
        customer_notes: params[15],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.orders.push(row);
      return { rows: [row] };
    }

    // Orders SELECT by id or order_number
    if (sql.includes("FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = $1")) {
      const o = state.orders.find((x) => x.id === Number(params[0]));
      if (!o) return { rows: [] };
      const u = state.users.find((x) => x.id === o.user_id) || {};
      return { rows: [{ ...o, customer_name: u.name, customer_email: u.email, customer_phone: u.phone }] };
    }
    if (sql.includes("FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE UPPER(o.order_number) = UPPER($1)")) {
      const o = state.orders.find((x) => x.order_number.toUpperCase() === String(params[0]).toUpperCase());
      if (!o) return { rows: [] };
      const u = state.users.find((x) => x.id === o.user_id) || {};
      return { rows: [{ ...o, customer_name: u.name, customer_email: u.email, customer_phone: u.phone }] };
    }
    if (sql.startsWith("SELECT * FROM orders WHERE id = $1")) {
      const o = state.orders.find((x) => x.id === Number(params[0]));
      return { rows: o ? [o] : [] };
    }

    // Orders UPDATE
    if (sql.startsWith("UPDATE orders SET payment_status = $1, order_status = $2, status = $3")) {
      const o = state.orders.find((x) => x.id === Number(params[3]));
      if (!o) return { rows: [] };
      o.payment_status = params[0];
      o.order_status = params[1];
      o.status = params[2];
      o.updated_at = new Date().toISOString();
      return { rows: [o] };
    }
    if (sql.startsWith("UPDATE orders SET payment_status = 'FAILED', order_status = 'cancelled'")) {
      const o = state.orders.find((x) => x.id === Number(params[0]));
      if (o) {
        o.payment_status = "FAILED";
        o.order_status = "cancelled";
        o.status = "Cancelled";
      }
      return { rows: o ? [o] : [] };
    }

    // Order items INSERT
    if (sql.startsWith("INSERT INTO order_items")) {
      const row = {
        id: state.nextIds.order_items++,
        order_id: Number(params[0]),
        item_id: Number(params[1]),
        variant_id: params[2],
        manufacturer_id: params[3],
        product_name: params[4],
        sku_snapshot: params[5],
        unit_price: Number(params[6]),
        quantity: Number(params[8]),
        price: Number(params[6]),
        line_total: Number(params[9]),
        size: params[10],
      };
      state.order_items.push(row);
      return { rows: [row] };
    }

    // Fulfillments / shipments
    if (sql.startsWith("INSERT INTO order_fulfillments") || sql.startsWith("INSERT INTO shipments")) {
      return { rows: [] };
    }

    // Order status history
    if (sql.startsWith("INSERT INTO order_status_history")) {
      const row = {
        id: state.nextIds.order_status_history++,
        order_id: Number(params[0]),
        status: params[1],
        notes: params[params.length - 1],
      };
      state.order_status_history.push(row);
      return { rows: [row] };
    }

    // Payments INSERT
    if (sql.startsWith("INSERT INTO payments") && sql.includes("'RAZORPAY', 'PENDING', 'pending'")) {
      const row = {
        id: state.nextIds.payments++,
        order_id: Number(params[0]),
        user_id: Number(params[1]),
        provider: "RAZORPAY",
        provider_reference: params[2],
        razorpay_order_id: null,
        razorpay_payment_id: null,
        razorpay_signature: null,
        amount: Number(params[3]),
        amount_paise: Number(params[4]),
        currency: "INR",
        payment_method: "RAZORPAY",
        payment_status: "PENDING",
        status: "pending",
        failure_reason: null,
        failure_code: null,
        refunded_amount_paise: 0,
        metadata: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.payments.push(row);
      return { rows: [row] };
    }
    if (sql.startsWith("INSERT INTO payments") && sql.includes("'RAZORPAY', 'CREATED', 'created'")) {
      const row = {
        id: state.nextIds.payments++,
        order_id: Number(params[0]),
        user_id: Number(params[1]),
        provider: "RAZORPAY",
        provider_reference: params[2],
        razorpay_order_id: params[2],
        razorpay_payment_id: null,
        razorpay_signature: null,
        amount: Number(params[3]),
        amount_paise: Number(params[4]),
        currency: "INR",
        payment_method: "RAZORPAY",
        payment_status: "CREATED",
        status: "created",
        failure_reason: null,
        failure_code: null,
        refunded_amount_paise: 0,
        metadata: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.payments.push(row);
      return { rows: [row] };
    }

    // Payments SELECT
    if (sql.startsWith("SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC")) {
      return {
        rows: state.payments
          .filter((p) => p.order_id === Number(params[0]))
          .sort((a, b) => b.id - a.id),
      };
    }
    if (sql.startsWith("SELECT * FROM payments WHERE order_id = $1 AND razorpay_order_id = $2")) {
      const p = state.payments.find(
        (x) => x.order_id === Number(params[0]) && x.razorpay_order_id === params[1]
      );
      return { rows: p ? [p] : [] };
    }
    if (sql.startsWith("SELECT * FROM payments WHERE razorpay_order_id = $1")) {
      const p = state.payments.find((x) => x.razorpay_order_id === params[0]);
      return { rows: p ? [p] : [] };
    }
    if (sql.startsWith("SELECT * FROM payments WHERE razorpay_payment_id = $1")) {
      const p = state.payments.find((x) => x.razorpay_payment_id === params[0]);
      return { rows: p ? [p] : [] };
    }
    if (sql.startsWith("SELECT * FROM payments WHERE id = $1")) {
      const p = state.payments.find((x) => x.id === Number(params[0]));
      return { rows: p ? [p] : [] };
    }

    // Payments UPDATE
    if (sql.startsWith("UPDATE payments SET razorpay_order_id = $1")) {
      const p = state.payments.find((x) => x.id === Number(params[1]));
      if (p) {
        p.razorpay_order_id = params[0];
        p.provider_reference = params[0];
        p.payment_status = "CREATED";
        p.status = "created";
        p.updated_at = new Date().toISOString();
      }
      return { rows: p ? [p] : [] };
    }
    if (sql.startsWith("UPDATE payments SET payment_status = 'FAILED', status = 'failed', failure_reason = $2")) {
      for (const p of state.payments) {
        if (p.order_id === Number(params[0]) && ["PENDING", "CREATED"].includes(p.payment_status)) {
          p.payment_status = "FAILED";
          p.status = "failed";
          p.failure_reason = params[1];
        }
      }
      return { rows: [] };
    }
    if (sql.startsWith("UPDATE payments SET metadata = COALESCE(metadata")) {
      const p = state.payments.find((x) => x.id === Number(params[0]));
      if (p) {
        p.metadata = { ...(p.metadata || {}), ...JSON.parse(params[1]) };
      }
      return { rows: p ? [p] : [] };
    }
    if (sql.startsWith("UPDATE payments SET razorpay_payment_id = COALESCE($1")) {
      const p = state.payments.find((x) => x.id === Number(params[9]));
      if (!p) return { rows: [] };
      if (params[0]) {
        const dup = state.payments.find(
          (other) => other.id !== p.id && other.razorpay_payment_id === params[0]
        );
        if (dup) {
          const err = new Error("duplicate key value violates unique constraint");
          err.code = "23505";
          throw err;
        }
        p.razorpay_payment_id = params[0];
      }
      if (params[1]) p.razorpay_signature = params[1];
      if (params[2]) p.payment_method = params[2];
      p.payment_status = params[3];
      p.status = params[4];
      if (["CAPTURED", "AUTHORIZED", "REFUNDED", "PARTIALLY_REFUNDED"].includes(p.payment_status)) {
        p.failure_reason = null;
        p.failure_code = null;
      } else {
        if (params[5]) p.failure_reason = params[5];
        if (params[6]) p.failure_code = params[6];
      }
      p.refunded_amount_paise = Number(params[7]);
      p.metadata = params[8] ? JSON.parse(params[8]) : null;
      p.updated_at = new Date().toISOString();
      return { rows: [p] };
    }

    // Webhook event log
    if (sql.startsWith("INSERT INTO payment_webhook_events")) {
      const existing = state.payment_webhook_events.find((e) => e.event_id === params[0]);
      if (existing) return { rows: [] };
      const row = {
        id: state.nextIds.webhook++,
        event_id: params[0],
        event_type: params[1],
        razorpay_order_id: params[2],
        razorpay_payment_id: params[3],
        payload: JSON.parse(params[4]),
        processing_status: "RECEIVED",
        error_message: null,
      };
      state.payment_webhook_events.push(row);
      return { rows: [{ id: row.id }] };
    }
    if (sql.startsWith("SELECT id, processing_status FROM payment_webhook_events WHERE event_id = $1")) {
      const e = state.payment_webhook_events.find((x) => x.event_id === params[0]);
      return { rows: e ? [{ id: e.id, processing_status: e.processing_status }] : [] };
    }
    if (sql.startsWith("UPDATE payment_webhook_events SET processing_status = 'RECEIVED'")) {
      const e = state.payment_webhook_events.find((x) => x.id === Number(params[0]));
      if (e) {
        e.processing_status = "RECEIVED";
        e.error_message = null;
      }
      return { rows: [] };
    }
    if (sql.startsWith("UPDATE payment_webhook_events SET processing_status = 'FAILED'")) {
      const e = state.payment_webhook_events.find((x) => x.id === Number(params[1]));
      if (e) {
        e.processing_status = "FAILED";
        e.error_message = params[0];
      }
      return { rows: [] };
    }
    if (sql.startsWith("UPDATE payment_webhook_events SET processing_status = $1")) {
      const e = state.payment_webhook_events.find((x) => x.id === Number(params[1]));
      if (e) {
        e.processing_status = params[0];
        e.processed_at = new Date().toISOString();
      }
      return { rows: [] };
    }

    throw new Error(`Unhandled mock SQL query: ${sql}`);
  }

  return {
    state,
    query: executeQuery,
    connect: async () => ({
      query: executeQuery,
      release: () => {},
    }),
  };
}

function createRazorpayMock(overrides = {}) {
  let orderCounter = 1;
  const mockOrders = new Map();
  const mockPayments = new Map();
  const mockOrderPayments = new Map();

  const client = {
    mockOrders,
    mockPayments,
    mockOrderPayments,
    orders: {
      create: async (opts) => {
        if (overrides.createOrder) return overrides.createOrder(opts);
        const id = `order_test_${orderCounter++}`;
        const order = {
          id,
          amount: opts.amount,
          currency: opts.currency || "INR",
          receipt: opts.receipt,
          status: "created",
          notes: opts.notes || {},
        };
        mockOrders.set(id, order);
        return order;
      },
      fetch: async (orderId) => {
        if (overrides.fetchOrder) return overrides.fetchOrder(orderId);
        return mockOrders.get(orderId) || { id: orderId, status: "created" };
      },
      fetchPayments: async (orderId) => {
        if (overrides.fetchOrderPayments) return overrides.fetchOrderPayments(orderId);
        return { items: mockOrderPayments.get(orderId) || [] };
      },
    },
    payments: {
      fetch: async (paymentId) => {
        if (overrides.fetchPayment) return overrides.fetchPayment(paymentId);
        const p = mockPayments.get(paymentId);
        if (!p) throw new Error("Payment not found");
        return p;
      },
    },
  };
  return client;
}

function signPayment(orderId, paymentId, secret = process.env.RAZORPAY_KEY_SECRET) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function signWebhook(rawBody, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

function makeAuthToken(userId, isAdmin = false) {
  return jwt.sign({ userId, isAdmin }, process.env.JWT_ACCESS_SECRET, { expiresIn: "1h" });
}

function createTestServer() {
  const app = express();
  app.use(
    "/api/payments/webhook",
    express.raw({ type: "application/json", limit: "2mb" }),
    (req, res, next) => {
      if (Buffer.isBuffer(req.body)) req.rawBody = req.body;
      next();
    }
  );
  app.use(express.json());
  app.use("/api", paymentRoutes);
  app.use("/api/orders", orderRoutes);

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function httpRequest(baseUrl, path, { method = "GET", headers = {}, body = null } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

// ─── Unit Tests: Signatures & State Machine ───────────────────────────────────

describe("Razorpay Signature & State Machine", () => {
  it("verifies valid payment signature with timing-safe comparison", () => {
    const sig = signPayment("order_ABC", "pay_XYZ");
    assert.equal(
      verifyPaymentSignature({
        razorpayOrderId: "order_ABC",
        razorpayPaymentId: "pay_XYZ",
        razorpaySignature: sig,
        secret: process.env.RAZORPAY_KEY_SECRET,
      }),
      true
    );
  });

  it("rejects tampered, wrong-length, or non-hex payment signatures", () => {
    const sig = signPayment("order_ABC", "pay_XYZ");
    assert.equal(
      verifyPaymentSignature({
        razorpayOrderId: "order_ABC",
        razorpayPaymentId: "pay_OTHER",
        razorpaySignature: sig,
        secret: process.env.RAZORPAY_KEY_SECRET,
      }),
      false
    );
    assert.equal(
      verifyPaymentSignature({
        razorpayOrderId: "order_ABC",
        razorpayPaymentId: "pay_XYZ",
        razorpaySignature: "short",
        secret: process.env.RAZORPAY_KEY_SECRET,
      }),
      false
    );
    assert.equal(
      verifyPaymentSignature({
        razorpayOrderId: "order_ABC",
        razorpayPaymentId: "pay_XYZ",
        razorpaySignature: "z".repeat(sig.length),
        secret: process.env.RAZORPAY_KEY_SECRET,
      }),
      false
    );
  });

  it("verifies webhook signature against exact raw body bytes", () => {
    const raw = Buffer.from('{"event":"payment.captured","payload":{}}', "utf8");
    const sig = signWebhook(raw);
    assert.equal(
      verifyWebhookSignature({ rawBody: raw, signature: sig, secret: process.env.RAZORPAY_WEBHOOK_SECRET }),
      true
    );
    const reserialized = Buffer.from('{"event": "payment.captured", "payload": {}}', "utf8");
    assert.equal(
      verifyWebhookSignature({ rawBody: reserialized, signature: sig, secret: process.env.RAZORPAY_WEBHOOK_SECRET }),
      false
    );
  });

  it("prevents downgrading CAPTURED or REFUNDED payments", () => {
    assert.equal(canTransitionPaymentStatus("CAPTURED", "FAILED"), false);
    assert.equal(canTransitionPaymentStatus("CAPTURED", "PENDING"), false);
    assert.equal(canTransitionPaymentStatus("CAPTURED", "AUTHORIZED"), false);
    assert.equal(canTransitionPaymentStatus("CAPTURED", "PARTIALLY_REFUNDED"), true);
    assert.equal(canTransitionPaymentStatus("CAPTURED", "REFUNDED"), true);
    assert.equal(canTransitionPaymentStatus("REFUNDED", "CAPTURED"), false);
    assert.equal(canTransitionPaymentStatus("FAILED", "CAPTURED"), true);
    assert.equal(canTransitionPaymentStatus("PENDING", "CAPTURED"), true);
  });
});

// ─── Integration Tests: Full HTTP Payment Flows ───────────────────────────────

describe("Razorpay Payment APIs Integration", () => {
  let mockDb;
  let mockRzp;
  let server;
  let baseUrl;
  const user1Token = makeAuthToken(1);
  const user2Token = makeAuthToken(2);

  beforeEach(async () => {
    mockDb = createMockDb();
    mockRzp = createRazorpayMock();
    activeDb = mockDb;

    setRazorpayInstanceForTesting(mockRzp);
    const srv = await createTestServer();
    server = srv.server;
    baseUrl = srv.baseUrl;
  });

  afterEach(async () => {
    activeDb = null;
    setRazorpayInstanceForTesting(null);
    await new Promise((resolve) => server.close(resolve));
  });

  it("GET /api/payments/config returns public keyId and never exposes secrets", async () => {
    const res = await httpRequest(baseUrl, "/api/payments/config");
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.keyId, process.env.RAZORPAY_KEY_ID);
    const raw = JSON.stringify(res.body);
    assert.equal(raw.includes(process.env.RAZORPAY_KEY_SECRET), false);
    assert.equal(raw.includes(process.env.RAZORPAY_WEBHOOK_SECRET), false);
  });

  it("POST /api/payments/create-order ignores frontend amount, calculates from DB cart, applies promo, and preserves cart", async () => {
    const res = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user1Token}`,
      },
      body: JSON.stringify({
        addressId: 10,
        promoCode: "WELCOME200",
        amount: 1, // spoofed amount MUST be ignored
        totalAmount: 1,
        paymentStatus: "CAPTURED",
      }),
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.amount, 179900); // ₹1999 - ₹200 = ₹1799 = 179900 paise
    assert.equal(res.body.amountPaise, 179900);
    assert.equal(res.body.discountAmount, 200);
    assert.equal(res.body.promoCode, "WELCOME200");
    assert.equal(res.body.currency, "INR");
    assert.ok(res.body.razorpayOrderId.startsWith("order_test_"));
    // Cart must remain intact until payment is captured
    assert.equal(mockDb.state.cart_items.length, 1);

    // Calling create-order again with identical cart/address/promo reuses pending order
    const dupRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user1Token}`,
      },
      body: JSON.stringify({
        addressId: 10,
        promoCode: "WELCOME200",
      }),
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.reused, true);
    assert.equal(dupRes.body.internalOrderId, res.body.internalOrderId);
    assert.equal(mockDb.state.orders.length, 1);
  });

  it("POST /api/payments/create-order rejects unauthorized address & empty cart", async () => {
    const wrongAddr = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user1Token}`,
      },
      body: JSON.stringify({ addressId: 20 }), // belongs to user 2
    });
    assert.equal(wrongAddr.status, 400);

    mockDb.state.cart_items = [];
    const emptyCart = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user1Token}`,
      },
      body: JSON.stringify({ addressId: 10 }),
    });
    assert.equal(emptyCart.status, 400);
  });

  it("POST /api/payments/create-order rolls back order and promo on Razorpay API failure", async () => {
    mockRzp.orders.create = async () => {
      throw new Error("Razorpay gateway unavailable");
    };
    const res = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user1Token}`,
      },
      body: JSON.stringify({ addressId: 10, promoCode: "WELCOME200" }),
    });
    assert.equal(res.status, 502);
    assert.equal(mockDb.state.promo_codes[0].usage_count, 0);
    assert.equal(mockDb.state.promo_code_usage.length, 0);
    assert.equal(mockDb.state.orders[0].order_status, "cancelled");
    assert.equal(mockDb.state.payments[0].payment_status, "FAILED");
  });

  it("POST /api/payments/verify captures valid payment, clears cart, and handles duplicate verification idempotently", async () => {
    const createRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({ addressId: 10 }),
    });
    const { internalOrderId, razorpayOrderId, amountPaise } = createRes.body;
    const payId = "pay_captured_001";
    mockRzp.mockPayments.set(payId, {
      id: payId,
      order_id: razorpayOrderId,
      amount: amountPaise,
      currency: "INR",
      status: "captured",
      method: "upi",
    });

    const sig = signPayment(razorpayOrderId, payId);
    const verifyRes = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: sig,
      }),
    });

    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.verified, true);
    assert.equal(verifyRes.body.paymentStatus, "CAPTURED");
    assert.equal(verifyRes.body.orderStatus, "confirmed");
    assert.equal(mockDb.state.cart_items.length, 0); // cart cleared!

    // Duplicate verification request is idempotent
    const dupVerify = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(dupVerify.status, 200);
    assert.equal(dupVerify.body.alreadyVerified, true);
  });

  it("POST /api/payments/verify rejects invalid signature, wrong user, amount mismatch, and currency mismatch", async () => {
    const createRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({ addressId: 10 }),
    });
    const { internalOrderId, razorpayOrderId, amountPaise } = createRes.body;
    const payId = "pay_bad_001";

    // Wrong user
    const wrongUser = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user2Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment(razorpayOrderId, payId),
      }),
    });
    assert.equal(wrongUser.status, 403);

    // Invalid signature
    const badSig = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: "0".repeat(64),
      }),
    });
    assert.equal(badSig.status, 400);
    assert.equal(badSig.body.code, "INVALID_SIGNATURE");

    // Amount mismatch
    mockRzp.mockPayments.set(payId, {
      id: payId,
      order_id: razorpayOrderId,
      amount: amountPaise - 100,
      currency: "INR",
      status: "captured",
      method: "card",
    });
    const amtMismatch = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment(razorpayOrderId, payId),
      }),
    });
    assert.equal(amtMismatch.status, 400);
    assert.equal(amtMismatch.body.code, "AMOUNT_MISMATCH");

    // Currency mismatch
    mockRzp.mockPayments.set(payId, {
      id: payId,
      order_id: razorpayOrderId,
      amount: amountPaise,
      currency: "USD",
      status: "captured",
      method: "card",
    });
    const curMismatch = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment(razorpayOrderId, payId),
      }),
    });
    assert.equal(curMismatch.status, 400);
    assert.equal(curMismatch.body.code, "CURRENCY_MISMATCH");

    // Authorized-only does NOT mark order paid/confirmed
    mockRzp.mockPayments.set(payId, {
      id: payId,
      order_id: razorpayOrderId,
      amount: amountPaise,
      currency: "INR",
      status: "authorized",
      method: "card",
    });
    const authOnly = await httpRequest(baseUrl, "/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment(razorpayOrderId, payId),
      }),
    });
    assert.equal(authOnly.status, 202);
    assert.equal(authOnly.body.verified, false);
    assert.equal(authOnly.body.paymentStatus, "AUTHORIZED");
    assert.equal(mockDb.state.orders[0].order_status, "pending");
    assert.equal(mockDb.state.cart_items.length, 1);
  });

  it("POST /api/payments/webhook validates signature, handles idempotency, prevents downgrades, and processes refunds", async () => {
    const createRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({ addressId: 10 }),
    });
    const { razorpayOrderId, amountPaise } = createRes.body;

    // 1. Invalid signature rejected
    const badRaw = Buffer.from(JSON.stringify({ event: "payment.captured", payload: {} }));
    const badWh = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": "bad_sig",
        "x-razorpay-event-id": "evt_bad",
      },
      body: badRaw,
    });
    assert.equal(badWh.status, 400);

    // 2. payment.captured
    const capturedPayload = Buffer.from(
      JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: "pay_wh_001",
              order_id: razorpayOrderId,
              amount: amountPaise,
              currency: "INR",
              method: "upi",
              status: "captured",
            },
          },
        },
      })
    );
    const capRes = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(capturedPayload),
        "x-razorpay-event-id": "evt_cap_001",
      },
      body: capturedPayload,
    });
    assert.equal(capRes.status, 200);
    assert.equal(capRes.body.duplicate, false);
    assert.equal(mockDb.state.orders[0].payment_status, "CAPTURED");
    assert.equal(mockDb.state.orders[0].order_status, "confirmed");
    assert.equal(mockDb.state.cart_items.length, 0);

    // 3. Duplicate webhook delivery
    const dupRes = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(capturedPayload),
        "x-razorpay-event-id": "evt_cap_001",
      },
      body: capturedPayload,
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.duplicate, true);

    // 4. Delayed payment.failed MUST NOT downgrade CAPTURED
    const failedPayload = Buffer.from(
      JSON.stringify({
        event: "payment.failed",
        payload: {
          payment: {
            entity: {
              id: "pay_wh_001",
              order_id: razorpayOrderId,
              error_description: "Delayed bank timeout",
            },
          },
        },
      })
    );
    const failRes = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(failedPayload),
        "x-razorpay-event-id": "evt_fail_late",
      },
      body: failedPayload,
    });
    assert.equal(failRes.status, 200);
    assert.equal(mockDb.state.orders[0].payment_status, "CAPTURED");
    assert.equal(mockDb.state.payments[0].payment_status, "CAPTURED");

    // 5. Partial refund processed (official Razorpay payload shape: payload.refund.entity)
    const partialRefund = Buffer.from(
      JSON.stringify({
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: "rfnd_001",
              payment_id: "pay_wh_001",
              amount: 50000,
              currency: "INR",
              status: "processed",
            },
          },
        },
      })
    );
    const pRefRes = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(partialRefund),
        "x-razorpay-event-id": "evt_rfnd_001",
      },
      body: partialRefund,
    });
    assert.equal(pRefRes.status, 200);
    assert.equal(mockDb.state.orders[0].payment_status, "PARTIALLY_REFUNDED");
    assert.equal(mockDb.state.payments[0].refunded_amount_paise, 50000);

    // 5b. Duplicate refund.processed event with different delivery ID must NOT double-count rfnd_001
    const dupRefund = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(partialRefund),
        "x-razorpay-event-id": "evt_rfnd_001_redelivery",
      },
      body: partialRefund,
    });
    assert.equal(dupRefund.status, 200);
    assert.equal(mockDb.state.payments[0].refunded_amount_paise, 50000);
    assert.equal(mockDb.state.orders[0].payment_status, "PARTIALLY_REFUNDED");

    // 6. Full refund processed (remaining amount)
    const fullRefund = Buffer.from(
      JSON.stringify({
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: "rfnd_002",
              payment_id: "pay_wh_001",
              amount: amountPaise - 50000,
              currency: "INR",
              status: "processed",
            },
          },
        },
      })
    );
    const fRefRes = await httpRequest(baseUrl, "/api/payments/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signWebhook(fullRefund),
        "x-razorpay-event-id": "evt_rfnd_002",
      },
      body: fullRefund,
    });
    assert.equal(fRefRes.status, 200);
    assert.equal(mockDb.state.orders[0].payment_status, "REFUNDED");
    assert.equal(mockDb.state.payments[0].refunded_amount_paise, amountPaise);
  });

  it("GET /api/payments/status/:orderId reconciles captured payment if frontend lost connectivity", async () => {
    const createRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({ addressId: 10 }),
    });
    const { internalOrderId, razorpayOrderId, amountPaise } = createRes.body;

    // Simulate payment captured on Razorpay while frontend lost network
    mockRzp.mockOrderPayments.set(razorpayOrderId, [
      {
        id: "pay_reconcile_001",
        order_id: razorpayOrderId,
        amount: amountPaise,
        currency: "INR",
        status: "captured",
        method: "netbanking",
      },
    ]);

    // Another user cannot view status
    const forbidden = await httpRequest(baseUrl, `/api/payments/status/${internalOrderId}`, {
      headers: { Authorization: `Bearer ${user2Token}` },
    });
    assert.equal(forbidden.status, 403);

    // Owner checks status -> reconciles automatically!
    const statusRes = await httpRequest(baseUrl, `/api/payments/status/${internalOrderId}`, {
      headers: { Authorization: `Bearer ${user1Token}` },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.paymentStatus, "CAPTURED");
    assert.equal(statusRes.body.orderStatus, "confirmed");
    assert.equal(mockDb.state.cart_items.length, 0);
  });

  it("POST /api/payments/failure & retry flow preserves order and creates fresh Razorpay order", async () => {
    const createRes = await httpRequest(baseUrl, "/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({ addressId: 10 }),
    });
    const { internalOrderId, razorpayOrderId } = createRes.body;

    const failRes = await httpRequest(baseUrl, "/api/payments/failure", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        internalOrderId,
        razorpay_order_id: razorpayOrderId,
        reason: "UPI PIN incorrect",
        code: "BAD_REQUEST_ERROR",
      }),
    });
    assert.equal(failRes.status, 200);
    assert.equal(failRes.body.paymentStatus, "FAILED");
    assert.equal(mockDb.state.cart_items.length, 1); // cart preserved

    const retryRes = await httpRequest(baseUrl, `/api/payments/retry/${internalOrderId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${user1Token}` },
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.alreadyPaid, false);
    assert.equal(retryRes.body.reused, false);
    assert.equal(retryRes.body.internalOrderId, internalOrderId);
    assert.notEqual(retryRes.body.razorpayOrderId, razorpayOrderId);
    assert.equal(mockDb.state.orders.length, 1); // NO duplicate order!
    assert.equal(mockDb.state.payments.length, 2); // 2 payment attempts under same order
  });

  it("POST /api/orders blocks online payment bypass attempt", async () => {
    const bypassRes = await httpRequest(baseUrl, "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1Token}` },
      body: JSON.stringify({
        addressId: 10,
        items: [{ itemId: 101, quantity: 1, size: "M" }],
        paymentMethod: "RAZORPAY",
      }),
    });
    assert.equal(bypassRes.status, 400);
    assert.equal(bypassRes.body.code, "USE_PAYMENT_GATEWAY");
  });
});
