const express = require("express");
const {
  getCompanies,
  getEmployeeAccess,
  getMyAccess,
  updateEmployeeAccess,
} = require("../controllers/access");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication);
router.get("/me", getMyAccess);
router.get("/companies", getCompanies);
router.get("/employees", requireOrganizer, getEmployeeAccess);
router.put("/employees/:employeeId", requireOrganizer, updateEmployeeAccess);

module.exports = router;
