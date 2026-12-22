const pool = require("../config/db");
const { employeeFarmerCondition } = require("./farmerModel");

// One round trip for all the dashboard counts, instead of downloading every row.
async function getDashboardSummary(organizerId) {
  const result = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM farmers WHERE organizer_id = $1) AS farmers,
       (SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(UPPER(village)), ''), 'UNASSIGNED'))::int
          FROM farmers WHERE organizer_id = $1) AS villages,
       (SELECT COALESCE(json_agg(t), '[]'::json) FROM (
          SELECT v AS village, COUNT(*)::int AS count
          FROM (SELECT COALESCE(NULLIF(TRIM(UPPER(village)), ''), 'UNASSIGNED') AS v
                FROM farmers WHERE organizer_id = $1) AS per_farmer
          GROUP BY v ORDER BY count DESC, v ASC LIMIT 5
        ) AS t) AS top_villages,
       (SELECT COALESCE(json_agg(c ORDER BY LOWER(c.company)), '[]'::json) FROM (
          SELECT MIN(company_name) AS company, COUNT(*)::int AS count,
                 json_agg(variety ORDER BY LOWER(variety)) AS varieties
          FROM paddy_varieties WHERE organizer_id = $1
          GROUP BY LOWER(company_name)
        ) AS c) AS companies,
       (SELECT COUNT(*)::int FROM paddy_varieties WHERE organizer_id = $1) AS varieties,
       (SELECT COALESCE(SUM(stock_available), 0)::float8 FROM fertilizers WHERE organizer_id = $1) AS fertilizer_units`,
    [organizerId],
  );
  return result.rows[0];
}

// What an employee sees on the dashboard: only their companies and the farmers they can see.
// The warehouse is not split by company yet, so fertilizer units are not shown to employees.
async function getEmployeeDashboardSummary(organizerId, scope) {
  const params = [organizerId];
  const cond = employeeFarmerCondition(params, scope);
  const [counts, villages, companies] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS farmers,
              COUNT(DISTINCT COALESCE(NULLIF(TRIM(UPPER(f.village)), ''), 'UNASSIGNED'))::int AS villages
       FROM farmers AS f WHERE f.organizer_id = $1 AND ${cond}`,
      params,
    ),
    pool.query(
      `SELECT v AS village, COUNT(*)::int AS count FROM (
         SELECT COALESCE(NULLIF(TRIM(UPPER(f.village)), ''), 'UNASSIGNED') AS v
         FROM farmers AS f WHERE f.organizer_id = $1 AND ${cond}
       ) AS per_farmer GROUP BY v ORDER BY count DESC, v ASC LIMIT 5`,
      params,
    ),
    pool.query(
      `SELECT MIN(TRIM(company_name)) AS company, COUNT(*)::int AS count,
              json_agg(variety ORDER BY LOWER(variety)) AS varieties
       FROM paddy_varieties
       WHERE organizer_id = $1 AND LOWER(TRIM(company_name)) = ANY($2::text[])
       GROUP BY LOWER(TRIM(company_name))
       ORDER BY LOWER(MIN(TRIM(company_name)))`,
      [organizerId, scope.view],
    ),
  ]);
  const varietyCount = companies.rows.reduce((sum, row) => sum + row.count, 0);
  return {
    farmers: counts.rows[0].farmers,
    villages: counts.rows[0].villages,
    top_villages: villages.rows,
    companies: companies.rows,
    varieties: varietyCount,
    fertilizer_units: 0,
    scoped: true,
  };
}

module.exports = { getDashboardSummary, getEmployeeDashboardSummary };
