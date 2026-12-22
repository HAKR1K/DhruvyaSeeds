const express = require("express");
const {
  registerEmployee,
  registerOrganizer,
} = require("../controllers/register");
const {
  changeEmployeeArchiveStatus,
  deleteEmployee,
  listEmployees,
  updateEmployee,
} = require("../controllers/employees");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.post("/register/organizer", registerOrganizer);
router
  .route("/employees")
  .all(Authentication, requireOrganizer)
  .get(listEmployees)
  .post(registerEmployee);
router
  .route("/employees/:employeeId")
  .all(Authentication, requireOrganizer)
  .patch(updateEmployee)
  .delete(deleteEmployee);
router
  .patch(
    "/employees/:employeeId/:action",
    Authentication,
    requireOrganizer,
    changeEmployeeArchiveStatus,
  );

module.exports = router;
