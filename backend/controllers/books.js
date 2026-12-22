const {
  assignCompanyEmployee,
  getCompanyEmployee,
  listCompanies,
  scopeForRequest,
} = require("../models/accessModel");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const { getCompanyAnalysis, getCompanyBook, getSectionLog, COMPANY_BOOK_TYPES } = require("../models/bookModel");
const { getMoneyOverview } = require("../models/moneyOverviewModel");

async function getAnalysis(req, res, next) {
  try {
    const scope = await scopeForRequest(req.auth);
    const companies = await listCompanies(req.auth.organizerId);
    const analysis = await getCompanyAnalysis(
      req.auth.organizerId,
      companies,
      scope ? scope.view : null,
    );
    return res.json(analysis);
  } catch (error) {
    return next(error);
  }
}

async function getBook(req, res, next) {
  try {
    const companyKey = decodeURIComponent(req.params.companyKey || "").trim().toLowerCase();
    const scope = await scopeForRequest(req.auth);
    if (scope && !scope.view.includes(companyKey)) {
      return res.status(403).json({ error: "You do not have access to this company." });
    }
    const companies = await listCompanies(req.auth.organizerId);
    const company = companies.find((item) => item.company_key === companyKey);
    if (!company) {
      return res.status(404).json({ error: "Company not found." });
    }
    const book = await getCompanyBook(req.auth.organizerId, companyKey);
    const assignedEmployee = await getCompanyEmployee(req.auth.organizerId, companyKey);
    return res.json({ company, assignedEmployee, ...book });
  } catch (error) {
    return next(error);
  }
}

async function updateCompanyEmployee(req, res, next) {
  try {
    if (req.auth.role !== "organizer") {
      return res.status(403).json({ error: "Only the organizer can assign company employees." });
    }
    if (!req.body || !Object.prototype.hasOwnProperty.call(req.body, "employeeId")) {
      return res.status(400).json({ error: "employeeId is required. Send null to remove the assigned employee." });
    }
    const companyKey = decodeURIComponent(req.params.companyKey || "").trim().toLowerCase();
    const companies = await listCompanies(req.auth.organizerId);
    if (!companies.some((item) => item.company_key === companyKey)) {
      return res.status(404).json({ error: "Company not found." });
    }
    const employeeId = req.body.employeeId;
    if (employeeId !== null && !uuidPattern.test(employeeId)) {
      return res.status(400).json({ error: "A valid employee ID is required." });
    }
    const assignedEmployee = await assignCompanyEmployee({
      organizerId: req.auth.organizerId,
      companyKey,
      employeeId,
      grantedBy: req.auth.sub,
    });
    return res.json({ assignedEmployee });
  } catch (error) {
    if (error.message === "Active employee not found.") {
      return res.status(404).json({ error: error.message });
    }
    return next(error);
  }
}

async function getMoney(req, res, next) {
  try {
    if (req.auth.role !== "organizer") {
      return res.status(403).json({ error: "Money totals are shown to the organizer only." });
    }
    return res.json(await getMoneyOverview(req.auth.organizerId));
  } catch (error) {
    return next(error);
  }
}

async function getLog(req, res, next) {
  try {
    const sectionKey = String(req.params.sectionKey || "");
    if (!COMPANY_BOOK_TYPES.includes(sectionKey)) {
      return res.status(404).json({ error: "Unknown record section." });
    }
    const scope = await scopeForRequest(req.auth);
    const [entries, companies] = await Promise.all([
      getSectionLog(req.auth.organizerId, sectionKey, scope ? scope.view : null),
      listCompanies(req.auth.organizerId),
    ]);
    const names = new Map(companies.map((company) => [company.company_key, company.company_name]));
    return res.json({
      entries: entries.map((entry) => ({ ...entry, company_name: names.get(entry.company_key) || entry.company_key })),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getAnalysis, getBook, getLog, getMoney, updateCompanyEmployee };
