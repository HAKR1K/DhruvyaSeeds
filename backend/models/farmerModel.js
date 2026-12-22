const { randomInt, randomUUID } = require("crypto");
const pool = require("../config/db");
const { upsertPlantings } = require("./plantingModel");

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// For an employee: farmers they added, or farmers who have seeds in a company they can see.
// Pushes its parameters onto params and returns the SQL condition for alias f.
function employeeFarmerCondition(params, scope) {
  params.push(scope.sub);
  const subIndex = params.length;
  params.push(scope.view);
  const viewIndex = params.length;
  return `(
    (f.emp_id IS NOT NULL AND f.emp_id = (SELECT emp_id FROM employees WHERE id = $${subIndex}))
    OR EXISTS (
      SELECT 1 FROM farmer_plantings AS fp
      JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
      WHERE fp.farmer_uuid = f.id AND LOWER(TRIM(pv.company_name)) = ANY($${viewIndex}::text[])
    )
  )`;
}

async function listFarmersByOrganizer(organizerId, scope = null) {
  const params = [organizerId];
  const conditions = ["f.organizer_id = $1"];
  if (scope) conditions.push(employeeFarmerCondition(params, scope));
  const result = await pool.query(
    `SELECT f.id, f.farmer_id, f.organizer_id, f.emp_id,
            e.username AS employee_username, f.farmer_name, f.father_name,
            f.village, f.phone_number, f.aadhar_number, f.created_at
     FROM farmers AS f
     LEFT JOIN employees AS e ON e.emp_id = f.emp_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY LOWER(f.village) ASC, LOWER(f.farmer_name) ASC`,
    params,
  );
  // Companies each farmer grows, the same rule as the paged list: employees see only companies they can view.
  const farmerIds = result.rows.map((row) => row.id);
  const companiesByFarmer = new Map();
  if (farmerIds.length) {
    const companyParams = [organizerId, farmerIds];
    let companyFilter = "";
    if (scope) {
      companyParams.push(scope.view);
      companyFilter = "AND LOWER(TRIM(pv.company_name)) = ANY($3::text[])";
    }
    const companyResult = await pool.query(
      `SELECT fp.farmer_uuid, TRIM(pv.company_name) AS company_name
       FROM farmer_plantings AS fp
       JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
       WHERE fp.organizer_id = $1 AND fp.farmer_uuid = ANY($2::uuid[]) ${companyFilter}
       GROUP BY fp.farmer_uuid, TRIM(pv.company_name)
       ORDER BY TRIM(pv.company_name)`,
      companyParams,
    );
    for (const row of companyResult.rows) {
      if (!companiesByFarmer.has(row.farmer_uuid)) companiesByFarmer.set(row.farmer_uuid, []);
      companiesByFarmer.get(row.farmer_uuid).push(row.company_name);
    }
  }
  return result.rows.map((row) => ({ ...row, companies: companiesByFarmer.get(row.id) || [] }));
}

