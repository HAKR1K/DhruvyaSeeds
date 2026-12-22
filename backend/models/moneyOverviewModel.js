const pool = require("../config/db");
const { addMonths, buildSummary } = require("./farmerRecordModel");

const MONEY_TYPES = ["loan", "repayment", "misc"];

// The organizer's money book across all farmers: principal, interest to today and to next month,
// and a log of every loan with the date it was given and the time it was entered.
async function getMoneyOverview(organizerId) {
  const result = await pool.query(
    `SELECT r.id, r.farmer_uuid, f.farmer_id, f.farmer_name, f.village, r.record_type, r.amount,
            r.recorded_on::TEXT AS recorded_on, r.created_at, r.interest_rate,
            r.interest_until::TEXT AS interest_until, r.details,
            (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE::TEXT AS today
     FROM farmer_records AS r
     JOIN farmers AS f ON f.id = r.farmer_uuid
     WHERE r.organizer_id = $1 AND r.archived_at IS NULL AND r.record_type = ANY($2::text[])
     ORDER BY r.recorded_on, r.created_at`,
    [organizerId, MONEY_TYPES],
  );
  const today = result.rows[0]?.today || new Date().toISOString().slice(0, 10);
  const nextMonth = addMonths(today, 1);

  // Group each farmer's money records; buildSummary changes the records it is given, so it gets copies.
  const byFarmer = new Map();
  for (const row of result.rows) {
    if (!byFarmer.has(row.farmer_uuid)) byFarmer.set(row.farmer_uuid, []);
    byFarmer.get(row.farmer_uuid).push(row);
  }

  const totals = { principal_given: 0, repaid: 0, principal_outstanding: 0, interest_to_today: 0, interest_next_month: 0 };
  const loans = [];
  const farmers = [];
  for (const records of byFarmer.values()) {
    const copyFor = () => records.map((record) => ({ ...record }));
    const todayCopy = copyFor();
    const todaySummary = buildSummary(todayCopy, today);
    const nextCopy = copyFor();
    const nextSummary = buildSummary(nextCopy, nextMonth);

    totals.principal_given += todaySummary.loan_principal;
    totals.repaid += todaySummary.repayments;
    totals.principal_outstanding += Math.max(0, todaySummary.loan_principal - todaySummary.repayments);
    totals.interest_to_today += todaySummary.interest;
    totals.interest_next_month += nextSummary.interest;

    const owner = records[0];
    if (todaySummary.loan_principal > 0) {
      // Amount owed today: principal + interest to today − repayments.
      farmers.push({
        farmer_uuid: owner.farmer_uuid,
        farmer_id: owner.farmer_id,
        farmer_name: owner.farmer_name,
        village: owner.village,
        principal: Number(todaySummary.loan_principal.toFixed(2)),
        interest: Number(todaySummary.interest.toFixed(2)),
        repaid: Number(todaySummary.repayments.toFixed(2)),
        total: Number((todaySummary.loan_principal + todaySummary.interest - todaySummary.repayments).toFixed(2)),
      });
    }
    todayCopy.forEach((record, index) => {
      if (record.record_type !== "loan") return;
      loans.push({
        id: record.id,
        farmer_uuid: owner.farmer_uuid,
        farmer_id: owner.farmer_id,
        farmer_name: owner.farmer_name,
        village: owner.village,
        loan_given_on: record.recorded_on,
        entered_at: record.created_at,
        amount: Number(record.amount),
        interest_rate: Number(record.interest_rate),
        interest_until: record.interest_until,
        details: record.details,
        interest_to_today: Number(record.interest_amount || 0),
        interest_next_month: Number(nextCopy[index].interest_amount || 0),
      });
    });
  }

  for (const key of Object.keys(totals)) totals[key] = Number(totals[key].toFixed(2));
  loans.sort((first, second) =>
    second.loan_given_on.localeCompare(first.loan_given_on) ||
    String(second.entered_at).localeCompare(String(first.entered_at)),
  );
  farmers.sort((first, second) => first.farmer_name.localeCompare(second.farmer_name));
  return { today, next_month: nextMonth, totals, loans, farmers };
}

module.exports = { getMoneyOverview };
