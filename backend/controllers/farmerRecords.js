const { listCompanies, scopeForRequest } = require("../models/accessModel");
const { findFertilizerCompany } = require("../models/fertilizerModel");
const { farmerGrowsCompany } = require("../models/plantingModel");
const {
  createFarmerRecord,
  archiveFarmerRecord,
  getFarmerRecords,
  restoreFarmerRecord,
  updateFarmerRecord,
} = require("../models/farmerRecordModel");

const recordTypes = new Set([
  "loan",
  "repayment",
  "fertilizer",
  "labour",
  "harvesting",
  "yield",
  "misc",
]);
const MONEY_TYPES = new Set(["loan", "repayment", "misc"]);
// Labour and harvesting can be entered without a company (they then stay out of company books).
const OPTIONAL_COMPANY_TYPES = new Set(["labour", "harvesting"]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}

async function getRecords(req, res, next) {
  try {
    if (!uuidPattern.test(req.params.farmerUuid)) {
      return res.status(400).json({ error: "A valid farmer ID is required." });
    }
    const scope = await scopeForRequest(req.auth);
    const records = await getFarmerRecords(
      req.auth.organizerId,
      req.params.farmerUuid,
      scope,
    );
    return res.json(records);
  } catch (error) {
    return next(error);
  }
}

function parseRecordInput(body = {}) {
  const recordType = body.recordType;
  const recordedOn = body.recordedOn;
  const details =
    typeof body.details === "string" ? body.details.trim() : "";
  if (!recordTypes.has(recordType)) {
    return { error: "Choose a valid transaction type." };
  }
  if (!isValidDate(recordedOn)) {
    return { error: "Enter a valid transaction date." };
  }
  if (details.length > 500) {
    return { error: "Details must be 500 characters or fewer." };
  }

  // Labour and harvesting amounts are worked out (count/time × rate), not typed.
  const hasMoneyAmount = !["fertilizer", "yield", "labour", "harvesting"].includes(recordType);
  const amount = hasMoneyAmount ? Number(body.amount) : 0;
  if (hasMoneyAmount && (!Number.isFinite(amount) || amount <= 0)) {
    return { error: "Amount must be greater than zero." };
  }

  const interestRate =
    recordType === "loan" ? Number(body.interestRate) : null;
  if (
    recordType === "loan" &&
    (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100)
  ) {
    return {
      error: "Monthly interest rate must be between 0 and 100 percent.",
    };
  }
  const interestUntil =
    recordType === "loan" && body.interestUntil
      ? body.interestUntil
      : null;
  if (
    interestUntil &&
    (!isValidDate(interestUntil) || interestUntil < recordedOn)
  ) {
    return {
      error: "Interest end date must be valid and on or after the loan date.",
    };
  }

  let fertilizerId = null;
  let quantity = null;
  let ratePerUnit = null;
  if (recordType === "fertilizer") {
    fertilizerId = body.fertilizerId;
    quantity = Number(body.quantity);
    if (typeof fertilizerId !== "string" || !uuidPattern.test(fertilizerId)) {
      return { error: "Choose a valid fertilizer item." };
    }
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      return {
        error: "Fertilizer quantity must be a whole number greater than zero.",
      };
    }
  }
  let workerName = null;
  let hours = null;
  // Labour and harvesting may name the variety they were done for; it is optional.
  const varietyRaw = typeof body.varietyName === "string" ? body.varietyName.trim() : "";
  if (varietyRaw.length > 100) {
    return { error: "Variety name must be 100 characters or fewer." };
  }
  const varietyName = varietyRaw || null;
  if (recordType === "harvesting") {
    const hours = Number(body.hours);
    const minutes = Number(body.minutes);
    ratePerUnit = Number(body.ratePerUnit);
    workerName = typeof body.workerName === "string" ? body.workerName.trim() : "";
    if (!Number.isSafeInteger(hours) || hours < 0 || !Number.isSafeInteger(minutes) || minutes < 0 || minutes > 59) {
      return { error: "Enter hours as a whole number and minutes from 0 to 59." };
    }
    if (hours + minutes === 0) {
      return { error: "Harvesting time must be more than zero." };
    }
    if (!Number.isFinite(ratePerUnit) || ratePerUnit <= 0) {
      return { error: "Wage per hour must be greater than zero." };
    }
    if (!workerName || workerName.length > 100) {
      return { error: "Enter the harvester's name (up to 100 characters)." };
    }
    quantity = Number((hours + minutes / 60).toFixed(3));
  }
  if (recordType === "labour") {
    quantity = Number(body.quantity);
    ratePerUnit = Number(body.ratePerUnit);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      return { error: "Number of labourers must be a whole number greater than zero." };
    }
    if (!Number.isFinite(ratePerUnit) || ratePerUnit <= 0) {
      return { error: "Wage per labourer must be greater than zero." };
    }
  }
  let bagWeightKg = null;
  if (recordType === "yield") {
    quantity = Number(body.quantity);
    ratePerUnit = Number(body.ratePerUnit);
    bagWeightKg = Number(body.bagWeightKg);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      return { error: "Number of bags must be a whole number greater than zero." };
    }
    if (!Number.isFinite(bagWeightKg) || bagWeightKg <= 0) {
      return { error: "Bag weight must be greater than zero." };
    }
    if (!Number.isFinite(ratePerUnit) || ratePerUnit <= 0) {
      return { error: "Price per quintal must be greater than zero." };
    }
  }

  return {
    fields: {
      recordType,
      amount,
      recordedOn,
      details,
      interestRate,
      interestUntil,
      fertilizerId,
      quantity,
      ratePerUnit,
      bagWeightKg,
      workerName,
      hours,
      varietyName,
    },
  };
}

