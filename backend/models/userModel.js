const { randomInt } = require("crypto");
const pool = require("../config/db");

async function backfillMissingEmployeeIds() {
  const missing = await pool.query(
    "SELECT id FROM employees WHERE emp_id IS NULL",
  );
  if (!missing.rows.length) return;

  const existing = await pool.query(
    "SELECT emp_id FROM employees WHERE emp_id IS NOT NULL",
  );
  const usedIds = new Set(existing.rows.map((row) => row.emp_id));

  for (const row of missing.rows) {
    let empId;
    do {
      empId = String(randomInt(10000, 100000));
    } while (usedIds.has(empId));
    usedIds.add(empId);
    await pool.query("UPDATE employees SET emp_id = $1 WHERE id = $2", [
      empId,
      row.id,
    ]);
  }
}

async function initializeSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS organizers (
      id UUID PRIMARY KEY,
      username TEXT NOT NULL,
      org_id TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT organizers_username_key UNIQUE (username),
      CONSTRAINT organizers_org_id_key UNIQUE (org_id),
      CONSTRAINT organizers_phone_number_key UNIQUE (phone_number)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employees (
      id UUID PRIMARY KEY,
      emp_id TEXT,
      username TEXT NOT NULL,
      phone_number TEXT,
      organizer_name TEXT NOT NULL,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT employees_organizer_username_key UNIQUE (organizer_id, username)
    )
  `);
  await pool.query(`
    ALTER TABLE employees
    ADD COLUMN IF NOT EXISTS phone_number TEXT
  `);
  await pool.query(`
    ALTER TABLE employees
    ADD COLUMN IF NOT EXISTS emp_id TEXT
  `);
  await pool.query(`
    ALTER TABLE employees
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE
  `);

  const legacy = await pool.query(`
    SELECT to_regclass('public.users') IS NOT NULL AS exists
  `);
  if (legacy.rows[0].exists) {
    await pool.query(`
      INSERT INTO organizers (id, username, org_id, phone_number, password_hash, created_at)
      SELECT id, username, organizer_code, phone_number, password_hash, created_at
      FROM users
      WHERE role = 'organizer'
        AND username IS NOT NULL
        AND organizer_code IS NOT NULL
        AND phone_number IS NOT NULL
      ON CONFLICT (id) DO NOTHING
    `);
    await pool.query(`
      INSERT INTO employees (id, username, organizer_name, organizer_id, password_hash, created_at)
      SELECT employee.id, employee.username, organizer.username, employee.organizer_id,
             employee.password_hash, employee.created_at
      FROM users AS employee
      JOIN organizers AS organizer ON organizer.org_id = employee.organizer_id
      WHERE employee.role = 'employee'
        AND employee.username IS NOT NULL
      ON CONFLICT (id) DO NOTHING
    `);
    await pool.query("DROP TABLE users");
  }

  await backfillMissingEmployeeIds();

  await pool.query(`
    ALTER TABLE employees
    ALTER COLUMN emp_id SET NOT NULL
  `);
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'employees_emp_id_key'
      ) THEN
        ALTER TABLE employees
        ADD CONSTRAINT employees_emp_id_key UNIQUE (emp_id);
      END IF;
    END $$;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS farmers (
      id UUID PRIMARY KEY,
      farmer_id TEXT NOT NULL,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      emp_id TEXT REFERENCES employees (emp_id),
      farmer_name TEXT NOT NULL,
      father_name TEXT,
      village TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      aadhar_number TEXT NOT NULL,
      verified_by UUID REFERENCES organizers (id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT farmers_farmer_id_key UNIQUE (farmer_id),
      CONSTRAINT farmers_organizer_aadhar_key UNIQUE (organizer_id, aadhar_number)
    )
  `);
  await pool.query(`
    ALTER TABLE farmers
    ALTER COLUMN emp_id DROP NOT NULL
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS farmer_commits (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      emp_id TEXT NOT NULL REFERENCES employees (emp_id),
      farmer_name TEXT NOT NULL,
      father_name TEXT,
      village TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      aadhar_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      rejection_reason TEXT,
      merged_farmer_id TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT farmer_commits_status_check CHECK (status IN ('pending', 'approved', 'rejected'))
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS paddy_varieties (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      company_name TEXT NOT NULL,
      variety TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS paddy_varieties_unique_idx
    ON paddy_varieties (organizer_id, LOWER(company_name), LOWER(variety))
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS fertilizers (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      fertilizer_name TEXT NOT NULL,
      package_size TEXT NOT NULL DEFAULT '1 kg',
      cost NUMERIC(12, 2) NOT NULL CHECK (cost >= 0),
      sell_price NUMERIC(12, 2) NOT NULL CHECK (sell_price >= 0),
      quantity_bought INTEGER NOT NULL CHECK (quantity_bought > 0),
      stock_available INTEGER NOT NULL CHECK (stock_available >= 0),
      purchase_cost_total NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (purchase_cost_total >= 0),
      purchase_gst_total NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (purchase_gst_total >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fertilizers_stock_not_over_bought CHECK (stock_available <= quantity_bought)
    )
  `);
  await pool.query(`
    ALTER TABLE fertilizers
    ADD COLUMN IF NOT EXISTS package_size TEXT NOT NULL DEFAULT '1 kg'
  `);
  await pool.query(`
    ALTER TABLE fertilizers
    ADD COLUMN IF NOT EXISTS purchase_cost_total NUMERIC(14, 2) NOT NULL DEFAULT 0
  `);
  await pool.query(`
    ALTER TABLE fertilizers
    ADD COLUMN IF NOT EXISTS purchase_gst_total NUMERIC(14, 2) NOT NULL DEFAULT 0
      CHECK (purchase_gst_total >= 0)
  `);
  await pool.query(`
    UPDATE fertilizers
    SET purchase_cost_total = quantity_bought * cost
    WHERE purchase_cost_total = 0 AND quantity_bought > 0
  `);
  // Each company keeps its own fertilizer stock, so the same product can exist once per company.
  await pool.query(`
    ALTER TABLE fertilizers ADD COLUMN IF NOT EXISTS company_key TEXT
  `);
  await pool.query(`
    DROP INDEX IF EXISTS fertilizers_name_per_organizer_idx
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS fertilizers_name_per_organizer_idx
    ON fertilizers (
      organizer_id,
      COALESCE(company_key, ''),
      LOWER(fertilizer_name),
      LOWER(package_size),
      cost,
      sell_price
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS fertilizers_by_company_idx
    ON fertilizers (organizer_id, company_key)
  `);
  await pool.query(`
    ALTER TABLE farmer_records ADD COLUMN IF NOT EXISTS company_key TEXT
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS farmer_records_by_company_book_idx
    ON farmer_records (organizer_id, company_key, record_type)
    WHERE archived_at IS NULL
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS fertilizer_issues (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      fertilizer_id UUID NOT NULL REFERENCES fertilizers (id),
      farmer_id UUID NOT NULL REFERENCES farmers (id),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_sell_price NUMERIC(12, 2) NOT NULL CHECK (unit_sell_price >= 0),
      issued_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    ALTER TABLE fertilizer_issues
    ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS fertilizer_issues_by_organizer_idx
    ON fertilizer_issues (organizer_id, created_at DESC)
  `);
  await pool.query(`
    ALTER TABLE fertilizers
      ADD COLUMN IF NOT EXISTS delete_requested_by UUID,
      ADD COLUMN IF NOT EXISTS delete_requested_at TIMESTAMPTZ
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS farmer_records (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      farmer_uuid UUID NOT NULL REFERENCES farmers (id),
      record_type TEXT NOT NULL CHECK (
        record_type IN ('loan', 'repayment', 'fertilizer', 'labour', 'harvesting', 'yield', 'misc')
      ),
      amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
      recorded_on DATE NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      interest_rate NUMERIC(7, 4) CHECK (interest_rate >= 0 AND interest_rate <= 100),
      interest_until DATE,
      fertilizer_id UUID REFERENCES fertilizers (id) ON DELETE RESTRICT,
      quantity NUMERIC(12, 3) CHECK (quantity > 0),
      rate_per_unit NUMERIC(12, 2) CHECK (rate_per_unit >= 0),
      created_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT farmer_records_type_fields_check CHECK (
        (record_type = 'loan' AND interest_rate IS NOT NULL)
        OR (record_type <> 'loan' AND interest_rate IS NULL AND interest_until IS NULL)
      ),
      CONSTRAINT farmer_records_fertilizer_fields_check CHECK (
        (record_type = 'fertilizer' AND fertilizer_id IS NOT NULL AND quantity IS NOT NULL)
        OR (record_type IN ('yield', 'labour', 'harvesting') AND fertilizer_id IS NULL AND quantity IS NOT NULL)
        OR (
          record_type NOT IN ('fertilizer', 'yield', 'labour', 'harvesting')
          AND fertilizer_id IS NULL
          AND quantity IS NULL
        )
      ),
      CONSTRAINT farmer_records_yield_fields_check CHECK (
        (record_type IN ('yield', 'labour', 'harvesting') AND quantity IS NOT NULL AND rate_per_unit IS NOT NULL)
        OR (record_type NOT IN ('yield', 'labour', 'harvesting') AND rate_per_unit IS NULL)
      )
    )
  `);
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'farmer_records'::regclass
          AND conname = 'farmer_records_yield_fields_check'
          AND pg_get_constraintdef(oid) LIKE '%harvesting%'
      ) THEN
        ALTER TABLE farmer_records
          DROP CONSTRAINT IF EXISTS farmer_records_yield_fields_check;
        ALTER TABLE farmer_records
          ADD CONSTRAINT farmer_records_yield_fields_check CHECK (
            (record_type IN ('yield', 'labour', 'harvesting') AND quantity IS NOT NULL AND rate_per_unit IS NOT NULL)
            OR (record_type NOT IN ('yield', 'labour', 'harvesting') AND rate_per_unit IS NULL)
          );
      END IF;
    END $$;
  `);
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'farmer_records'::regclass
          AND conname = 'farmer_records_fertilizer_fields_check'
          AND pg_get_constraintdef(oid) LIKE '%harvesting%'
      ) THEN
        ALTER TABLE farmer_records
          DROP CONSTRAINT IF EXISTS farmer_records_fertilizer_fields_check;
        ALTER TABLE farmer_records
          ADD CONSTRAINT farmer_records_fertilizer_fields_check CHECK (
            (record_type = 'fertilizer' AND fertilizer_id IS NOT NULL AND quantity IS NOT NULL)
            OR (record_type IN ('yield', 'labour', 'harvesting') AND fertilizer_id IS NULL AND quantity IS NOT NULL)
            OR (
              record_type NOT IN ('fertilizer', 'yield', 'labour', 'harvesting')
              AND fertilizer_id IS NULL
              AND quantity IS NULL
            )
          );
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'farmer_records'::regclass
          AND conname = 'farmer_records_fertilizer_id_fkey'
          AND confdeltype = 'r'
      ) THEN
        ALTER TABLE farmer_records
          DROP CONSTRAINT IF EXISTS farmer_records_fertilizer_id_fkey;
        ALTER TABLE farmer_records
          ADD CONSTRAINT farmer_records_fertilizer_id_fkey
          FOREIGN KEY (fertilizer_id) REFERENCES fertilizers (id) ON DELETE RESTRICT;
      END IF;
    END $$;
  `);
  await pool.query(`
    ALTER TABLE farmer_records
      ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS archived_by UUID,
      ADD COLUMN IF NOT EXISTS worker_name TEXT,
      ADD COLUMN IF NOT EXISTS bag_weight_kg NUMERIC(8, 2) CHECK (bag_weight_kg > 0)
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS farmer_records_by_farmer_idx
    ON farmer_records (organizer_id, farmer_uuid, recorded_on DESC, created_at DESC)
  `);
  await pool.query(`
    ALTER TABLE farmer_commits
      ADD COLUMN IF NOT EXISTS plantings JSONB NOT NULL DEFAULT '[]'::jsonb
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS farmer_plantings (
      id UUID PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES organizers (org_id),
      farmer_uuid UUID NOT NULL REFERENCES farmers (id) ON DELETE CASCADE,
      paddy_variety_id UUID NOT NULL REFERENCES paddy_varieties (id) ON DELETE RESTRICT,
      acres NUMERIC(10, 2) NOT NULL CHECK (acres > 0),
      entered_by_emp_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT farmer_plantings_farmer_variety_key UNIQUE (farmer_uuid, paddy_variety_id)
    )
  `);
}

