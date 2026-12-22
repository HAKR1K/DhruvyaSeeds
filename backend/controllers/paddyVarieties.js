const {
  createPaddyVariety,
  listPaddyVarietiesByOrganizer,
} = require("../models/paddyVarietyModel");
const { scopeForRequest } = require("../models/accessModel");

async function listVarieties(req, res, next) {
  try {
    const scope = await scopeForRequest(req.auth);
    const varieties = await listPaddyVarietiesByOrganizer(
      req.auth.organizerId,
      scope ? scope.view : null,
    );
    return res.json({ varieties });
  } catch (error) {
    return next(error);
  }
}

async function createVariety(req, res, next) {
  try {
    const companyName =
      typeof req.body?.companyName === "string"
        ? req.body.companyName.trim()
        : "";
    const variety =
      typeof req.body?.variety === "string" ? req.body.variety.trim() : "";

    if (!companyName || companyName.length > 100) {
      return res
        .status(400)
        .json({ error: "Company name is required and must be 100 characters or fewer." });
    }
    if (!variety || variety.length > 100) {
      return res
        .status(400)
        .json({ error: "Variety is required and must be 100 characters or fewer." });
    }

    const paddyVariety = await createPaddyVariety({
      organizerId: req.auth.organizerId,
      companyName,
      variety,
    });

    return res.status(201).json({
      message: "Paddy variety added successfully.",
      variety: paddyVariety,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { createVariety, listVarieties };
