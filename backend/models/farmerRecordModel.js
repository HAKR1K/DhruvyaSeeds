const { randomUUID } = require("crypto");
const { employeeFarmerCondition } = require("./farmerModel");

// Entries priced as quantity × rate: yield, labour (people × wage) and harvesting (hours × wage).
const RATE_TYPES = new Set(["yield", "labour", "harvesting"]);

// Yield is bags × bag weight (kg) ÷ 100 = quintals, then × price per quintal.
function rateAmount(recordType, quantity, ratePerUnit, bagWeightKg, hours = null) {
  if (recordType === "yield") return (quantity * bagWeightKg / 100) * ratePerUnit;
  // Labour: people × hours × rate per hour. Older labour entries have no hours and stay people × rate.
  if (recordType === "labour" && hours) return quantity * hours * ratePerUnit;
  return quantity * ratePerUnit;
}
const pool = require("../config/db");
const { listPlantingsForFarmer } = require("./plantingModel");

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Dates are handled as "YYYY-MM-DD" text throughout.
function parseDate(date) {
  return Date.parse(`${date}T00:00:00Z`);
}

function addMonths(date, months) {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

// Whole calendar months, plus any leftover days counted as 1/30 of a month.
function monthsBetween(start, end) {
  if (end <= start) return 0;
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  let months = (endYear - startYear) * 12 + endMonth - startMonth;
  if (addMonths(start, months) > end) months -= 1;
  const leftoverDays = (parseDate(end) - parseDate(addMonths(start, months))) / 86400000;
  return months + leftoverDays / 30;
}

// Simple interest at a monthly rate on each loan's outstanding principal.
// Also notes each loan's months and interest on its record.
function buildSummary(records, today) {
  const summary = {
    loan_principal: 0,
    repayments: 0,
    interest: 0,
    fertilizer_cost: 0,
    labour_cost: 0,
    harvesting_cost: 0,
    yield_credit: 0,
    misc_cost: 0,
    remaining_due: 0,
  };
  const loans = [];

  function accrueInterest(untilDate) {
    for (const loan of loans) {
      const endDate = loan.interest_until && loan.interest_until < untilDate
        ? loan.interest_until
        : untilDate;
      if (loan.principal <= 0 || endDate <= loan.accruedTo) continue;
      const months =
        monthsBetween(loan.start, endDate) - monthsBetween(loan.start, loan.accruedTo);
      const interest = loan.principal * (loan.interest_rate / 100) * months;
      loan.record.interest_months = Number((loan.record.interest_months + months).toFixed(2));
      loan.record.interest_amount += interest;
      summary.interest += interest;
      loan.accruedTo = endDate;
    }
  }

  for (const record of records) {
    accrueInterest(record.recorded_on);

    const amount = Number(record.amount);
    if (record.record_type === "loan") {
      summary.loan_principal += amount;
      record.interest_months = 0;
      record.interest_amount = 0;
      loans.push({
        record,
        start: record.recorded_on,
        accruedTo: record.recorded_on,
        principal: amount,
        interest_rate: Number(record.interest_rate),
        interest_until: record.interest_until,
      });
    } else if (record.record_type === "repayment") {
      summary.repayments += amount;
      let remainingPayment = amount;
      for (const loan of loans) {
        const principalPayment = Math.min(loan.principal, remainingPayment);
        loan.principal -= principalPayment;
        remainingPayment -= principalPayment;
        if (remainingPayment <= 0) break;
      }
    } else if (record.record_type === "fertilizer") {
      summary.fertilizer_cost += amount;
    } else if (record.record_type === "labour") {
      summary.labour_cost += amount;
    } else if (record.record_type === "harvesting") {
      summary.harvesting_cost += amount;
    } else if (record.record_type === "yield") {
      summary.yield_credit += amount;
    } else if (record.record_type === "misc") {
      summary.misc_cost += amount;
    }
  }

  accrueInterest(today);
  for (const loan of loans) {
    loan.record.interest_amount = Number(loan.record.interest_amount.toFixed(2));
  }
  for (const key of Object.keys(summary)) {
    summary[key] = Number(summary[key].toFixed(2));
  }
  summary.remaining_due = Number((
    summary.loan_principal +
    summary.interest +
    summary.fertilizer_cost +
    summary.labour_cost +
    summary.harvesting_cost +
    summary.misc_cost -
    summary.repayments -
    summary.yield_credit
  ).toFixed(2));
  return summary;
}

async function getFarmerRecords(organizerId, farmerUuid, scope = null) {
  // All reads run at once, so the page waits for one database round trip, not several.
  // Started with the other reads, so it adds no extra wait.
  const plantingsPromise = listPlantingsForFarmer(organizerId, farmerUuid);
  // An employee only opens farmers they can see; the organizer opens any farmer of theirs.
  const farmerParams = [farmerUuid, organizerId];
  const farmerScope = scope ? `AND ${employeeFarmerCondition(farmerParams, scope)}` : "";
  const [farmerResult, recordsResult, fertilizerResult, archivedResult] = await Promise.all([
    pool.query(
      `SELECT f.id, f.farmer_id, f.farmer_name, f.father_name, f.village, f.phone_number,
              (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE::TEXT AS today
       FROM farmers AS f
       WHERE f.id = $1 AND f.organizer_id = $2 ${farmerScope}`,
      farmerParams,
    ),
    pool.query(
      `SELECT r.id, r.company_key, r.record_type, r.amount, r.recorded_on::TEXT AS recorded_on, r.details,
              r.interest_rate, r.interest_until::TEXT AS interest_until, r.fertilizer_id, r.quantity,
              r.rate_per_unit, r.bag_weight_kg, r.worker_name, r.hours, r.variety_name, r.created_at,
              f.fertilizer_name, f.package_size, f.company_key AS stock_company_key,
              (SELECT pv.company_name FROM paddy_varieties AS pv WHERE pv.organizer_id = r.organizer_id AND LOWER(TRIM(pv.company_name)) = r.company_key LIMIT 1) AS company_name,
              COALESCE(e.username, o.username) AS added_by,
              CASE WHEN e.id IS NOT NULL THEN 'employee' WHEN o.id IS NOT NULL THEN 'admin' END AS added_by_role,
              e.emp_id AS added_by_emp_id
       FROM farmer_records AS r
       LEFT JOIN fertilizers AS f ON f.id = r.fertilizer_id
       LEFT JOIN employees AS e ON e.id = r.created_by
       LEFT JOIN organizers AS o ON o.id = r.created_by
       WHERE r.organizer_id = $1 AND r.farmer_uuid = $2 AND r.archived_at IS NULL
       ORDER BY r.recorded_on ASC, r.created_at ASC, r.id ASC`,
      [organizerId, farmerUuid],
    ),
    pool.query(
      `SELECT f.id, f.fertilizer_name, f.package_size, f.cost, f.sell_price, f.stock_available, f.company_key,
              (SELECT pv.company_name FROM paddy_varieties AS pv WHERE pv.organizer_id = f.organizer_id AND LOWER(TRIM(pv.company_name)) = f.company_key LIMIT 1) AS company_name
       FROM fertilizers AS f
       WHERE f.organizer_id = $1 AND f.stock_available > 0
       ORDER BY LOWER(fertilizer_name), LOWER(package_size), cost, sell_price`,
      [organizerId],
    ),
    pool.query(
      `SELECT r.id, r.company_key, r.record_type, r.amount, r.recorded_on::TEXT AS recorded_on, r.details,
              r.quantity, r.rate_per_unit, r.bag_weight_kg, r.worker_name, r.archived_at, f.fertilizer_name, f.package_size
       FROM farmer_records AS r
       LEFT JOIN fertilizers AS f ON f.id = r.fertilizer_id
       WHERE r.organizer_id = $1 AND r.farmer_uuid = $2 AND r.archived_at IS NOT NULL
       ORDER BY r.archived_at DESC`,
      [organizerId, farmerUuid],
    ),
  ]);
  const farmerRow = farmerResult.rows[0];
  if (!farmerRow) throw createHttpError(404, "Farmer not found.");
  const { today, ...farmer } = farmerRow;
  // Employees see ledger entries for their companies only. Entries with no company are organizer-only.
  const visible = (row) => !scope || (row.company_key && scope.view.includes(row.company_key));
  const transactions = recordsResult.rows.filter(visible);
  const allPlantings = await plantingsPromise;
  return {
    farmer,
    plantings: scope ? allPlantings.filter((row) => scope.view.includes(String(row.company_name).trim().toLowerCase())) : allPlantings,
    transactions: [...transactions].reverse(),
    archived: archivedResult.rows.filter(visible),
    fertilizers: fertilizerResult.rows,
    summary: buildSummary(transactions, today),
    today,
  };
}

async function createFarmerRecord({
  organizerId,
  farmerUuid,
  createdBy,
  recordType,
  amount,
  recordedOn,
  details,
  interestRate,
  interestUntil,
  fertilizerId,
  quantity,
  ratePerUnit,
  bagWeightKg = null,
  workerName = null,
  companyKey = null,
  scope = null,
  hours = null,
  varietyName = null,
}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const farmerParams = [farmerUuid, organizerId];
    const farmerScope = scope ? `AND ${employeeFarmerCondition(farmerParams, scope)}` : "";
    const farmerResult = await client.query(
      `SELECT f.id, (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE::TEXT AS today
       FROM farmers AS f
       WHERE f.id = $1 AND f.organizer_id = $2 ${farmerScope}
       FOR SHARE`,
      farmerParams,
    );
    const farmer = farmerResult.rows[0];
    if (!farmer) {
      throw createHttpError(404, "Farmer not found.");
    }
    if (recordedOn > farmer.today) {
      throw createHttpError(400, "Transaction date cannot be in the future.");
    }

    let calculatedAmount = amount;
    let storedFertilizerId = null;
    let storedQuantity = null;
    if (recordType === "fertilizer") {
      const stockResult = await client.query(
        `SELECT id, cost, sell_price, stock_available
         FROM fertilizers
         WHERE id = $1 AND organizer_id = $2
         FOR UPDATE`,
        [fertilizerId, organizerId],
      );
      const stock = stockResult.rows[0];
      if (!stock) throw createHttpError(404, "Fertilizer stock item not found.");
      if (Number(stock.stock_available) < quantity) {
        throw createHttpError(409, "Not enough fertilizer stock available.");
      }
      const updatedStock = await client.query(
        `UPDATE fertilizers
         SET stock_available = stock_available - $1, updated_at = NOW()
         WHERE id = $2 AND organizer_id = $3 AND stock_available >= $1
         RETURNING id`,
        [quantity, fertilizerId, organizerId],
      );
      if (!updatedStock.rowCount) {
        throw createHttpError(409, "Not enough fertilizer stock available.");
      }
      // Farmers are charged the selling price.
      calculatedAmount = Number((Number(stock.sell_price) * quantity).toFixed(2));
      storedFertilizerId = fertilizerId;
      storedQuantity = quantity;
    } else if (RATE_TYPES.has(recordType)) {
      calculatedAmount = Number(rateAmount(recordType, quantity, ratePerUnit, bagWeightKg, hours).toFixed(2));
      storedQuantity = quantity;
    }

    const result = await client.query(
      `INSERT INTO farmer_records (
         id, organizer_id, farmer_uuid, record_type, amount, recorded_on,
         details, interest_rate, interest_until, fertilizer_id, quantity,
         rate_per_unit, bag_weight_kg, created_by, worker_name, company_key, hours, variety_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING id, record_type, amount, recorded_on, details, interest_rate,
                 interest_until, fertilizer_id, quantity, rate_per_unit, bag_weight_kg, hours, variety_name, created_at`,
      [
        randomUUID(),
        organizerId,
        farmerUuid,
        recordType,
        calculatedAmount.toFixed(2),
        recordedOn,
        details,
        interestRate,
        interestUntil,
        storedFertilizerId,
        storedQuantity,
        RATE_TYPES.has(recordType) ? ratePerUnit : null,
        recordType === "yield" ? bagWeightKg : null,
        createdBy,
        workerName,
        companyKey,
        recordType === "labour" ? hours : null,
        RATE_TYPES.has(recordType) && recordType !== "yield" ? varietyName : null,
      ],
    );

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function lockRecord(client, { organizerId, farmerUuid, recordId }, archived) {
  const result = await client.query(
    `SELECT id, record_type, amount, quantity, fertilizer_id,
            (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE::TEXT AS today
     FROM farmer_records
     WHERE id = $1 AND farmer_uuid = $2 AND organizer_id = $3
       AND (archived_at IS NOT NULL) = $4
     FOR UPDATE`,
    [recordId, farmerUuid, organizerId, archived],
  );
  if (!result.rows[0]) throw createHttpError(404, "Entry not found.");
  return result.rows[0];
}

// Moves stock for a fertilizer entry: positive takes from the warehouse, negative returns.
async function moveStock(client, organizerId, fertilizerId, change) {
  if (!change) return;
  const result = await client.query(
    `UPDATE fertilizers
     SET stock_available = stock_available - $1, updated_at = NOW()
     WHERE id = $2 AND organizer_id = $3 AND stock_available >= $1
     RETURNING id`,
    [change, fertilizerId, organizerId],
  );
  if (!result.rowCount) throw createHttpError(409, "Not enough fertilizer stock available.");
}

async function updateFarmerRecord(fields) {
  const { organizerId, recordType, amount, recordedOn, details, interestRate,
    interestUntil, quantity, ratePerUnit, bagWeightKg = null, workerName = null,
    hours = null, varietyName = null } = fields;
  return inTransaction(async (client) => {
    const record = await lockRecord(client, fields, false);
    if (record.record_type !== recordType) {
      throw createHttpError(400, "An entry's type cannot be changed.");
    }
    if (recordedOn > record.today) {
      throw createHttpError(400, "Transaction date cannot be in the future.");
    }
    let newAmount = amount;
    let newQuantity = null;
    if (recordType === "fertilizer") {
      const oldQuantity = Number(record.quantity);
      await moveStock(client, organizerId, record.fertilizer_id, quantity - oldQuantity);
      // Keep the unit cost the entry was issued at.
      newAmount = (Number(record.amount) / oldQuantity) * quantity;
      newQuantity = quantity;
    } else if (RATE_TYPES.has(recordType)) {
      newAmount = rateAmount(recordType, quantity, ratePerUnit, bagWeightKg, hours);
      newQuantity = quantity;
    }
    await client.query(
      `UPDATE farmer_records
       SET amount = $1, recorded_on = $2, details = $3, interest_rate = $4,
           interest_until = $5, quantity = $6, rate_per_unit = $7,
           bag_weight_kg = $10, worker_name = $9, hours = $11, variety_name = $12
       WHERE id = $8`,
      [
        newAmount.toFixed(2),
        recordedOn,
        details,
        interestRate,
        interestUntil,
        newQuantity,
        RATE_TYPES.has(recordType) ? ratePerUnit : null,
        record.id,
        recordType === "harvesting" ? workerName : null,
        recordType === "yield" ? bagWeightKg : null,
        recordType === "labour" ? hours : null,
        RATE_TYPES.has(recordType) && recordType !== "yield" ? varietyName : null,
      ],
    );
  });
}

// Deleting moves an entry to the archive; fertilizer goes back into stock.
async function archiveFarmerRecord(fields) {
  return inTransaction(async (client) => {
    const record = await lockRecord(client, fields, false);
    if (record.record_type === "fertilizer") {
      await moveStock(client, fields.organizerId, record.fertilizer_id, -Number(record.quantity));
    }
    await client.query(
      "UPDATE farmer_records SET archived_at = NOW(), archived_by = $1 WHERE id = $2",
      [fields.archivedBy, record.id],
    );
  });
}

async function restoreFarmerRecord(fields) {
  return inTransaction(async (client) => {
    const record = await lockRecord(client, fields, true);
    if (record.record_type === "fertilizer") {
      await moveStock(client, fields.organizerId, record.fertilizer_id, Number(record.quantity));
    }
    await client.query(
      "UPDATE farmer_records SET archived_at = NULL, archived_by = NULL WHERE id = $1",
      [record.id],
    );
  });
}

module.exports = {
  addMonths,
  archiveFarmerRecord,
  buildSummary,
  createFarmerRecord,
  getFarmerRecords,
  restoreFarmerRecord,
  updateFarmerRecord,
};
