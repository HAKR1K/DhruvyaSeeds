require("dotenv").config();

const express = require("express");
const compression = require("compression");
const authRoutes = require("./routes/authRoutes");
const farmerRoutes = require("./routes/farmerRoutes");
const paddyVarietyRoutes = require("./routes/paddyVarietyRoutes");
const fertilizerRoutes = require("./routes/fertilizerRoutes");
const farmerRecordRoutes = require("./routes/farmerRecordRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const accessRoutes = require("./routes/accessRoutes");
const bookRoutes = require("./routes/bookRoutes");
const activityRoutes = require("./routes/activityRoutes");
const activityLog = require("./middleware/activityLog");
const pool = require("./config/db");
const { initializeSchema, ensureIndexes } = require("./models/userModel");
const { ensureAccessSchema } = require("./models/accessModel");
const { ensureActivitySchema } = require("./models/activityLogModel");
const {
  apiLimiter,
  authLimiter,
  requestTimeout,
  apiCacheHeaders,
  securityHeaders,
} = require("./middleware/security");

if (!process.env.SUPABASE_DB_URL && !process.env.DATABASE_URL) {
  throw new Error("SUPABASE_DB_URL or DATABASE_URL must be configured.");
}
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

const app = express();

app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));

app.use(securityHeaders);
app.use(compression());
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.use("/api", requestTimeout(20000));
app.use("/api", apiLimiter);
app.use("/api", apiCacheHeaders);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use(express.json({ limit: "10kb", strict: true }));
app.use(activityLog);
app.use("/api/auth", authRoutes);
app.use("/api/farmers", farmerRoutes);
app.use("/api/paddy-varieties", paddyVarietyRoutes);
app.use("/api/fertilizers", fertilizerRoutes);
app.use("/api/records", farmerRecordRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/access", accessRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/activity", activityRoutes);
app.use((_req, res) => {
  res.status(404).json({ error: "Not found." });
});

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request body is not valid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "The request is too large." });
  }
  const status = Number(error.status) || 500;
  if (status < 500 && error.message) {
    return res.status(status).json({ error: error.message });
  }
  console.error(error);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

const port = Number(process.env.PORT) || 3006;

async function start() {
  await pool.query("SELECT 1");
  await initializeSchema();
  await ensureIndexes();
  await ensureAccessSchema();
  await ensureActivitySchema();
  const server = app.listen(port, () => {
    console.log(`Backend API URL: http://localhost:${port}`);
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

start().catch(async (error) => {
  console.error("Failed to start the server:", error);
  await pool.end();
  process.exitCode = 1;
});
