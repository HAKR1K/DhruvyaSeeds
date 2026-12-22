const express = require("express");
const {
  approveCommit,
  createFarmer,
  listPlantings,
  lookupFarmer,
  listCommits,
  listFarmers,
  rejectCommit,
  submitCommit,
} = require("../controllers/farmers");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication);
router.get("/", listFarmers);
router.post("/", requireOrganizer, createFarmer);
router.get("/plantings", listPlantings);
router.get("/lookup", lookupFarmer);
router.get("/commits", listCommits);
router.post("/commits", submitCommit);
router.post("/commits/:commitId/approve", requireOrganizer, approveCommit);
router.post("/commits/:commitId/reject", requireOrganizer, rejectCommit);

module.exports = router;

