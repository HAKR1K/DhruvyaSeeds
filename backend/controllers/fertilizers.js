const {
  addFertilizerStock,
  deleteFertilizerStock,
  findFertilizerCompany,
  getFertilizerWarehouse,
  rejectFertilizerDelete,
  requestFertilizerDelete,
  updateFertilizerStock,
} = require("../models/fertilizerModel");
const { listCompanies, scopeForRequest } = require("../models/accessModel");

async function getWarehouse(req, res, next) {
  try {
    const scope = await scopeForRequest(req.auth);
    const warehouse = await getFertilizerWarehouse(
      req.auth.organizerId,
      scope ? scope.view : null,
    );
    return res.json(warehouse);
  } catch (error) {
    return next(error);
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Shared by adding and editing stock.
function parseStockInput(req) {
  const fertilizerName =
    typeof req.body?.fertilizerName === "string"
      ? req.body.fertilizerName.trim().toUpperCase()
      : "";
  const packageAmount = Number(req.body?.packageAmount);
  const packageUnit =
    typeof req.body?.packageUnit === "string" ? req.body.packageUnit : "";
  const cost = Number(req.body?.cost);
  const sellPrice = Number(req.body?.sellPrice);
  const quantityBought = Number(req.body?.quantityBought);
  const gstMode = req.body?.gstMode;
  const gstValue = Number(req.body?.gstValue);

  if (!fertilizerName || fertilizerName.length > 100) {
    return {
      error: "Fertilizer name is required and must be 100 characters or fewer.",
    };
  }
  if (!Number.isFinite(packageAmount) || packageAmount <= 0) {
    return {
      error: "Package amount must be a number greater than zero.",
    };
  }
  if (!["kg", "g", "L", "ml"].includes(packageUnit)) {
    return {
      error: "Choose kg, g, L, or ml as the package unit.",
    };
  }
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(sellPrice) || sellPrice < 0) {
    return {
      error: "Cost and sell price must be valid non-negative amounts.",
    };
  }
  if (!Number.isSafeInteger(quantityBought) || quantityBought < 1) {
    return {
      error: "Quantity bought must be a whole number greater than zero.",
    };
  }
  if (
    !["percentage", "amount"].includes(gstMode) ||
    !Number.isFinite(gstValue) ||
    gstValue < 0 ||
    (gstMode === "percentage" && gstValue > 100)
  ) {
    return {
      error: "Enter a valid GST percentage (0–100) or non-negative GST amount paid.",
    };
  }

  const packageSize = `${packageAmount} ${packageUnit}`;
  const gstAmount =
    gstMode === "percentage"
      ? Number(((cost * quantityBought * gstValue) / 100).toFixed(2))
      : Number(gstValue.toFixed(2));

  return {
    fertilizerName,
    packageSize,
    cost: cost.toFixed(2),
    sellPrice: sellPrice.toFixed(2),
    quantityBought,
    gstAmount: gstAmount.toFixed(2),
  };
}

// A warehouse row is either one company's stock or common stock (usable by any company).
// Common stock is the organizer's; employees can only stock their edit companies.
async function resolveStockCompany(req) {
  const raw = typeof req.body?.companyKey === "string" ? req.body.companyKey.trim().toLowerCase() : "";
  if (!raw) {
    return { status: 400, error: "Choose a company, or Common stock." };
  }
  const scope = await scopeForRequest(req.auth);
  if (raw === "common") {
    if (scope) {
      return { status: 403, error: "Only the organizer can add common stock." };
    }
    return { companyKey: null };
  }
  if (scope) {
    if (!scope.edit.includes(raw)) {
      return { status: 403, error: "You can only add stock for companies you have edit access to." };
    }
    return { companyKey: raw };
  }
  const companies = await listCompanies(req.auth.organizerId);
  if (!companies.some((company) => company.company_key === raw)) {
    return { status: 400, error: "That company is not in your catalogue." };
  }
  return { companyKey: raw };
}

async function addStock(req, res, next) {
  try {
    const stock = parseStockInput(req);
    if (stock.error) return res.status(400).json({ error: stock.error });
    const company = await resolveStockCompany(req);
    if (company.error) return res.status(company.status).json({ error: company.error });

    const fertilizer = await addFertilizerStock({
      organizerId: req.auth.organizerId,
      companyKey: company.companyKey,
      ...stock,
    });

    return res.status(201).json({
      message: `${stock.fertilizerName} (${stock.packageSize}) stock added successfully.`,
      fertilizer,
    });
  } catch (error) {
    return next(error);
  }
}

async function updateStock(req, res, next) {
  const { fertilizerId } = req.params;
  if (!UUID_PATTERN.test(fertilizerId)) {
    return res.status(400).json({ error: "A valid fertilizer ID is required." });
  }
  try {
    const stock = parseStockInput(req);
    if (stock.error) return res.status(400).json({ error: stock.error });

    const { fertilizer, sold } = await updateFertilizerStock({
      id: fertilizerId,
      organizerId: req.auth.organizerId,
      ...stock,
    });
    if (fertilizer) {
      return res.json({
        message: `${stock.fertilizerName} (${stock.packageSize}) updated.`,
        fertilizer,
      });
    }
    if (sold === undefined) {
      return res.status(404).json({ error: "Fertilizer stock row not found." });
    }
    return res.status(409).json({
      error: `${sold} units are already sold, so quantity bought cannot be lower than that.`,
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "Another row already has this name, size, cost and sell price.",
      });
    }
    return next(error);
  }
}

