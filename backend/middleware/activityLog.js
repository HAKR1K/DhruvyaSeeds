const { recordActivity } = require("../models/activityLogModel");

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SECRET_KEY = /password|passcode|aadhar|token|secret|\bpin\b/i;
const MAX_DETAIL_CHARS = 2000;

const RECORD_TYPE_LABELS = {
  loan: "Loan",
  repayment: "Repayment",
  misc: "Other money",
  fertilizer: "Fertilizer",
  labour: "Labour",
  harvesting: "Harvesting",
  yield: "Yield",
};

const RULES = [
  { method: "POST", pattern: /^\/api\/farmers$/, area: "Farmers", action: "create", summary: () => "Farmer added" },
  { method: "POST", pattern: /^\/api\/farmers\/commits$/, area: "Farmers", action: "create", summary: () => "Farmer details submitted for approval" },
  { method: "POST", pattern: /^\/api\/farmers\/commits\/[^/]+\/approve$/, area: "Farmers", action: "approve", summary: () => "Farmer submission approved" },
  { method: "POST", pattern: /^\/api\/farmers\/commits\/[^/]+\/reject$/, area: "Farmers", action: "reject", summary: () => "Farmer submission rejected" },
  { method: "POST", pattern: /^\/api\/paddy-varieties$/, area: "Paddy varieties", action: "create", summary: () => "Paddy variety added" },
  { method: "POST", pattern: /^\/api\/fertilizers$/, area: "Fertilizer warehouse", action: "create", summary: () => "Fertilizer stock added" },
  { method: "PATCH", pattern: /^\/api\/fertilizers\/[^/]+$/, area: "Fertilizer warehouse", action: "update", summary: () => "Fertilizer stock edited" },
  { method: "DELETE", pattern: /^\/api\/fertilizers\/[^/]+$/, area: "Fertilizer warehouse", action: "delete", summary: () => "Fertilizer stock deletion requested" },
  { method: "POST", pattern: /^\/api\/fertilizers\/[^/]+\/reject-delete$/, area: "Fertilizer warehouse", action: "reject", summary: () => "Fertilizer stock deletion rejected" },
  { method: "POST", pattern: /^\/api\/records\/[^/]+\/transactions$/, area: "Records", action: "create", summary: (body) => `${RECORD_TYPE_LABELS[body.recordType || body.record_type] || "Record"} entry added` },
  { method: "PATCH", pattern: /^\/api\/records\/[^/]+\/transactions\/[^/]+$/, area: "Records", action: "update", summary: () => "Record entry edited" },
  { method: "DELETE", pattern: /^\/api\/records\/[^/]+\/transactions\/[^/]+$/, area: "Records", action: "delete", summary: () => "Record entry deleted" },
  { method: "POST", pattern: /^\/api\/records\/[^/]+\/transactions\/[^/]+\/restore$/, area: "Records", action: "restore", summary: () => "Record entry restored" },
  { method: "PUT", pattern: /^\/api\/books\/companies\/[^/]+\/employee$/, area: "Companies", action: "update", summary: () => "Company employee assignment changed" },
  { method: "PUT", pattern: /^\/api\/access\/employees\/[^/]+$/, area: "Employees", action: "update", summary: () => "Employee company access changed" },
  { method: "POST", pattern: /^\/api\/auth\/employees$/, area: "Employees", action: "create", summary: () => "Employee added" },
  { method: "PATCH", pattern: /^\/api\/auth\/employees\/[^/]+$/, area: "Employees", action: "update", summary: () => "Employee details edited" },
  { method: "DELETE", pattern: /^\/api\/auth\/employees\/[^/]+$/, area: "Employees", action: "delete", summary: () => "Employee deleted" },
  { method: "PATCH", pattern: /^\/api\/auth\/employees\/[^/]+\/[^/]+$/, area: "Employees", action: "update", summary: () => "Employee archive status changed" },
];

const ACTIONS_BY_METHOD = { POST: "create", PUT: "update", PATCH: "update", DELETE: "delete" };

function describe(method, path, body) {
  const rule = RULES.find((item) => item.method === method && item.pattern.test(path));
  if (rule) return { area: rule.area, action: rule.action, summary: rule.summary(body) };
  return {
    area: "Other",
    action: ACTIONS_BY_METHOD[method] || "change",
    summary: `${method} ${path}`,
  };
}

function safeDetails(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const kept = {};
  for (const [key, value] of Object.entries(body)) {
    if (SECRET_KEY.test(key)) continue;
    kept[key] = value;
  }
  if (!Object.keys(kept).length) return null;
  const text = JSON.stringify(kept);
  if (text.length <= MAX_DETAIL_CHARS) return kept;
  return { truncated: text.slice(0, MAX_DETAIL_CHARS) };
}

function activityLog(req, res, next) {
  if (!MUTATING.has(req.method)) return next();
  res.on("finish", () => {
    if (res.statusCode >= 400 || !req.auth?.organizerId) return;
    // req.path is relative to the router that handled the request, so match on the full URL.
    const fullPath = (req.originalUrl || "").split("?")[0].replace(/\/+$/, "") || "/api";
    const { area, action, summary } = describe(req.method, fullPath, req.body);
    recordActivity({
      organizerId: req.auth.organizerId,
      actorId: req.auth.sub,
      actorRole: req.auth.role,
      action,
      area,
      summary,
      method: req.method,
      path: fullPath,
      status: res.statusCode,
      details: safeDetails(req.body),
    });
  });
  return next();
}

module.exports = activityLog;
