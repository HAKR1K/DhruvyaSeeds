const { getDashboardSummary, getEmployeeDashboardSummary } = require("../models/dashboardModel");
const { scopeForRequest } = require("../models/accessModel");

async function getSummary(req, res, next) {
  try {
    const scope = await scopeForRequest(req.auth);
    const summary = scope
      ? await getEmployeeDashboardSummary(req.auth.organizerId, scope)
      : await getDashboardSummary(req.auth.organizerId);
    return res.json({ summary });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getSummary };
