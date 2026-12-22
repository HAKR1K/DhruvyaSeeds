const { listActivity } = require("../models/activityLogModel");

const PAGE_SIZE = 50;

async function getActivity(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const { total, entries } = await listActivity(req.auth.organizerId, {
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    return res.json({ page, pageSize: PAGE_SIZE, total, entries });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getActivity };
