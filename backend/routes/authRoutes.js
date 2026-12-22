const express = require("express");
const Authentication = require("../middleware/Authentication");
const { findPublicUserById } = require("../models/userModel");
const loginRoutes = require("./login");
const registerRoutes = require("./register");

const router = express.Router();

router.use(loginRoutes);
router.use(registerRoutes);
router.get("/me", Authentication, async (req, res, next) => {
  try {
    const user = await findPublicUserById(req.auth.sub);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }
    return res.json({ user });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
