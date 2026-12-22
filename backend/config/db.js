const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const connectionString =
  process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("SUPABASE_DB_URL or DATABASE_URL must be configured.");
}

const databaseHost = new URL(connectionString).hostname;
const isSupabaseHost =
  databaseHost.endsWith(".supabase.co") ||
  databaseHost.endsWith(".pooler.supabase.com");
const caPath = process.env.DATABASE_SSL_CA;
const sslEnabled =
  process.env.DATABASE_SSL === "true" || isSupabaseHost || Boolean(caPath);

let ssl;
if (caPath) {
  const resolvedCaPath = path.isAbsolute(caPath)
    ? caPath
    : path.resolve(__dirname, "..", caPath);
  ssl = {
    ca: fs.readFileSync(resolvedCaPath),
    rejectUnauthorized: true,
  };
} else if (sslEnabled) {
  ssl = { rejectUnauthorized: true };
}

const pool = new Pool({
  connectionString,
  ssl,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  // Keep connections warm: reopening one to Supabase costs a full round trip.
  idleTimeoutMillis: 300000,
  connectionTimeoutMillis: 10000,
  // A slow query is stopped by the database instead of holding a connection indefinitely.
  statement_timeout: 15000,
  idle_in_transaction_session_timeout: 15000,
  max: 10,
  application_name: "dhruvya-seeds-api",
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

module.exports = pool;
