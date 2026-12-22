const express = require("express");
const { getActivity } = require("../controllers/activity");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication, requireOrganizer);
router.get("/", getActivity);

module.exports = router;