async function createOrganizer(user) {
  const { id, organizerCode, username, phoneNumber, passwordHash } = user;
  const result = await pool.query(
    `INSERT INTO organizers (id, username, org_id, phone_number, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, 'organizer'::text AS role, org_id AS organizer_code, username,
               phone_number, created_at`,
    [id, username, organizerCode, phoneNumber, passwordHash],
  );
  return result.rows[0];
}

// Older accounts are stored in lowercase, so the unique constraint alone would
// allow "anita" and "ANITA" side by side.
async function assertUsernameFree(organizerId, username, exceptId = null) {
  const result = await pool.query(
    `SELECT 1 FROM employees
     WHERE organizer_id = $1 AND UPPER(username) = UPPER($2)
       AND id IS DISTINCT FROM $3::uuid`,
    [organizerId, username, exceptId],
  );
  if (result.rows.length) {
    const error = new Error("An employee with that username already exists in your account.");
    error.code = "23505";
    throw error;
  }
}

async function createEmployee(user) {
  const { id, empId, organizerId, username, phoneNumber, passwordHash } = user;
  const organizer = await pool.query(
    "SELECT username FROM organizers WHERE org_id = $1",
    [organizerId],
  );
  if (!organizer.rows[0]) {
    const error = new Error("The Organizer ID does not exist.");
    error.status = 400;
    throw error;
  }

  await assertUsernameFree(organizerId, username);

  const result = await pool.query(
    `INSERT INTO employees (id, emp_id, username, phone_number, organizer_name, organizer_id, password_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, 'employee'::text AS role, emp_id, organizer_id, organizer_name, username, phone_number, created_at`,
    [
      id,
      empId,
      username,
      phoneNumber,
      organizer.rows[0].username,
      organizerId,
      passwordHash,
    ],
  );
  return result.rows[0];
}

