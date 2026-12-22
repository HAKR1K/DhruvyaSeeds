const pool = require("../config/db");

const COMPANY_BOOK_TYPES = ["fertilizer", "labour", "harvesting", "yield"];
const MONEY_TYPES = ["loan", "repayment", "misc"];

const emptyBook = () => ({ entries: 0, amount: 0, quantity: 0 });

function num(value) {
  return Number(Number(value || 0).toFixed(2));
}

async function getCompanyAnalysis(organizerId, companies, viewKeys = null) {
  const visible = (key) => !viewKeys || viewKeys.includes(key);
  const [plantings, records, money] = await Promise.all([
    pool.query(
      `SELECT LOWER(TRIM(pv.company_name)) AS company_key,
              COUNT(DISTINCT p.farmer_uuid)::int AS farmers,
              COALESCE(SUM(p.acres), 0)::float AS acres
       FROM farmer_plantings AS p
       JOIN paddy_varieties AS pv ON pv.id = p.paddy_variety_id
       WHERE p.organizer_id = $1
       GROUP BY 1`,
      [organizerId],
    ),
    pool.query(
      `SELECT r.company_key, r.record_type,
              COUNT(*)::int AS entries,
              COALESCE(SUM(r.amount), 0)::float AS amount,
              COALESCE(SUM(r.quantity), 0)::float AS quantity
       FROM farmer_records AS r
       WHERE r.organizer_id = $1
         AND r.archived_at IS NULL
         AND r.company_key IS NOT NULL
         AND r.record_type = ANY($2::text[])
       GROUP BY r.company_key, r.record_type`,
      [organizerId, COMPANY_BOOK_TYPES],
    ),
    viewKeys
      ? Promise.resolve({ rows: [] })
      : pool.query(
          `SELECT record_type, COUNT(*)::int AS entries, COALESCE(SUM(amount), 0)::float AS amount
           FROM farmer_records
           WHERE organizer_id = $1 AND archived_at IS NULL AND record_type = ANY($2::text[])
           GROUP BY record_type`,
          [organizerId, MONEY_TYPES],
        ),
  ]);

  const plantingByKey = new Map(plantings.rows.map((row) => [row.company_key, row]));
  const booksByKey = new Map();
  for (const row of records.rows) {
    if (!booksByKey.has(row.company_key)) {
      booksByKey.set(row.company_key, {
        fertilizer: emptyBook(),
        labour: emptyBook(),
        harvesting: emptyBook(),
        yield: emptyBook(),
      });
    }
    booksByKey.get(row.company_key)[row.record_type] = {
      entries: row.entries,
      amount: num(row.amount),
      quantity: num(row.quantity),
    };
  }

  const rows = companies
    .filter((company) => visible(company.company_key))
    .map((company) => {
      const planting = plantingByKey.get(company.company_key) || { farmers: 0, acres: 0 };
      const books = booksByKey.get(company.company_key) || {
        fertilizer: emptyBook(),
        labour: emptyBook(),
        harvesting: emptyBook(),
        yield: emptyBook(),
      };
      const investments = num(books.fertilizer.amount + books.labour.amount + books.harvesting.amount);
      return {
        company_key: company.company_key,
        company_name: company.company_name,
        variety_count: company.variety_count,
        farmers: planting.farmers,
        acres: num(planting.acres),
        books,
        investments,
        yield_amount: num(books.yield.amount),
        net_after_investments: num(books.yield.amount - investments),
      };
    });

  const totals = rows.reduce(
    (sum, row) => ({
      farmers: sum.farmers + row.farmers,
      acres: num(sum.acres + row.acres),
      investments: num(sum.investments + row.investments),
      yield_amount: num(sum.yield_amount + row.yield_amount),
      net_after_investments: num(sum.net_after_investments + row.net_after_investments),
    }),
    { farmers: 0, acres: 0, investments: 0, yield_amount: 0, net_after_investments: 0 },
  );

  const moneyTotals = viewKeys
    ? null
    : Object.fromEntries(
        MONEY_TYPES.map((type) => {
          const row = money.rows.find((item) => item.record_type === type);
          return [type, { entries: row?.entries || 0, amount: num(row?.amount) }];
        }),
      );

  return { companies: rows, totals, money: moneyTotals };
}