async function rejectDelete(req, res, next) {
  const { fertilizerId } = req.params;
  if (!UUID_PATTERN.test(fertilizerId)) {
    return res.status(400).json({ error: "A valid fertilizer ID is required." });
  }
  try {
    if (!(await rejectFertilizerDelete(req.auth.organizerId, fertilizerId))) {
      return res.status(404).json({ error: "No delete request found." });
    }
    return res.json({ message: "Delete request rejected. The stock is kept." });
  } catch (error) {
    return next(error);
  }
}

async function deleteStock(req, res, next) {
  try {
    const fertilizerId = req.params.fertilizerId;
    if (!UUID_PATTERN.test(fertilizerId)) {
      return res.status(400).json({ error: "A valid fertilizer ID is required." });
    }

    if (req.auth.role !== "organizer") {
      const scope = await scopeForRequest(req.auth);
      if (scope) {
        const stock = await findFertilizerCompany(req.auth.organizerId, fertilizerId);
        if (!stock) return res.status(404).json({ error: "Fertilizer stock row not found." });
        if (!stock.company_key || !scope.edit.includes(stock.company_key)) {
          return res.status(403).json({ error: "You can only request deletion of stock for companies you have edit access to." });
        }
      }
      const requested = await requestFertilizerDelete(
        req.auth.organizerId,
        fertilizerId,
        req.auth.sub,
      );
      if (!requested) {
        return res.status(404).json({ error: "Fertilizer stock row not found." });
      }
      return res
        .status(202)
        .json({ message: "Delete request sent to the Admin for approval." });
    }

    const result = await deleteFertilizerStock(
      req.auth.organizerId,
      fertilizerId,
    );
    if (result === "not_found") {
      return res.status(404).json({ error: "Fertilizer stock row not found." });
    }
    if (result === "has_issues") {
      return res.status(409).json({
        error: "This fertilizer has sales history and cannot be deleted.",
      });
    }
    if (result === "has_records") {
      return res.status(409).json({
        error: "This fertilizer is linked to farmer records and cannot be deleted.",
      });
    }
    return res.json({ message: "Fertilizer stock row deleted." });
  } catch (error) {
    return next(error);
  }
}

module.exports = { addStock, deleteStock, getWarehouse, rejectDelete, updateStock };
