const express = require("express");
const {
  createVariety,
  listVarieties,
} = require("../controllers/paddyVarieties");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication);
router.get("/", listVarieties);
// The organizer owns the company catalogue; employees see only the companies granted to them.
router.post("/", requireOrganizer, createVariety);

module.exports = router;
