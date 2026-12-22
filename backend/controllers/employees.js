const bcrypt = require("bcryptjs");
const {
  deleteEmployeeByOrganizer,
  findEmployeesByOrganizer,
  setEmployeeArchived,
  updateEmployeeByOrganizer,
} = require("../models/userModel");

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getEmployeeId(req, res) {
  const { employeeId } = req.params;
  if (!UUID_PATTERN.test(employeeId)) {
    res.status(400).json({ error: "A valid employee ID is required." });
    return null;
  }
  return employeeId;
}

function getEmployeeUpdates(body = {}) {
  const username = typeof body.username === "string" ? body.username.trim().toUpperCase() : "";
  const phoneNumber =
    typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : "";
  const password = body.password;

  if (username.length < 3 || username.length > 50) {
    return { error: "Username must be between 3 and 50 characters." };
  }
  if (phoneNumber.length < 5 || phoneNumber.length > 30) {
    return { error: "Phone number must be between 5 and 30 characters." };
  }
  if (
    password !== undefined &&
    password !== "" &&
    (typeof password !== "string" || password.length < 8)
  ) {
    return { error: "A new password must be at least 8 characters long." };
  }

  return { username, phoneNumber, password };
}

async function listEmployees(req, res, next) {
  try {
    const employees = await findEmployeesByOrganizer(req.auth.organizerId);
    return res.json({ employees });
  } catch (error) {
    return next(error);
  }
}

async function updateEmployee(req, res, next) {
  const id = getEmployeeId(req, res);
  if (!id) return;

  try {
    const updates = getEmployeeUpdates(req.body);
    if (updates.error) {
      return res.status(400).json({ error: updates.error });
    }

    const passwordHash = updates.password
      ? await bcrypt.hash(updates.password, 12)
      : undefined;
    const employee = await updateEmployeeByOrganizer({
      id,
      organizerId: req.auth.organizerId,
      username: updates.username,
      phoneNumber: updates.phoneNumber,
      passwordHash,
    });
    if (!employee) {
      return res.status(404).json({ error: "Active employee not found." });
    }
    return res.json({
      message: `Employee ${employee.username} updated successfully.`,
      employee,
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "An employee with that username already exists in your account.",
      });
    }
    return next(error);
  }
}

async function changeEmployeeArchiveStatus(req, res, next) {
  const id = getEmployeeId(req, res);
  if (!id) return;

  if (!["archive", "restore"].includes(req.params.action)) {
    return res.status(400).json({ error: "Action must be archive or restore." });
  }

  try {
    const isArchived = req.params.action === "archive";
    const employee = await setEmployeeArchived({
      id,
      organizerId: req.auth.organizerId,
      isArchived,
    });
    if (!employee) {
      return res.status(404).json({ error: "Employee not found." });
    }
    return res.json({
      message: isArchived
        ? `${employee.username} moved to the archived list.`
        : `${employee.username} restored to the active team.`,
      employee,
    });
  } catch (error) {
    return next(error);
  }
}

async function deleteEmployee(req, res, next) {
  const id = getEmployeeId(req, res);
  if (!id) return;

  try {
    const employee = await deleteEmployeeByOrganizer({
      id,
      organizerId: req.auth.organizerId,
    });
    return res.json({
      message: `Employee ${employee.username} permanently deleted.`,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  changeEmployeeArchiveStatus,
  deleteEmployee,
  listEmployees,
  updateEmployee,
};
