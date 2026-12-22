const { randomUUID } = require("crypto");
const pool = require("../config/db");

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Every variety must belong to this organizer's catalogue.
async function assertVarietiesBelong(client, organizerId, varietyIds) {
  const unique = [...new Set(varietyIds)];
  if (!unique.length) return;
  const result = await client.query(
    "SELECT id FROM paddy_varieties WHERE organizer_id = $1 AND id = ANY($2::uuid[])",
    [organizerId, unique],
  );
  if (result.rows.length !== unique.length) {
    throw createHttpError(400, "One of the selected varieties is no longer in the catalogue.");
  }
}

// One row per farmer and variety. Entering the same variety again replaces its acres.
async function upsertPlantings(client, { organizerId, farmerUuid, plantings, enteredByEmpId = null }) {
  if (!plantings.length) return;
  await assertVarietiesBelong(client, organizerId, plantings.map((planting) => planting.varietyId));
  for (const planting of plantings) {
    await client.query(
      `INSERT INTO farmer_plantings (id, organizer_id, farmer_uuid, paddy_variety_id, acres, entered_by_emp_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (farmer_uuid, paddy_variety_id)
       DO UPDATE SET acres = EXCLUDED.acres,
                     entered_by_emp_id = EXCLUDED.entered_by_emp_id,
                     updated_at = NOW()`,
      [randomUUID(), organizerId, farmerUuid, planting.varietyId, planting.acres, enteredByEmpId],
    );
  }
}

// viewKeys: for an employee, only the companies they can see. The farmer's identity is always
// returned so a second employee links to the same farmer instead of creating a duplicate.
async function findFarmerWithPlantingsByAadhar(organizerId, aadharNumber, viewKeys = null) {
  const farmerResult = await pool.query(
    `SELECT id, farmer_id, farmer_name, village FROM farmers
     WHERE organizer_id = $1 AND aadhar_number = $2`,
    [organizerId, aadharNumber],
  );
  const farmer = farmerResult.rows[0];
  if (!farmer) return null;
  const params = [farmer.id];
  let companyFilter = "";
  if (viewKeys) {
    params.push(viewKeys);
    companyFilter = "AND LOWER(TRIM(pv.company_name)) = ANY($2::text[])";
  }
  const plantingResult = await pool.query(
    `SELECT fp.paddy_variety_id, pv.company_name, pv.variety, fp.acres
     FROM farmer_plantings AS fp
     JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
     WHERE fp.farmer_uuid = $1 ${companyFilter}
     ORDER BY LOWER(pv.company_name), LOWER(pv.variety)`,
    params,
  );
  return { farmer, plantings: plantingResult.rows };
}

async function listPlantingsByOrganizer(organizerId, viewKeys = null) {
  const params = [organizerId];
  let companyFilter = "";
  if (viewKeys) {
    params.push(viewKeys);
    companyFilter = "AND LOWER(TRIM(pv.company_name)) = ANY($2::text[])";
  }
  const result = await pool.query(
    `SELECT f.id AS farmer_uuid, f.farmer_id, f.farmer_name, f.village,
            fp.paddy_variety_id, pv.company_name, pv.variety, fp.acres
     FROM farmer_plantings AS fp
     JOIN farmers AS f ON f.id = fp.farmer_uuid
     JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
     WHERE fp.organizer_id = $1 ${companyFilter}
     ORDER BY LOWER(pv.company_name), LOWER(pv.variety), LOWER(f.farmer_name)`,
    params,
  );
  return result.rows;
}

// The seeds one farmer is cultivating, for the farmer's records page.
async function listPlantingsForFarmer(organizerId, farmerUuid) {
  const result = await pool.query(
    `SELECT fp.paddy_variety_id, pv.company_name, pv.variety, fp.acres
     FROM farmer_plantings AS fp
     JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
     WHERE fp.organizer_id = $1 AND fp.farmer_uuid = $2
     ORDER BY LOWER(pv.company_name), LOWER(pv.variety)`,
    [organizerId, farmerUuid],
  );
  return result.rows;
}

// True when the farmer has seeds planted for this company (company_key is lowercase).
async function farmerGrowsCompany(organizerId, farmerUuid, companyKey) {
  const result = await pool.query(
    `SELECT 1 FROM farmer_plantings AS fp
     JOIN paddy_varieties AS pv ON pv.id = fp.paddy_variety_id
     WHERE fp.organizer_id = $1 AND fp.farmer_uuid = $2 AND LOWER(TRIM(pv.company_name)) = $3
     LIMIT 1`,
    [organizerId, farmerUuid, companyKey],
  );
  return result.rowCount > 0;
}

module.exports = {
  farmerGrowsCompany,
  listPlantingsForFarmer,
  assertVarietiesBelong,
  findFarmerWithPlantingsByAadhar,
  listPlantingsByOrganizer,
  upsertPlantings,
};
