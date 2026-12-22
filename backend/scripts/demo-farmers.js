// Demo farmers for trying out the screens. Every one has a farmer ID starting "DEMO-".
//   node scripts/demo-farmers.js add <organizer username> [count]
//   node scripts/demo-farmers.js remove
const path = require("path");
const { randomUUID } = require("crypto");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const pool = require("../config/db");

const FIRST = ["RAMESH", "SURESH", "NARESH", "MAHESH", "RAJU", "SRINIVAS", "VENKATESH", "KUMAR", "RAVI", "KRISHNA", "SAMMAIAH", "MALLAIAH", "KOMURAIAH", "RAJAIAH", "SATHAIAH", "ANJAIAH", "LAXMI", "SAROJANA", "PADMA", "KAVITHA", "SWAPNA", "SRIKANTH", "PRAVEEN", "MOHAN", "GOPAL", "NARSIMHA", "BHASKAR", "SHANKAR", "TIRUPATHI", "YADAGIRI"];
const SURNAMES = ["A.", "B.", "CH.", "D.", "E.", "G.", "K.", "M.", "N.", "P.", "S.", "T.", "V."];
const VILLAGES = ["KALESHWARAM", "RUDRARAM", "MAHADEVPUR", "ANNARAM", "SURARAM", "BOMMAPUR", "AMBATPALLY", "KUDURPALLY", "EDLAPALLY", "PEDDAMPET", "BEGLUR", "SARVAIPET"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function add(username, count) {
  const organizer = await pool.query("SELECT org_id FROM organizers WHERE LOWER(username) = LOWER($1)", [username]);
  if (!organizer.rows.length) throw new Error(`No organizer named "${username}".`);
  const organizerId = organizer.rows[0].org_id;
  const existing = await pool.query("SELECT 1 FROM farmers WHERE farmer_id LIKE 'DEMO-%' LIMIT 1");
  if (existing.rows.length) throw new Error("Demo farmers already exist. Run the remove command first.");
  const employees = await pool.query("SELECT emp_id FROM employees WHERE organizer_id = $1 AND is_active", [organizerId]);
  const empIds = [null, ...employees.rows.map((row) => row.emp_id)];

  const columns = [[], [], [], [], [], [], [], []];
  for (let i = 1; i <= count; i += 1) {
    const serial = String(i).padStart(5, "0");
    const surname = pick(SURNAMES);
    [
      randomUUID(),
      `DEMO-${serial}`,
      pick(empIds),
      `${surname}${pick(FIRST)}`,
      `${surname}${pick(FIRST)}`,
      pick(VILLAGES),
      `00000${serial}`, // not a dialable number
      `0000000${serial}`, // real Aadhaar numbers never start with 0
    ].forEach((value, column) => columns[column].push(value));
  }

  const result = await pool.query(
    `INSERT INTO farmers (id, farmer_id, emp_id, farmer_name, father_name, village, phone_number, aadhar_number, organizer_id)
     SELECT *, $9 FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[])`,
    [...columns, organizerId],
  );
  console.log(`Added ${result.rowCount} demo farmers to ${username}.`);
}

async function remove() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const records = await client.query(
      "DELETE FROM farmer_records WHERE farmer_uuid IN (SELECT id FROM farmers WHERE farmer_id LIKE 'DEMO-%')",
    );
    await client.query(
      "DELETE FROM fertilizer_issues WHERE farmer_id IN (SELECT id FROM farmers WHERE farmer_id LIKE 'DEMO-%')",
    );
    const farmers = await client.query("DELETE FROM farmers WHERE farmer_id LIKE 'DEMO-%'");
    await client.query("COMMIT");
    console.log(`Removed ${farmers.rowCount} demo farmers and ${records.rowCount} records entered for them.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

(async () => {
  const [command, username, count = "1000"] = process.argv.slice(2);
  if (command === "add" && username) await add(username, Number(count));
  else if (command === "remove") await remove();
  else console.log("Usage: node scripts/demo-farmers.js add <organizer username> [count] | remove");
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
