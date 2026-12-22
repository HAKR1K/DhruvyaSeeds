const express = require("express");
const { getAnalysis, getBook, getLog, getMoney, updateCompanyEmployee } = require("../controllers/books");
const Authentication = require("../middleware/Authentication");

const router = express.Router();

router.use(Authentication);
router.get("/companies", getAnalysis);
router.get("/money", getMoney);
router.get("/logs/:sectionKey", getLog);
router.get("/companies/:companyKey", getBook);
router.put("/companies/:companyKey/employee", updateCompanyEmployee);

module.exports = router;
