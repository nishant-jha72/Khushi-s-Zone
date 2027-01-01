const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
dotenv.config();

const { initializeDatabase, closeDatabase } = require("./config/db");
const { validateRazorpayConfig } = require("./config/razorpay");
const salesReport =
  require("./services/dailySalesData").startDailySalesReportJob();
const newsletterCron =
  require("./services/dailySalesData").initNewsletterCron();

const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const addressRoutes = require("./routes/addressRoutes");
const orderRoutes = require("./routes/orderRoutes");
const cartRoutes = require("./routes/cartRoutes");
const wishlistRoutes = require("./routes/wishlistRoutes");
const productRoutes = require("./routes/productRoutes");
const creatorRoutes = require("./routes/creatorRoutes");
const productMediaRoutes = require("./routes/productMedia.routes");
const promoRoutes = require("./routes/promoRoutes");
const adminPromoRoutes = require("./routes/adminPromoRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const productEventRoutes = require("./routes/productEventRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const { publicRouter: verticalAdRoutes, adminRouter: adminVerticalAdRoutes } = require("./routes/verticalAdRoutes");
const adminCategoryRoutes = require("./routes/adminCategoryRoutes");
const adminCreatorRoutes = require("./routes/adminCreatorRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

app.disable("x-powered-by");

// Security headers (equivalent to core Helmet protections)
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-XSS-Protection", "0");
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  next();
});

// Explicit CORS configuration
const allowedOrigins = new Set(
  [
    "https://khushi-s-zone.vercel.app",
    ...(process.env.ALLOWED_ORIGINS || "").split(","),
    process.env.FRONTEND_URL || "",
    ...(process.env.NODE_ENV === "production"
      ? []
      : ["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"]),
  ]
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean)
);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const normalized = origin.trim().replace(/\/+$/, "");
    if (allowedOrigins.size === 0 && process.env.NODE_ENV !== "production") {
      return callback(null, true);
    }
    if (allowedOrigins.has(normalized)) {
      return callback(null, true);
    }
    const err = new Error("Not allowed by CORS");
    err.status = 403;
    return callback(err, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));

// Preserve raw body for Razorpay webhook signature verification BEFORE express.json() parses it
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "2mb" }),
  (req, res, next) => {
    if (Buffer.isBuffer(req.body)) {
      req.rawBody = req.body;
    }
    next();
  }
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api", productRoutes);
app.use("/api/creators", creatorRoutes);
app.use("/api", productMediaRoutes);
app.use("/api/promo", promoRoutes);
app.use("/api/admin/promo", adminPromoRoutes);
app.use("/api/vertical-ads", verticalAdRoutes);
app.use("/api/admin/vertical-ads", adminVerticalAdRoutes);
app.use("/api/admin/categories", adminCategoryRoutes);
app.use("/api/admin/creators", adminCreatorRoutes);
app.use("/api", reviewRoutes);
app.use("/api", productEventRoutes);
app.use("/api", supplierRoutes);
app.use("/api", paymentRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Invalid JSON payload" });
  }
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request payload too large" });
  }
  if (err && err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.message || "Request rejected" });
  }
  console.error("Unhandled Error:", err && err.message ? err.message : err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

// Start Server & Initialize Database
if (require.main === module) {
  const server = app.listen(PORT, async () => {
    console.log(`🚀 Server listening on http://localhost:${PORT}`);
    validateRazorpayConfig();
    await initializeDatabase();
  });

  // Graceful shutdown for Render / container restarts
  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
    setTimeout(() => {
      console.error("Forced shutdown after timeout.");
      process.exit(1);
    }, 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = app;
