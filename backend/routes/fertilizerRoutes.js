const express = require("express");
const {
  addStock,
  deleteStock,
  getWarehouse,
  rejectDelete,
  updateStock,
} = require("../controllers/fertilizers");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication);
router.get("/", getWarehouse);
router.post("/", addStock);
router.patch("/:fertilizerId", requireOrganizer, updateStock);
router.delete("/:fertilizerId", deleteStock);
router.post("/:fertilizerId/reject-delete", requireOrganizer, rejectDelete);

module.exports = router;
