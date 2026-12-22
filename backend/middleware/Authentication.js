const jwt = require("jsonwebtoken");
const { findActiveEmployeeById } = require("../models/userModel");

async function Authentication(req, res, next) {
  const authorization = req.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "A Bearer token is required." });
  }

  try {
    req.auth = jwt.verify(authorization.slice("Bearer ".length), process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    if (req.auth.role === "employee") {
      const employee = await findActiveEmployeeById(req.auth.sub);
      if (!employee) {
        return res.status(401).json({ error: "This employee account is archived." });
      }
    }
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
      return res.status(401).json({ error: "Invalid or expired token." });
    }
    return next(error);
  }
}

module.exports = Authentication;