async function findOrganizersByIdentifier(identifier) {
  const result = await pool.query(
    `SELECT id, 'organizer'::text AS role, org_id AS organizer_code,
            NULL::text AS organizer_id, NULL::text AS emp_id, username, phone_number, password_hash
     FROM organizers
     WHERE username = $1 OR phone_number = $1`,
    [identifier],
  );
  return result.rows;
}

async function findEmployeeByUsername(organizerCode, username) {
  const result = await pool.query(
    `SELECT id, 'employee'::text AS role, NULL::text AS organizer_code, organizer_id,
            emp_id, organizer_name, username, phone_number, password_hash
     FROM employees
     WHERE organizer_id = $1 AND UPPER(username) = UPPER($2) AND is_active = TRUE`,
    [organizerCode, username],
  );
  return result.rows[0] || null;
}

async function findEmployeesByOrganizer(organizerCode) {
  const result = await pool.query(
    `SELECT id, emp_id, username, phone_number, organizer_name, organizer_id,
            is_active, created_at
     FROM employees
     WHERE organizer_id = $1
     ORDER BY created_at DESC`,
    [organizerCode],
  );
  return result.rows;
}

async function findActiveEmployeeById(id) {
  const result = await pool.query(
    "SELECT id FROM employees WHERE id = $1 AND is_active = TRUE",
    [id],
  );
  return result.rows[0] || null;
}

