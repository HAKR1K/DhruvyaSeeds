const {
  approveFarmerCommit,
  createFarmerCommit,
  createFarmerDirect,
  listFarmerCommits,
  listFarmersByOrganizer,
  listFarmersPage,
  rejectFarmerCommit,
} = require("../models/farmerModel");
const {
  findFarmerWithPlantingsByAadhar,
  listPlantingsByOrganizer,
} = require("../models/plantingModel");
const { findPublicUserById } = require("../models/userModel");
const { scopeForRequest } = require("../models/accessModel");
const pool = require("../config/db");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Optional list of { varietyId, acres }: one entry per variety the farmer will plant.
function parsePlantings(raw) {
  if (raw === undefined || raw === null) return { plantings: [] };
  if (!Array.isArray(raw)) return { error: "Seeds planted must be a list." };
  if (raw.length > 30) return { error: "A farmer can have at most 30 seed entries." };
  const seen = new Set();
  const plantings = [];
  for (const item of raw) {
    const varietyId = typeof item?.varietyId === "string" ? item.varietyId : "";
    const acres = Number(item?.acres);
    if (!uuidPattern.test(varietyId)) {
      return { error: "Choose a company and variety for every seed entry." };
    }
    if (!Number.isFinite(acres) || acres <= 0 || acres > 100000) {
      return { error: "Acres must be greater than zero." };
    }
    if (seen.has(varietyId)) {
      return { error: "The same variety is listed twice for this farmer." };
    }
    seen.add(varietyId);
    plantings.push({ varietyId, acres: Math.round(acres * 100) / 100 });
  }
  return { plantings };
}

function parseFarmerInput(body = {}) {
  const farmerName =
    typeof body.farmerName === "string" ? body.farmerName.trim() : "";
  const fatherNameRaw =
    typeof body.fatherName === "string" ? body.fatherName.trim() : "";
  const village = typeof body.village === "string" ? body.village.trim() : "";
  const phoneNumber =
    typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : "";
  const aadharRaw =
    typeof body.aadharNumber === "string"
      ? body.aadharNumber.replace(/[\s-]+/g, "")
      : "";

  if (!farmerName || farmerName.length < 2 || farmerName.length > 80) {
    return { error: "Farmer name must be between 2 and 80 characters." };
  }
  if (fatherNameRaw.length > 80) {
    return { error: "Father name must be 80 characters or fewer." };
  }
  if (!village || village.length < 2 || village.length > 80) {
    return { error: "Village must be between 2 and 80 characters." };
  }
  if (!phoneNumber || phoneNumber.length < 5 || phoneNumber.length > 30) {
    return { error: "Phone number must be between 5 and 30 characters." };
  }
  if (!/^\d{12}$/.test(aadharRaw)) {
    return { error: "Aadhar number must be a valid 12-digit number." };
  }

  const planting = parsePlantings(body.plantings);
  if (planting.error) {
    return { error: planting.error };
  }

  return {
    farmerName: farmerName.toUpperCase(),
    fatherName: fatherNameRaw.toUpperCase() || null,
    village: village.toUpperCase(),
    phoneNumber,
    aadharNumber: aadharRaw,
    plantings: planting.plantings,
  };
}

const PAGE_SIZE = 50;

