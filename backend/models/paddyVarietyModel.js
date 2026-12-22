const { randomUUID } = require("crypto");
const pool = require("../config/db");

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// viewKeys: for an employee, only the companies they can see.
async function listPaddyVarietiesByOrganizer(organizerId, viewKeys = null) {
  const params = [organizerId];
  let companyFilter = "";
  if (viewKeys) {
    params.push(viewKeys);
    companyFilter = "AND LOWER(TRIM(company_name)) = ANY($2::text[])";
  }
  const result = await pool.query(
    `SELECT id, organizer_id, company_name, variety, created_at
     FROM paddy_varieties
     WHERE organizer_id = $1 ${companyFilter}
     ORDER BY LOWER(company_name) ASC, LOWER(variety) ASC`,
    params,
  );
  return result.rows;
}

async function createPaddyVariety({ organizerId, companyName, variety }) {
  try {
    const result = await pool.query(
      `INSERT INTO paddy_varieties (id, organizer_id, company_name, variety)
       VALUES ($1, $2, $3, $4)
       RETURNING id, organizer_id, company_name, variety, created_at`,
      [randomUUID(), organizerId, companyName, variety],
    );
    return result.rows[0];
  } catch (error) {
    if (error.code === "23505") {
      throw createHttpError(
        409,
        "That variety already exists for this company.",
      );
    }
    throw error;
  }
}

module.exports = {
  createPaddyVariety,
  listPaddyVarietiesByOrganizer,
};