async function getCompanyBook(organizerId, companyKey) {
  const [farmers, records] = await Promise.all([
    pool.query(
      `SELECT f.id, f.farmer_id, f.farmer_name, f.village,
              COALESCE(SUM(p.acres), 0)::float AS acres,
              ARRAY_AGG(DISTINCT TRIM(pv.variety) ORDER BY TRIM(pv.variety)) AS varieties
       FROM farmer_plantings AS p
       JOIN paddy_varieties AS pv ON pv.id = p.paddy_variety_id
       JOIN farmers AS f ON f.id = p.farmer_uuid
       WHERE p.organizer_id = $1 AND LOWER(TRIM(pv.company_name)) = $2
       GROUP BY f.id
       ORDER BY LOWER(f.farmer_name)`,
      [organizerId, companyKey],
    ),
    pool.query(
      `SELECT r.id, r.farmer_uuid, r.record_type, r.amount, r.quantity, r.rate_per_unit,
              r.recorded_on, r.details, r.worker_name, r.bag_weight_kg, r.hours, r.variety_name, r.created_at,
              fz.fertilizer_name, fz.package_size,
              f.farmer_name, f.farmer_id AS farmer_code, f.village
       FROM farmer_records AS r
       JOIN farmers AS f ON f.id = r.farmer_uuid
       LEFT JOIN fertilizers AS fz ON fz.id = r.fertilizer_id
       WHERE r.organizer_id = $1
         AND r.company_key = $2
         AND r.archived_at IS NULL
         AND r.record_type = ANY($3::text[])
       ORDER BY r.recorded_on DESC, r.created_at DESC`,
      [organizerId, companyKey, COMPANY_BOOK_TYPES],
    ),
  ]);

  const byFarmer = new Map();
  for (const row of records.rows) {
    if (!byFarmer.has(row.farmer_uuid)) {
      byFarmer.set(row.farmer_uuid, { fertilizer: 0, labour: 0, harvesting: 0, yield: 0 });
    }
    byFarmer.get(row.farmer_uuid)[row.record_type] += Number(row.amount || 0);
  }

  return {
    farmers: farmers.rows.map((farmer) => {
      const totals = byFarmer.get(farmer.id) || { fertilizer: 0, labour: 0, harvesting: 0, yield: 0 };
      return {
        ...farmer,
        acres: num(farmer.acres),
        fertilizer_total: num(totals.fertilizer),
        labour_total: num(totals.labour),
        harvesting_total: num(totals.harvesting),
        yield_total: num(totals.yield),
      };
    }),
    records: records.rows,
  };
}

async function getSectionLog(organizerId, recordType, viewKeys = null) {
  const result = await pool.query(
    `SELECT r.id, r.record_type, r.company_key, r.amount, r.quantity, r.rate_per_unit, r.hours, r.bag_weight_kg,
            r.recorded_on::TEXT AS recorded_on, r.created_at, r.details, r.worker_name, r.variety_name,
            fz.fertilizer_name, fz.package_size,
            r.farmer_uuid, f.farmer_id, f.farmer_name, f.village
     FROM farmer_records AS r
     JOIN farmers AS f ON f.id = r.farmer_uuid
     LEFT JOIN fertilizers AS fz ON fz.id = r.fertilizer_id
     WHERE r.organizer_id = $1
       AND r.record_type = $2
       AND r.archived_at IS NULL
       AND r.company_key IS NOT NULL
       AND ($3::text[] IS NULL OR r.company_key = ANY($3::text[]))
     ORDER BY r.recorded_on DESC, r.created_at DESC`,
    [organizerId, recordType, viewKeys],
  );
  return result.rows.map((row) => ({
    ...row,
    amount: num(row.amount),
    quantity: num(row.quantity),
    rate_per_unit: num(row.rate_per_unit),
    hours: row.hours === null ? null : Number(row.hours),
    bag_weight_kg: row.bag_weight_kg === null ? null : Number(row.bag_weight_kg),
  }));
}

module.exports = { getCompanyAnalysis, getCompanyBook, getSectionLog, COMPANY_BOOK_TYPES, MONEY_TYPES };
