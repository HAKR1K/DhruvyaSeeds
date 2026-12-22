const {
  listCompanies,
  listEmployeeGrants,
  getEmployeeScope,
  setEmployeeGrants,
} = require("../models/accessModel");
const pool = require("../config/db");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Companies the organizer has listed, for the access screen.
async function getCompanies(req, res, next) {
  try {
    const companies = await listCompanies(req.auth.organizerId);
    return res.json({ companies });
  } catch (error) {
    return next(error);
  }
}

// Every employee with their current grants (organizer only).
async function getEmployeeAccess(req, res, next) {
  try {
    const employees = await listEmployeeGrants(req.auth.organizerId);
    return res.json({ employees });
  } catch (error) {
    return next(error);
  }
}

// The organizer replaces an employee's companies and access levels in one step.
// Body: { grants: [{ companyKey, access: "view" | "edit" }] }. An empty list removes all access.
async function updateEmployeeAccess(req, res, next) {
  try {
    const organizerId = req.auth.organizerId;
    const employeeId = req.params.employeeId;
    if (!uuidPattern.test(employeeId)) {
      return res.status(400).json({ error: "A valid employee ID is required." });
    }
    const grants = Array.isArray(req.body?.grants) ? req.body.grants : null;
    if (!grants) return res.status(400).json({ error: "Grants must be a list." });
    if (grants.length > 100) return res.status(400).json({ error: "Too many companies for one employee." });

    const employee = await pool.query(
      "SELECT id FROM employees WHERE id = $1 AND organizer_id = $2 AND is_active = TRUE",
      [employeeId, organizerId],
    );
    if (!employee.rows[0]) {
      return res.status(404).json({ error: "Active employee not found." });
    }

    const companies = new Set((await listCompanies(organizerId)).map((c) => c.company_key));
    const seen = new Set();
    const clean = [];
    for (const grant of grants) {
      const companyKey = typeof grant?.companyKey === "string" ? grant.companyKey.trim().toLowerCase() : "";
      const access = grant?.access;
      if (!companies.has(companyKey)) {
        return res.status(400).json({ error: "One of the companies is not in your catalogue." });
      }
      if (access !== "view" && access !== "edit") {
        return res.status(400).json({ error: "Access must be view or edit." });
      }
      if (seen.has(companyKey)) continue;
      seen.add(companyKey);
      clean.push({ companyKey, access });
    }

    await setEmployeeGrants({ organizerId, employeeId, grants: clean, grantedBy: req.auth.sub });
    const employees = await listEmployeeGrants(organizerId);
    return res.json({
      message: "Access updated.",
      employee: employees.find((row) => row.id === employeeId),
    });
  } catch (error) {
    return next(error);
  }
}

// An employee's own companies, so the app can show only their books.
async function getMyAccess(req, res, next) {
  try {
    if (req.auth.role !== "employee") {
      return res.json({ role: req.auth.role, companies: null });
    }
    const scope = await getEmployeeScope(req.auth.organizerId, req.auth.sub);
    const catalogue = await listCompanies(req.auth.organizerId);
    const nameByKey = new Map(catalogue.map((company) => [company.company_key, company.company_name]));
    const companies = [...scope.view].sort().map((companyKey) => ({
      companyKey,
      companyName: nameByKey.get(companyKey) || companyKey,
      access: scope.edit.has(companyKey) ? "edit" : "view",
    }));
    return res.json({ role: "employee", companies });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getCompanies, getEmployeeAccess, updateEmployeeAccess, getMyAccess };