async function listFarmers(req, res, next) {
  try {
    // Without ?page the full list is returned, as before; with it, one page of PAGE_SIZE.
    // Employees only see farmers they added or farmers planting a company they can view.
    const scope = await scopeForRequest(req.auth);
    if (req.query.page === undefined) {
      const farmers = await listFarmersByOrganizer(req.auth.organizerId, scope);
      return res.json({ farmers });
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const result = await listFarmersPage({
      organizerId: req.auth.organizerId,
      page,
      limit: PAGE_SIZE,
      search: String(req.query.q || "").slice(0, 100),
      village: String(req.query.village || "all").slice(0, 100),
      scope,
    });
    return res.json({
      ...result,
      page,
      pageSize: PAGE_SIZE,
      pageCount: Math.max(1, Math.ceil(result.total / PAGE_SIZE)),
    });
  } catch (error) {
    return next(error);
  }
}

async function createFarmer(req, res, next) {
  try {
    const parsed = parseFarmerInput(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const { farmer, linked } = await createFarmerDirect({
      organizerId: req.auth.organizerId,
      verifiedBy: req.auth.sub,
      ...parsed,
    });

    return res.status(201).json({
      message: linked
        ? `${farmer.farmer_name} is already registered as ${farmer.farmer_id}. Seeds were linked to this farmer.`
        : `Farmer ${farmer.farmer_name} added as ${farmer.farmer_id}.`,
      farmer,
      linked,
    });
  } catch (error) {
    return next(error);
  }
}

// Plantings across the organizer's farmers: company, variety and acres per farmer.
async function listPlantings(req, res, next) {
  try {
    const scope = await scopeForRequest(req.auth);
    const plantings = await listPlantingsByOrganizer(req.auth.organizerId, scope ? scope.view : null);
    return res.json({ plantings });
  } catch (error) {
    return next(error);
  }
}

// Find a farmer by Aadhar so the form can show what is already planted.
async function lookupFarmer(req, res, next) {
  try {
    const aadhar = String(req.query.aadhar || "").replace(/[\s-]+/g, "");
    if (!/^\d{12}$/.test(aadhar)) {
      return res.status(400).json({ error: "Enter a valid 12-digit Aadhar number." });
    }
    const scope = await scopeForRequest(req.auth);
    const result = await findFarmerWithPlantingsByAadhar(
      req.auth.organizerId,
      aadhar,
      scope ? scope.view : null,
    );
    // An employee who sees none of the farmer's companies must not learn who the farmer is.
    if (result && scope && result.plantings.length === 0) {
      return res.json({ match: { hidden: true, farmer: null, plantings: [] } });
    }
    return res.json({ match: result });
  } catch (error) {
    return next(error);
  }
}

async function listCommits(req, res, next) {
  try {
    const actor = await findPublicUserById(req.auth.sub);
    if (!actor) {
      return res.status(401).json({ error: "Account not found." });
    }

    const commits = await listFarmerCommits({
      organizerId: req.auth.organizerId,
      empId: actor.emp_id,
      role: actor.role,
    });
    return res.json({ commits });
  } catch (error) {
    return next(error);
  }
}

async function submitCommit(req, res, next) {
  try {
    if (req.auth.role !== "employee") {
      return res
        .status(403)
        .json({ error: "Only employees can submit farmer commits." });
    }

    const actor = await findPublicUserById(req.auth.sub);
    if (!actor || !actor.emp_id) {
      return res.status(401).json({ error: "Employee account not found." });
    }

    const parsed = parseFarmerInput(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    // Seeds can only be entered for companies the employee has edit access to.
    const scope = await scopeForRequest(req.auth);
    if (scope && parsed.plantings.length) {
      const ids = parsed.plantings.map((planting) => planting.varietyId);
      const rows = await pool.query(
        "SELECT id, LOWER(TRIM(company_name)) AS company_key FROM paddy_varieties WHERE organizer_id = $1 AND id = ANY($2::uuid[])",
        [req.auth.organizerId, ids],
      );
      const allowed = new Map(rows.rows.map((row) => [row.id, row.company_key]));
      const denied = ids.some((id) => !allowed.has(id) || !scope.edit.includes(allowed.get(id)));
      if (denied) {
        return res.status(403).json({
          error: "You can only add seeds for companies you have edit access to.",
        });
      }
    }

    const commit = await createFarmerCommit({
      organizerId: req.auth.organizerId,
      empId: actor.emp_id,
      ...parsed,
    });

    return res.status(201).json({
      message: "Farmer details submitted for Admin verification.",
      commit,
    });
  } catch (error) {
    return next(error);
  }
}

async function approveCommit(req, res, next) {
  try {
    const result = await approveFarmerCommit({
      commitId: req.params.commitId,
      organizerId: req.auth.organizerId,
      reviewerId: req.auth.sub,
    });
    return res.json({
      message: `Farmer verified and added as ${result.farmer.farmer_id}.`,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

async function rejectCommit(req, res, next) {
  try {
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 200) : "";
    const commit = await rejectFarmerCommit({
      commitId: req.params.commitId,
      organizerId: req.auth.organizerId,
      reason,
    });
    return res.json({
      message: "Farmer commit rejected.",
      commit,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listPlantings,
  lookupFarmer,
  approveCommit,
  createFarmer,
  listCommits,
  listFarmers,
  rejectCommit,
  submitCommit,
};

