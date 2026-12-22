const express = require("express");
const Authentication = require("../middleware/Authentication");
const { getSummary } = require("../controllers/dashboard");

const router = express.Router();
router.use(Authentication);
router.get("/summary", getSummary);

module.exports = router;
