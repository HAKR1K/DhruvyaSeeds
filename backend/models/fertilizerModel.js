const { randomUUID } = require("crypto");
const pool = require("../config/db");

// viewKeys limits company stock to those companies (null = organizer, sees everything).
// Common stock (company_key NULL) can be used for any company, so employees always see it.
async function getFertilizerWarehouse(organizerId, viewKeys = null) {
  const [fertilizers, statistics] = await Promise.all([
    pool.query(
      `SELECT f.id, f.fertilizer_name, f.package_size, f.cost, f.sell_price, f.quantity_bought,
              f.stock_available, f.purchase_cost_total, f.purchase_gst_total,
              f.company_key,
              (SELECT MIN(TRIM(pv.company_name)) FROM paddy_varieties AS pv
                WHERE pv.organizer_id = f.organizer_id AND LOWER(TRIM(pv.company_name)) = f.company_key) AS company_name,
              f.created_at, f.updated_at, f.delete_requested_at,
              e.username AS delete_requested_by_name
       FROM fertilizers AS f
       LEFT JOIN employees AS e ON e.id = f.delete_requested_by
       WHERE f.organizer_id = $1
         AND ($2::text[] IS NULL OR f.company_key IS NULL OR f.company_key = ANY($2::text[]))
       ORDER BY f.company_key ASC NULLS LAST, LOWER(f.fertilizer_name) ASC, LOWER(f.package_size) ASC, f.cost ASC, f.sell_price ASC`,
      [organizerId, viewKeys],
    ),
    pool.query(
      `SELECT
         COALESCE(SUM(f.purchase_cost_total), 0)::NUMERIC(14, 2) AS total_purchase_cost,
         COALESCE(SUM(s.sales_revenue), 0)::NUMERIC(14, 2) AS total_sales_revenue,
         COALESCE(SUM(s.sales_profit), 0)::NUMERIC(14, 2) AS gross_profit,
         COALESCE(SUM(f.stock_available * f.cost), 0)::NUMERIC(14, 2) AS remaining_stock_cost
       FROM fertilizers AS f
       -- Sales come from both the old issue table and fertilizer given on farmer pages.
       LEFT JOIN (
         SELECT fertilizer_id, SUM(revenue) AS sales_revenue, SUM(profit) AS sales_profit
         FROM (
           SELECT i.fertilizer_id,
                  i.quantity * i.unit_sell_price AS revenue,
                  i.quantity * (i.unit_sell_price - COALESCE(NULLIF(i.unit_cost, 0), f.cost)) AS profit
           FROM fertilizer_issues AS i
           JOIN fertilizers AS f ON f.id = i.fertilizer_id
           WHERE i.organizer_id = $1
           UNION ALL
           SELECT r.fertilizer_id, r.amount, r.amount - r.quantity * f.cost
           FROM farmer_records AS r
           JOIN fertilizers AS f ON f.id = r.fertilizer_id
           WHERE r.organizer_id = $1 AND r.record_type = 'fertilizer' AND r.archived_at IS NULL
         ) AS sales
         GROUP BY fertilizer_id
       ) AS s ON s.fertilizer_id = f.id
       WHERE f.organizer_id = $1
         AND ($2::text[] IS NULL OR f.company_key IS NULL OR f.company_key = ANY($2::text[]))`,
      [organizerId, viewKeys],
    ),
  ]);

  return {
    fertilizers: fertilizers.rows,
    statistics: statistics.rows[0],
  };
}

async function addFertilizerStock({
  organizerId,
  companyKey,
  fertilizerName,
  packageSize,
  cost,
  sellPrice,
  quantityBought,
  gstAmount,
}) {
  const result = await pool.query(
    `INSERT INTO fertilizers (
       id, organizer_id, company_key, fertilizer_name, package_size, cost, sell_price,
       quantity_bought, stock_available, purchase_cost_total, purchase_gst_total
     )
     VALUES ($1, $2, $10, $3, $4, $5, $6, $7, $7, $8, $9)
     ON CONFLICT (
       organizer_id,
       COALESCE(company_key, ''),
       LOWER(fertilizer_name),
       LOWER(package_size),
       cost,
       sell_price
     )
     DO UPDATE SET
       quantity_bought = fertilizers.quantity_bought + EXCLUDED.quantity_bought,
       stock_available = fertilizers.stock_available + EXCLUDED.stock_available,
       purchase_cost_total = fertilizers.purchase_cost_total + EXCLUDED.purchase_cost_total,
       purchase_gst_total = fertilizers.purchase_gst_total + EXCLUDED.purchase_gst_total,
       updated_at = NOW()
     RETURNING id, fertilizer_name, package_size, cost, sell_price,
               quantity_bought, stock_available, purchase_cost_total,
               purchase_gst_total, updated_at`,
    [
      randomUUID(),
      organizerId,
      fertilizerName,
      packageSize,
      cost,
      sellPrice,
      quantityBought,
      Number((Number(cost) * quantityBought).toFixed(2)),
      gstAmount,
      companyKey,
    ],
  );
  return result.rows[0];
}

