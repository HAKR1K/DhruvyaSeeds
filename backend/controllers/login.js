const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
  findEmployeeByUsername,
  findOrganizersByIdentifier,
} = require("../models/userModel");

async function login(req, res, next) {
  try {
    const body = req.body || {};
    const username =
      typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const phoneNumber =
      typeof body.phoneNumber === "string"
        ? body.phoneNumber.trim().toLowerCase()
        : "";
    const identifier =
      typeof body.identifier === "string"
        ? body.identifier.trim().toLowerCase()
        : "";
    const organizerId =
      typeof body.organizerId === "string" ? body.organizerId.trim() : "";
    const password = body.password;

    if (typeof password !== "string") {
      return res.status(400).json({ error: "A password is required." });
    }

    let user;
    if (organizerId) {
      if (!username || phoneNumber) {
        return res.status(400).json({
          error: "Employee sign in requires Organizer ID, username, and password.",
        });
      }
      user = await findEmployeeByUsername(organizerId, username);
    } else {
      const organizerIdentifier = identifier || username || phoneNumber;
      if (!organizerIdentifier) {
        return res.status(400).json({
          error: "Organizer sign in requires a username or phone number and password.",
        });
      }
      const organizers = await findOrganizersByIdentifier(organizerIdentifier);
      user = null;
      for (const organizer of organizers) {
        if (await bcrypt.compare(password, organizer.password_hash)) {
          user = organizer;
          break;
        }
      }
    }

    if (
      !user ||
      (user.role === "employee" && !(await bcrypt.compare(password, user.password_hash)))
    ) {
      return res.status(401).json({ error: "Invalid Organizer ID or credentials." });
    }

    const token = jwt.sign(
      {
        role: user.role,
        organizerId: user.role === "organizer" ? user.organizer_code : user.organizer_id,
      },
      process.env.JWT_SECRET,
      {
        subject: user.id,
        expiresIn: process.env.JWT_EXPIRES_IN || "1h",
      },
    );

    return res.json({
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        role: user.role,
        empId: user.emp_id || null,
        organizerId:
          user.role === "organizer" ? user.organizer_code : user.organizer_id,
        username: user.username,
        phoneNumber: user.phone_number,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { login };
