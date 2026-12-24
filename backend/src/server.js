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
const productMediaRoutes = require("./routes/productMedia.routes");
const promoRoutes = require("./routes/promoRoutes");
const adminPromoRoutes = require("./routes/adminPromoRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const productEventRoutes = require("./routes/productEventRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const paymentRoutes = require("./routes/paymentRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());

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

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api", productRoutes);
app.use("/api", productMediaRoutes);
app.use("/api/promo", promoRoutes);
app.use("/api/admin/promo", adminPromoRoutes);
app.use("/api", reviewRoutes);
app.use("/api", productEventRoutes);
app.use("/api", supplierRoutes);
app.use("/api", paymentRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled Error:", err);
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