// The company that owns a warehouse row, used to tag farmer records made from it.
async function findFertilizerCompany(organizerId, fertilizerId) {
  const result = await pool.query(
    `SELECT company_key FROM fertilizers WHERE organizer_id = $1 AND id = $2`,
    [organizerId, fertilizerId],
  );
  return result.rows[0] || null;
}

// Units already sold stay sold, so the new quantity can't go below them.
async function updateFertilizerStock({
  id,
  organizerId,
  fertilizerName,
  packageSize,
  cost,
  sellPrice,
  quantityBought,
  gstAmount,
}) {
  const result = await pool.query(
    `UPDATE fertilizers
     SET fertilizer_name = $3, package_size = $4, cost = $5, sell_price = $6,
         stock_available = $7::int - (quantity_bought - stock_available),
         quantity_bought = $7::int,
         purchase_cost_total = $8, purchase_gst_total = $9, updated_at = NOW()
     WHERE id = $1 AND organizer_id = $2
       AND quantity_bought - stock_available <= $7::int
     RETURNING id, fertilizer_name, package_size`,
    [
      id,
      organizerId,
      fertilizerName,
      packageSize,
      cost,
      sellPrice,
      quantityBought,
      Number((Number(cost) * quantityBought).toFixed(2)),
      gstAmount,
    ],
  );
  if (result.rows[0]) return { fertilizer: result.rows[0] };

  const existing = await pool.query(
    `SELECT quantity_bought - stock_available AS sold
     FROM fertilizers WHERE id = $1 AND organizer_id = $2`,
    [id, organizerId],
  );
  return existing.rows[0] ? { sold: existing.rows[0].sold } : {};
}

async function requestFertilizerDelete(organizerId, fertilizerId, employeeId) {
  const result = await pool.query(
    `UPDATE fertilizers
     SET delete_requested_by = $3, delete_requested_at = NOW()
     WHERE id = $1 AND organizer_id = $2
     RETURNING id`,
    [fertilizerId, organizerId, employeeId],
  );
  return result.rowCount > 0;
}

async function rejectFertilizerDelete(organizerId, fertilizerId) {
  const result = await pool.query(
    `UPDATE fertilizers
     SET delete_requested_by = NULL, delete_requested_at = NULL
     WHERE id = $1 AND organizer_id = $2 AND delete_requested_at IS NOT NULL
     RETURNING id`,
    [fertilizerId, organizerId],
  );
  return result.rowCount > 0;
}

async function deleteFertilizerStock(organizerId, fertilizerId) {
  const result = await pool.query(
    `DELETE FROM fertilizers AS f
     WHERE f.id = $1
       AND f.organizer_id = $2
       AND NOT EXISTS (
         SELECT 1
         FROM fertilizer_issues AS i
         WHERE i.fertilizer_id = f.id
       )
       AND NOT EXISTS (
         SELECT 1
         FROM farmer_records AS r
         WHERE r.fertilizer_id = f.id
       )
     RETURNING f.id`,
    [fertilizerId, organizerId],
  );
  if (result.rowCount) return "deleted";

  const existing = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM fertilizers
       WHERE id = $1 AND organizer_id = $2
     ) AS row_exists,
     EXISTS (
       SELECT 1 FROM fertilizer_issues
       WHERE fertilizer_id = $1 AND organizer_id = $2
     ) AS has_issues,
     EXISTS (
       SELECT 1 FROM farmer_records
       WHERE fertilizer_id = $1 AND organizer_id = $2
     ) AS has_records`,
    [fertilizerId, organizerId],
  );
  if (!existing.rows[0].row_exists) return "not_found";
  if (existing.rows[0].has_issues) return "has_issues";
  if (existing.rows[0].has_records) return "has_records";
  return "not_found";
}

module.exports = {
  addFertilizerStock,
  findFertilizerCompany,
  deleteFertilizerStock,
  getFertilizerWarehouse,
  rejectFertilizerDelete,
  requestFertilizerDelete,
  updateFertilizerStock,
};