async function updateEmployeeByOrganizer({
  id,
  organizerId,
  username,
  phoneNumber,
  passwordHash,
}) {
  await assertUsernameFree(organizerId, username, id);
  const values = [id, organizerId, username, phoneNumber];
  const passwordUpdate = passwordHash
    ? ", password_hash = $5"
    : "";
  if (passwordHash) values.push(passwordHash);

  const result = await pool.query(
    `UPDATE employees
     SET username = $3, phone_number = $4${passwordUpdate}
     WHERE id = $1 AND organizer_id = $2 AND is_active = TRUE
     RETURNING id, emp_id, username, phone_number, organizer_name,
               organizer_id, is_active, created_at`,
    values,
  );
  return result.rows[0] || null;
}

async function setEmployeeArchived({ id, organizerId, isArchived }) {
  const result = await pool.query(
    `UPDATE employees
     SET is_active = $3
     WHERE id = $1 AND organizer_id = $2
     RETURNING id, emp_id, username, phone_number, organizer_name,
               organizer_id, is_active, created_at`,
    [id, organizerId, !isArchived],
  );
  return result.rows[0] || null;
}

async function deleteEmployeeByOrganizer({ id, organizerId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const employeeResult = await client.query(
      `SELECT id, emp_id, username
       FROM employees
       WHERE id = $1 AND organizer_id = $2
       FOR UPDATE`,
      [id, organizerId],
    );
    const employee = employeeResult.rows[0];
    if (!employee) {
      const error = new Error("Employee not found.");
      error.status = 404;
      throw error;
    }

    const references = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM farmers WHERE emp_id = $1) OR
         EXISTS (SELECT 1 FROM farmer_commits WHERE emp_id = $1) OR
         EXISTS (SELECT 1 FROM farmer_records WHERE created_by = $2) OR
         EXISTS (SELECT 1 FROM fertilizer_issues WHERE issued_by = $2) AS has_history`,
      [employee.emp_id, id],
    );
    if (references.rows[0].has_history) {
      const error = new Error(
        "This employee has linked farmer, record or approval history and cannot be deleted. Archive them instead.",
      );
      error.status = 409;
      throw error;
    }

    await client.query(
      "DELETE FROM employees WHERE id = $1 AND organizer_id = $2",
      [id, organizerId],
    );
    await client.query("COMMIT");
    return employee;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findPublicUserById(id) {
  const result = await pool.query(
    `SELECT id, 'organizer'::text AS role, org_id AS organizer_code,
            NULL::text AS organizer_id, NULL::text AS emp_id, username, phone_number, created_at
     FROM organizers
     WHERE id = $1
     UNION ALL
     SELECT id, 'employee'::text AS role, NULL::text AS organizer_code, organizer_id,
            emp_id, username, phone_number, created_at
     FROM employees
     WHERE id = $1 AND is_active = TRUE`,
    [id],
  );
  return result.rows[0] || null;
}

// Indexes for the queries the app runs on every page. Safe to run on every start: IF NOT EXISTS.
async function ensureIndexes() {
  const statements = [
    "CREATE INDEX IF NOT EXISTS farmer_plantings_by_organizer_idx ON farmer_plantings (organizer_id)",
    "CREATE INDEX IF NOT EXISTS farmers_by_emp_idx ON farmers (emp_id)",
    "CREATE INDEX IF NOT EXISTS farmers_by_organizer_village_idx ON farmers (organizer_id, UPPER(village))",
    "CREATE INDEX IF NOT EXISTS farmer_records_by_fertilizer_idx ON farmer_records (fertilizer_id) WHERE fertilizer_id IS NOT NULL",
    "CREATE INDEX IF NOT EXISTS farmer_records_by_creator_idx ON farmer_records (created_by)",
    "CREATE INDEX IF NOT EXISTS farmer_commits_by_organizer_status_idx ON farmer_commits (organizer_id, status, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS employees_by_organizer_active_idx ON employees (organizer_id, is_active)",
    "CREATE INDEX IF NOT EXISTS fertilizers_in_stock_idx ON fertilizers (organizer_id) WHERE stock_available > 0",
  ];
  for (const statement of statements) {
    await pool.query(statement);
  }
}

module.exports = {
  ensureIndexes,
  createEmployee,
  createOrganizer,
  findEmployeeByUsername,
  findActiveEmployeeById,
  findEmployeesByOrganizer,
  findOrganizersByIdentifier,
  findPublicUserById,
  updateEmployeeByOrganizer,
  setEmployeeArchived,
  deleteEmployeeByOrganizer,
  initializeSchema,
};
