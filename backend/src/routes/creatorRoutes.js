"use strict";

const express = require("express");
const creatorController = require("../controllers/creator.controller");

const router = express.Router();

// Public, read-only creator catalog. Creator and product identifiers are UUIDs.
router.get("/", creatorController.listCreators);
router.get("/dresses", creatorController.listCreatorDressCatalog);
router.get("/:uid", creatorController.getCreator);
router.get("/:uid/dresses", creatorController.getCreatorDresses);

module.exports = router;