// One page of farmers, with search and village filtering done in the database.
async function listFarmersPage({ organizerId, page, limit, search = "", village = "all", scope = null }) {
  const params = [organizerId];
  const conditions = ["f.organizer_id = $1"];
  if (scope) conditions.push(employeeFarmerCondition(params, scope));
  if (village && village !== "all") {
    params.push(village.toUpperCase());
    conditions.push(`UPPER(f.village) = $${params.length}`);
  }
  const term = search.trim();
  if (term) {
    params.push(`%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
    const placeholder = `$${params.length}`;
    conditions.push(`(
      f.farmer_name ILIKE ${placeholder} OR f.father_name ILIKE ${placeholder} OR
      f.village ILIKE ${placeholder} OR f.farmer_id ILIKE ${placeholder} OR
      f.phone_number ILIKE ${placeholder} OR f.aadhar_number ILIKE ${placeholder} OR
      COALESCE(f.emp_id, 'organizer') ILIKE ${placeholder} OR e.username ILIKE ${placeholder}
    )`);
  }
  const where = conditions.join(" AND ");
  const from = `FROM farmers AS f LEFT JOIN employees AS e ON e.emp_id = f.emp_id WHERE ${where}`;
  const offset = (page - 1) * limit;

  const villageParams = [organizerId];
  const villageConditions = ["f.organizer_id = $1"];
  if (scope) villageConditions.push(employeeFarmerCondition(villageParams, scope));

  const [countResult, rowsResult, villageResult] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${from}`, params),
    pool.query(
      `SELECT f.id, f.farmer_id, f.organizer_id, f.emp_id,
              e.username AS employee_username, f.farmer_name, f.father_name,
              f.village, f.phone_number, f.aadhar_number, f.created_at
       ${from}
       ORDER BY LOWER(f.village) ASC, LOWER(f.farmer_name) ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    pool.query(
      `SELECT UPPER(f.village) AS village, COUNT(*)::int AS count
       FROM farmers AS f WHERE ${villageConditions.join(" AND ")}
       GROUP BY UPPER(f.village) ORDER BY UPPER(f.village)`,
      villageParams,
    ),
  ]);
  // Companies each farmer on this page grows. Employees only see companies they can view.
  const farmerIds = rowsResult.rows.map((row) => row.id);
  const companyParams = [organizerId, farmerIds];
  let companyFilter = "";
  if (scope) {
    companyParams.push(scope.view);
    companyFilter = "AND LOWER(TRIM(pv.company_name)) = ANY($3::text[])";
  }
  const companyResult = farmerIds.length
    ? await pool.query(
        `SELECT fp.farmer_uuid, TRIM(pv.company_name) AS company_name
         FROM farmer_plantings AS fp
         JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
         WHERE fp.organizer_id = $1 AND fp.farmer_uuid = ANY($2::uuid[]) ${companyFilter}
         GROUP BY fp.farmer_uuid, TRIM(pv.company_name)
         ORDER BY TRIM(pv.company_name)`,
        companyParams,
      )
    : { rows: [] };
  const companiesByFarmer = new Map();
  for (const row of companyResult.rows) {
    if (!companiesByFarmer.has(row.farmer_uuid)) companiesByFarmer.set(row.farmer_uuid, []);
    companiesByFarmer.get(row.farmer_uuid).push(row.company_name);
  }
  return {
    farmers: rowsResult.rows.map((row) => ({ ...row, companies: companiesByFarmer.get(row.id) || [] })),
    total: countResult.rows[0].total,
    villages: villageResult.rows,
  };
}

async function listFarmerCommits({ organizerId, empId, role }) {
  if (role === "organizer") {
    const result = await pool.query(
      `SELECT c.id, c.organizer_id, c.emp_id, e.username AS employee_username,
              c.farmer_name, c.father_name, c.village, c.phone_number,
              c.aadhar_number, c.status, c.rejection_reason,
              c.merged_farmer_id, c.reviewed_at, c.created_at
       FROM farmer_commits AS c
       LEFT JOIN employees AS e ON e.emp_id = c.emp_id
       WHERE c.organizer_id = $1
       ORDER BY (c.status = 'pending') DESC, LOWER(COALESCE(e.username, '')) ASC, c.created_at DESC`,
      [organizerId],
    );
    return result.rows;
  }

  const result = await pool.query(
    `SELECT c.id, c.organizer_id, c.emp_id, e.username AS employee_username,
            c.farmer_name, c.father_name, c.village, c.phone_number,
            c.aadhar_number, c.status, c.rejection_reason,
            c.merged_farmer_id, c.reviewed_at, c.created_at
     FROM farmer_commits AS c
     LEFT JOIN employees AS e ON e.emp_id = c.emp_id
     WHERE c.organizer_id = $1 AND c.emp_id = $2
     ORDER BY c.created_at DESC`,
    [organizerId, empId],
  );
  return result.rows;
}

async function createFarmerCommit(commit) {
  const {
    organizerId,
    empId,
    farmerName,
    fatherName,
    village,
    phoneNumber,
    aadharNumber,
    plantings = [],
  } = commit;

  const result = await pool.query(
    `INSERT INTO farmer_commits (
       id, organizer_id, emp_id, farmer_name, father_name,
       village, phone_number, aadhar_number, plantings
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, organizer_id, emp_id, farmer_name, father_name,
               village, phone_number, aadhar_number, status,
               rejection_reason, merged_farmer_id, reviewed_at, created_at`,
    [
      randomUUID(),
      organizerId,
      empId,
      farmerName,
      fatherName,
      village,
      phoneNumber,
      aadharNumber,
      JSON.stringify(plantings),
    ],
  );
  return result.rows[0];
}

async function insertFarmerWithUniqueId(client, farmer) {
  const {
    organizerId,
    empId = null,
    farmerName,
    fatherName,
    village,
    phoneNumber,
    aadharNumber,
    verifiedBy = null,
  } = farmer;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const farmerId = `FRM-${randomInt(10000, 100000)}`;
    await client.query("SAVEPOINT insert_farmer");
    try {
      const insertResult = await client.query(
        `INSERT INTO farmers (
           id, farmer_id, organizer_id, emp_id, farmer_name, father_name,
           village, phone_number, aadhar_number, verified_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, farmer_id, organizer_id, emp_id, farmer_name, father_name,
                   village, phone_number, aadhar_number, created_at`,
        [
          randomUUID(),
          farmerId,
          organizerId,
          empId,
          farmerName,
          fatherName,
          village,
          phoneNumber,
          aadharNumber,
          verifiedBy,
        ],
      );
      await client.query("RELEASE SAVEPOINT insert_farmer");
      return insertResult.rows[0];
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT insert_farmer");
      if (
        error.code === "23505" &&
        error.constraint === "farmers_organizer_aadhar_key"
      ) {
        throw createHttpError(
          409,
          "A farmer with this Aadhar number is already in the database.",
        );
      }
      if (
        error.code !== "23505" ||
        error.constraint !== "farmers_farmer_id_key" ||
        attempt === 9
      ) {
        throw error;
      }
    }
  }
}

async function createFarmerDirect(farmer) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Same Aadhar as an existing farmer: link the plantings to that farmer instead of failing.
    const existing = await client.query(
      `SELECT id, farmer_id, farmer_name, village FROM farmers
       WHERE organizer_id = $1 AND aadhar_number = $2
       FOR UPDATE`,
      [farmer.organizerId, farmer.aadharNumber],
    );
    const linked = Boolean(existing.rows[0]);
    const farmerRow = linked ? existing.rows[0] : await insertFarmerWithUniqueId(client, farmer);
    await upsertPlantings(client, {
      organizerId: farmer.organizerId,
      farmerUuid: farmerRow.id,
      plantings: farmer.plantings || [],
    });
    await client.query("COMMIT");
    return { farmer: farmerRow, linked };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function approveFarmerCommit({ commitId, organizerId, reviewerId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const commitResult = await client.query(
      `SELECT * FROM farmer_commits
       WHERE id = $1 AND organizer_id = $2
       FOR UPDATE`,
      [commitId, organizerId],
    );
    const commit = commitResult.rows[0];
    if (!commit) {
      throw createHttpError(404, "Farmer commit not found.");
    }
    if (commit.status !== "pending") {
      throw createHttpError(409, "This commit has already been reviewed.");
    }

    const existingFarmer = await client.query(
      `SELECT id, farmer_id, farmer_name, village FROM farmers
       WHERE organizer_id = $1 AND aadhar_number = $2
       FOR UPDATE`,
      [commit.organizer_id, commit.aadhar_number],
    );
    const farmerRow =
      existingFarmer.rows[0] ||
      (await insertFarmerWithUniqueId(client, {
        organizerId: commit.organizer_id,
        empId: commit.emp_id,
        farmerName: commit.farmer_name.toUpperCase(),
        fatherName: commit.father_name?.toUpperCase() ?? null,
        village: commit.village.toUpperCase(),
        phoneNumber: commit.phone_number,
        aadharNumber: commit.aadhar_number,
        verifiedBy: reviewerId,
      }));
    await upsertPlantings(client, {
      organizerId: commit.organizer_id,
      farmerUuid: farmerRow.id,
      plantings: commit.plantings || [],
      enteredByEmpId: commit.emp_id,
    });

    const updatedCommitResult = await client.query(
      `UPDATE farmer_commits
       SET status = 'approved',
           merged_farmer_id = $1,
           reviewed_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [farmerRow.farmer_id, commit.id],
    );

    await client.query("COMMIT");
    return {
      farmer: farmerRow,
      commit: updatedCommitResult.rows[0],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "22P02") {
      throw createHttpError(400, "Invalid commit ID.");
    }
    throw error;
  } finally {
    client.release();
  }
}

async function rejectFarmerCommit({ commitId, organizerId, reason }) {
  try {
    const result = await pool.query(
      `UPDATE farmer_commits
       SET status = 'rejected',
           rejection_reason = $3,
           reviewed_at = NOW()
       WHERE id = $1 AND organizer_id = $2 AND status = 'pending'
       RETURNING *`,
      [commitId, organizerId, reason || null],
    );
    if (result.rows[0]) {
      return result.rows[0];
    }

    const existing = await pool.query(
      "SELECT status FROM farmer_commits WHERE id = $1 AND organizer_id = $2",
      [commitId, organizerId],
    );
    if (!existing.rows[0]) {
      throw createHttpError(404, "Farmer commit not found.");
    }
    throw createHttpError(409, "This commit has already been reviewed.");
  } catch (error) {
    if (error.code === "22P02") {
      throw createHttpError(400, "Invalid commit ID.");
    }
    throw error;
  }
}

module.exports = {
  employeeFarmerCondition,
  approveFarmerCommit,
  createFarmerCommit,
  createFarmerDirect,
  listFarmerCommits,
  listFarmersByOrganizer,
  listFarmersPage,
  rejectFarmerCommit,
};