async function addRecord(req, res, next) {
  try {
    if (!uuidPattern.test(req.params.farmerUuid)) {
      return res.status(400).json({ error: "A valid farmer ID is required." });
    }
    const { fields, error } = parseRecordInput(req.body);
    if (error) return res.status(400).json({ error });

    const scope = await scopeForRequest(req.auth);
    const requestedKey =
      typeof req.body?.companyKey === "string" ? req.body.companyKey.trim().toLowerCase() : "";
    let companyKey = null;

    if (MONEY_TYPES.has(fields.recordType)) {
      // The money book is shared by all companies, so money entries carry no company.
      if (scope && scope.edit.length === 0) {
        return res.status(403).json({
          error: "You can only add entries for companies you have edit access to.",
        });
      }
    } else if (OPTIONAL_COMPANY_TYPES.has(fields.recordType) && !requestedKey) {
      if (scope && scope.edit.length === 0) {
        return res.status(403).json({
          error: "You can only add entries for companies you have edit access to.",
        });
      }
      companyKey = null;
    } else {
      if (fields.recordType === "fertilizer") {
        // Company stock fixes the company. Common stock is given for the company the entry names.
        const stock = fields.fertilizerId
          ? await findFertilizerCompany(req.auth.organizerId, fields.fertilizerId)
          : null;
        if (!stock) {
          return res.status(400).json({ error: "Choose the fertilizer stock used." });
        }
        if (stock.company_key) {
          if (requestedKey && requestedKey !== stock.company_key) {
            return res.status(400).json({ error: "This stock belongs to a different company." });
          }
          companyKey = stock.company_key;
        } else {
          companyKey = requestedKey;
          if (scope && !companyKey && scope.edit.length === 1) companyKey = scope.edit[0];
          if (!companyKey) {
            return res.status(400).json({
              error: "Choose the company this common stock is given for.",
            });
          }
        }
      } else {
        companyKey = requestedKey;
        // An employee with one edit company gets it automatically.
        if (scope && !companyKey && scope.edit.length === 1) companyKey = scope.edit[0];
        if (!companyKey) {
          return res.status(400).json({ error: "Choose the company this entry belongs to." });
        }
      }

      if (scope) {
        if (!scope.edit.includes(companyKey)) {
          return res.status(403).json({
            error: "You can only add entries for companies you have edit access to.",
          });
        }
      } else {
        const companies = await listCompanies(req.auth.organizerId);
        if (!companies.some((company) => company.company_key === companyKey)) {
          return res.status(400).json({ error: "That company is not in your catalogue." });
        }
      }

      // Company entries are for farmers who grow that company's seeds, so the books stay consistent.
      const grows = await farmerGrowsCompany(req.auth.organizerId, req.params.farmerUuid, companyKey);
      if (!grows) {
        return res.status(400).json({
          error: "This farmer is not cultivating that company's seeds. Add their seeds first.",
        });
      }
    }

    const record = await createFarmerRecord({
      ...fields,
      organizerId: req.auth.organizerId,
      farmerUuid: req.params.farmerUuid,
      createdBy: req.auth.sub,
      companyKey,
      scope,
    });
    return res.status(201).json({ message: "Farmer record saved.", record });
  } catch (error) {
    return next(error);
  }
}

async function editRecord(req, res, next) {
  try {
    const { farmerUuid, recordId } = req.params;
    if (!uuidPattern.test(farmerUuid) || !uuidPattern.test(recordId)) {
      return res.status(400).json({ error: "A valid farmer and entry ID are required." });
    }
    const { fields, error } = parseRecordInput(req.body);
    if (error) return res.status(400).json({ error });
    await updateFarmerRecord({
      ...fields,
      organizerId: req.auth.organizerId,
      farmerUuid,
      recordId,
    });
    return res.json({ message: "Entry updated." });
  } catch (error) {
    return next(error);
  }
}

function archiveAction(model, message) {
  return async (req, res, next) => {
    try {
      const { farmerUuid, recordId } = req.params;
      if (!uuidPattern.test(farmerUuid) || !uuidPattern.test(recordId)) {
        return res.status(400).json({ error: "A valid farmer and entry ID are required." });
      }
      await model({
        organizerId: req.auth.organizerId,
        farmerUuid,
        recordId,
        archivedBy: req.auth.sub,
      });
      return res.json({ message });
    } catch (error) {
      return next(error);
    }
  };
}

const archiveRecord = archiveAction(archiveFarmerRecord, "Entry moved to the archive.");
const restoreRecord = archiveAction(restoreFarmerRecord, "Entry restored from the archive.");

module.exports = { addRecord, archiveRecord, editRecord, getRecords, restoreRecord };
