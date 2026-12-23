"use strict";

const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const reviewController = require("../controllers/review.controller");

const router = express.Router();

router.get("/products/:productId/reviews", reviewController.getProductReviews);
router.post("/products/:productId/reviews", authenticateToken, reviewController.createReview);
router.get("/reviews/my-reviews", authenticateToken, reviewController.getMyReviews);

module.exports = router;
