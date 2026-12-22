const bcrypt = require("bcryptjs");
const { randomInt, randomUUID } = require("crypto");
const {
  createEmployee,
  createOrganizer,
} = require("../models/userModel");

function getAccountDetails(body = {}) {
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const phoneNumber =
    typeof body.phoneNumber === "string"
      ? body.phoneNumber.trim()
      : typeof body.phone === "string"
        ? body.phone.trim()
        : "";

  if (!username || !phoneNumber) {
    return { error: "Both username and phone number are required." };
  }

  if (username.length < 3 || username.length > 50) {
    return { error: "Username must be between 3 and 50 characters." };
  }

  if (phoneNumber.length < 5 || phoneNumber.length > 30) {
    return { error: "Phone number must be between 5 and 30 characters." };
  }

  return {
    username: username.toLowerCase(),
    phoneNumber: phoneNumber.toLowerCase(),
  };
}

function handleDatabaseError(error, next, duplicateMessage) {
  if (error.code === "23505") {
    return next({
      status: 409,
      message: duplicateMessage,
    });
  }
  if (error.code === "23503") {
    return next({
      status: 400,
      message: "The Organizer ID does not exist.",
    });
  }
  return next(error);
}

async function registerOrganizer(req, res, next) {
  try {
    const accountDetails = getAccountDetails(req.body);
    if (accountDetails.error) {
      return res.status(400).json({ error: accountDetails.error });
    }

    if (typeof req.body.password !== "string" || req.body.password.length < 8) {
      return res
        .status(400)
        .json({ error: "Password must be at least 8 characters long." });
    }

    const organizer = {
      id: randomUUID(),
      ...accountDetails,
      passwordHash: await bcrypt.hash(req.body.password, 12),
    };

    let user;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        user = await createOrganizer({
          ...organizer,
          organizerCode: String(randomInt(60000, 90001)),
          loginIdentifier: `organizer:${organizer.id}`,
        });
        break;
      } catch (error) {
        if (
          error.code !== "23505" ||
          error.constraint !== "organizers_org_id_key" ||
          attempt === 9
        ) {
          throw error;
        }
      }
    }

    return res.status(201).json({
      message: "Organizer registered successfully.",
      user: {
        id: user.id,
        role: user.role,
        username: user.username,
        phone_number: user.phone_number,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    return handleDatabaseError(
      error,
      next,
      "That username or phone number is already registered.",
    );
  }
}

async function registerEmployee(req, res, next) {
  try {
    const accountDetails = getAccountDetails(req.body);
    if (accountDetails.error) {
      return res.status(400).json({ error: accountDetails.error });
    }

    if (typeof req.body.password !== "string" || req.body.password.length < 8) {
      return res
        .status(400)
        .json({ error: "Password must be at least 8 characters long." });
    }

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    let user;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        user = await createEmployee({
          id: randomUUID(),
          empId: String(randomInt(10000, 100000)),
          organizerId: req.auth.organizerId,
          ...accountDetails,
          username: accountDetails.username.toUpperCase(),
          passwordHash,
        });
        break;
      } catch (error) {
        if (
          error.code !== "23505" ||
          error.constraint !== "employees_emp_id_key" ||
          attempt === 9
        ) {
          throw error;
        }
      }
    }

    return res.status(201).json({
      message: "Employee account created successfully.",
      user,
    });
  } catch (error) {
    return handleDatabaseError(
      error,
      next,
      "An employee with that username already exists in your account.",
    );
  }
}

module.exports = { registerEmployee, registerOrganizer };
