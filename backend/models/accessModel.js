const pool = require("../config/db");

// A company is identified by its name in lower case (the same key the company URLs use).
const companyKeySql = (column) => `LOWER(TRIM(${column}))`;

// Employee access per company. "view" = see the company's books; "edit" = also add data.
// Grants are never deleted: a change sets revoked_at on the old row and adds a new one,
// so the organizer keeps the history of who had access to what, and when.
async function ensureAccessSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_company_access (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      employee_id UUID NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
      company_key TEXT NOT NULL,
      access TEXT NOT NULL CHECK (access IN ('view', 'edit')),
      granted_by UUID,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ
    )
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS employee_company_access_active_idx
    ON employee_company_access (employee_id, company_key) WHERE revoked_at IS NULL
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS employee_company_access_by_organizer_idx
    ON employee_company_access (organizer_id, employee_id)
  `);
  // One assigned employee per company: the person who keeps that company's books.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_employees (
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      company_key TEXT NOT NULL,
      employee_id UUID NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
      assigned_by UUID,
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (organizer_id, company_key)
    )
  `);
  await pool.query(`
    ALTER TABLE farmer_records ADD COLUMN IF NOT EXISTS company_key TEXT
  `);
  // Labour is priced per hour; labour and harvesting may name a variety (optional).
  await pool.query(`
    ALTER TABLE farmer_records
      ADD COLUMN IF NOT EXISTS hours NUMERIC(8, 2),
      ADD COLUMN IF NOT EXISTS variety_name TEXT
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS farmer_records_by_company_idx
    ON farmer_records (organizer_id, company_key)
  `);
}

// Every company the organizer has listed, with its display name.
async function listCompanies(organizerId) {
  const result = await pool.query(
    `SELECT ${companyKeySql("company_name")} AS company_key,
            MIN(TRIM(company_name)) AS company_name,
            COUNT(*)::int AS variety_count
     FROM paddy_varieties
     WHERE organizer_id = $1
     GROUP BY ${companyKeySql("company_name")}
     ORDER BY MIN(LOWER(TRIM(company_name)))`,
    [organizerId],
  );
  return result.rows;
}

// Active grants for one employee: { view: Set, edit: Set } of company keys.
// "edit" implies view, so an edit company is also in the view set.
async function getEmployeeScope(organizerId, employeeId) {
  const result = await pool.query(
    `SELECT company_key, access FROM employee_company_access
     WHERE organizer_id = $1 AND employee_id = $2 AND revoked_at IS NULL`,
    [organizerId, employeeId],
  );
  const view = new Set();
  const edit = new Set();
  for (const row of result.rows) {
    view.add(row.company_key);
    if (row.access === "edit") edit.add(row.company_key);
  }
  return { view, edit };
}

// Every employee of the organizer with their active grants (for the organizer's access screen).
async function listEmployeeGrants(organizerId) {
  const result = await pool.query(
    `SELECT e.id, e.username, e.emp_id, e.is_active,
            COALESCE(json_agg(json_build_object('companyKey', g.company_key, 'access', g.access, 'grantedAt', g.granted_at)
              ORDER BY g.company_key) FILTER (WHERE g.id IS NOT NULL), '[]'::json) AS grants
     FROM employees AS e
     LEFT JOIN employee_company_access AS g
       ON g.employee_id = e.id AND g.revoked_at IS NULL
     WHERE e.organizer_id = $1
     GROUP BY e.id
     ORDER BY LOWER(e.username)`,
    [organizerId],
  );
  return result.rows;
}

// Replace an employee's active grants with the given list. Only changed grants are touched,
// so an unchanged grant keeps its original granted_at date.
async function setEmployeeGrants({ organizerId, employeeId, grants, grantedBy }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT id, company_key, access FROM employee_company_access
       WHERE organizer_id = $1 AND employee_id = $2 AND revoked_at IS NULL`,
      [organizerId, employeeId],
    );
    const wanted = new Map(grants.map((grant) => [grant.companyKey, grant.access]));
    const kept = new Set();
    for (const row of current.rows) {
      if (wanted.get(row.company_key) === row.access) {
        kept.add(row.company_key);
      } else {
        await client.query("UPDATE employee_company_access SET revoked_at = NOW() WHERE id = $1", [row.id]);
      }
    }
    for (const [companyKey, access] of wanted) {
      if (kept.has(companyKey)) continue;
      await client.query(
        `INSERT INTO employee_company_access (id, organizer_id, employee_id, company_key, access, granted_by)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)`,
        [organizerId, employeeId, companyKey, access, grantedBy],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// The employee assigned to a company, or null.
async function getCompanyEmployee(organizerId, companyKey) {
  const result = await pool.query(
    `SELECT e.id, e.username, e.emp_id
     FROM company_employees AS ce
     JOIN employees AS e ON e.id = ce.employee_id
     WHERE ce.organizer_id = $1 AND ce.company_key = $2`,
    [organizerId, companyKey],
  );
  return result.rows[0] || null;
}

// Assign one employee to a company (or clear it with employeeId = null). Assigning also gives
// that employee edit access to the company, keeping their other grants unchanged.
async function assignCompanyEmployee({ organizerId, companyKey, employeeId, grantedBy }) {
  if (!employeeId) {
    await pool.query(
      "DELETE FROM company_employees WHERE organizer_id = $1 AND company_key = $2",
      [organizerId, companyKey],
    );
    return null;
  }
  const employees = await listEmployeeGrants(organizerId);
  const employee = employees.find((item) => item.id === employeeId && item.is_active);
  if (!employee) throw new Error("Active employee not found.");

  const grants = (employee.grants || []).map((grant) => ({ companyKey: grant.companyKey, access: grant.access }));
  const current = grants.find((grant) => grant.companyKey === companyKey);
  if (!current || current.access !== "edit") {
    const next = grants.filter((grant) => grant.companyKey !== companyKey);
    next.push({ companyKey, access: "edit" });
    await setEmployeeGrants({ organizerId, employeeId, grants: next, grantedBy });
  }

  await pool.query(
    `INSERT INTO company_employees (organizer_id, company_key, employee_id, assigned_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (organizer_id, company_key)
     DO UPDATE SET employee_id = EXCLUDED.employee_id, assigned_by = EXCLUDED.assigned_by, assigned_at = NOW()`,
    [organizerId, companyKey, employeeId, grantedBy],
  );
  return getCompanyEmployee(organizerId, companyKey);
}

// What the signed-in user may see. The organizer sees everything (null); an employee sees
// only the companies granted to them, plus the farmers they added themselves.
async function scopeForRequest(auth) {
  if (!auth || auth.role !== "employee") return null;
  const scope = await getEmployeeScope(auth.organizerId, auth.sub);
  return { sub: auth.sub, view: [...scope.view], edit: [...scope.edit] };
}

module.exports = {
  scopeForRequest,
  ensureAccessSchema,
  getEmployeeScope,
  getCompanyEmployee,
  assignCompanyEmployee,
  listCompanies,
  listEmployeeGrants,
  setEmployeeGrants,
};
