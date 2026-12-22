const express = require("express");
const { addRecord, archiveRecord, editRecord, getRecords, restoreRecord } = require("../controllers/farmerRecords");
const Authentication = require("../middleware/Authentication");
const requireOrganizer = require("../middleware/requireOrganizer");

const router = express.Router();

router.use(Authentication);
router.get("/:farmerUuid", getRecords);
router.post("/:farmerUuid/transactions", addRecord);

router.patch("/:farmerUuid/transactions/:recordId", requireOrganizer, editRecord);
router.delete("/:farmerUuid/transactions/:recordId", requireOrganizer, archiveRecord);
router.post("/:farmerUuid/transactions/:recordId/restore", requireOrganizer, restoreRecord);

module.exports = router;
