import React, { useEffect, useRef, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Brand, Message, PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import { Pager } from "../shared/Pager.jsx";
import { RecordBookButton } from "../shared/RecordBookButton.jsx";
import "./farmers.css";

export function formatAadhar(aadhar) {
  const digits = String(aadhar || "").replace(/\D/g, "");
  if (digits.length !== 12) return aadhar || "";
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
}

// What the directory shows for an Aadhar number until the organizer asks to see it.
const AADHAR_MASK = "•••• •••• ••••";

export function FarmersDirectory({ authenticatedRequest, reloadKey, onOpenRecords, onTotal, onSignOut }) {
  const { t, n } = useLanguage();
  const [villageFilter, setVillageFilter] = useState("all");
  const [groupBy, setGroupBy] = useState("village");
  const [sortBy, setSortBy] = useState("name");
  // The Aadhar column stays in the table but is only shown when the organizer asks for it.
  const [showAadhar, setShowAadhar] = useState(false);
  // The Farmer ID column works the same way: hidden until the organizer shows it.
  const [showFarmerId, setShowFarmerId] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // The page number resets whenever the search or village filter changes.
  const filterKey = `${debouncedSearch}|${villageFilter}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const [data, setData] = useState({ farmers: [], total: 0, villages: [], pageCount: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      q: debouncedSearch,
      village: villageFilter,
    });
    authenticatedRequest(`/api/farmers?${params}`)
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
        onTotal?.(result.total);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) {
          onSignOut?.();
          return;
        }
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, debouncedSearch, villageFilter, reloadKey]);

  const allCount = data.villages.reduce((sum, row) => sum + row.count, 0);
  const villages = data.villages.map((row) => row.village);
  const farmers = data.farmers;
  const NO_COMPANY = "No company yet";
  const farmersByGroup = new Map();
  const addToGroup = (key, label, farmer, extra = {}) => {
    const group = farmersByGroup.get(key);
    if (group) {
      group.farmers.push(farmer);
    } else {
      farmersByGroup.set(key, { key, label, employeeId: "", employeeName: "", ...extra, farmers: [farmer] });
    }
  };
  farmers.forEach((farmer) => {
    const village = String(farmer.village || "").trim() || "Unassigned village";
    if (groupBy === "employee") {
      const employeeId = String(farmer.emp_id || "").trim();
      const employeeName = String(farmer.employee_username || "").trim();
      const label = employeeId ? employeeName || `Employee ${employeeId}` : "Organizer";
      addToGroup(
        employeeId ? `employee:${employeeId.toLocaleLowerCase()}` : "employee:organizer",
        label,
        farmer,
        { employeeId, employeeName },
      );
      return;
    }
    if (groupBy === "village") {
      addToGroup(`village:${village.toLocaleLowerCase()}`, village, farmer);
      return;
    }
    // Company groupings: a farmer who grows two companies appears under both.
    const companies = farmer.companies?.length ? farmer.companies : [NO_COMPANY];
    companies.forEach((company) => {
      const companyKey = company.toLocaleLowerCase();
      if (groupBy === "company") {
        addToGroup(`company:${companyKey}`, company, farmer);
      } else if (groupBy === "village_company") {
        addToGroup(`vc:${village.toLocaleLowerCase()}|${companyKey}`, `${village} · ${company}`, farmer);
      } else {
        addToGroup(`cv:${companyKey}|${village.toLocaleLowerCase()}`, `${company} · ${village}`, farmer);
      }
    });
  });
  const compareFarmers = (a, b) => {
    if (sortBy === "farmer_id") return String(a.farmer_id).localeCompare(String(b.farmer_id), undefined, { numeric: true });
    if (sortBy === "village") return String(a.village || "").localeCompare(String(b.village || ""), undefined, { sensitivity: "base" }) || String(a.farmer_name).localeCompare(String(b.farmer_name));
    if (sortBy === "company") return (a.companies?.[0] || NO_COMPANY).localeCompare(b.companies?.[0] || NO_COMPANY, undefined, { sensitivity: "base" }) || String(a.farmer_name).localeCompare(String(b.farmer_name));
    return String(a.farmer_name).localeCompare(String(b.farmer_name), undefined, { sensitivity: "base" });
  };
  farmersByGroup.forEach((group) => group.farmers.sort(compareFarmers));
  const farmerGroups = Array.from(farmersByGroup.values()).sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );

  return (
    <section
      className="panel-card farmers-directory-panel"
      aria-labelledby="farmers-directory-heading"
    >
      <div className="directory-header">
        <div>
          <h2 id="farmers-directory-heading">{t("Farmers database")}</h2>
        </div>
        {allCount > 0 && (
          <div className="village-tabs" role="group" aria-label={t("Filter by village")}>
            {["all", ...villages].map((village) => (
              <button
                key={village}
                type="button"
                className={villageFilter === village ? "active" : ""}
                aria-pressed={villageFilter === village}
                onClick={() => setVillageFilter(village)}
              >
                {village === "all" ? t("All villages") : n(village)}
                <span>
                  {village === "all"
                    ? allCount
                    : data.villages.find((row) => row.village === village)?.count}
                </span>
              </button>
            ))}
          </div>
        )}
        {allCount > 0 && (
          <div className="directory-controls">
            <select
              className="directory-select directory-group-select"
              aria-label={t("Group tables by")}
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value)}
            >
              <option value="village">{t("Group by village")}</option>
              <option value="company">{t("Group by company")}</option>
              <option value="village_company">{t("Group by village, then company")}</option>
              <option value="company_village">{t("Group by company, then village")}</option>
              <option value="employee">{t("Group by employee ID")}</option>
            </select>
            <select
              className="directory-select"
              aria-label={t("Sort farmers by")}
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
            >
              <option value="name">{t("Sort by name")}</option>
              <option value="farmer_id">{t("Sort by farmer ID")}</option>
              <option value="company">{t("Sort by company")}</option>
              <option value="village">{t("Sort by village")}</option>
            </select>
            <input
              className="directory-search"
              type="search"
              aria-label={t("Search farmers")}
              placeholder={t("Search name, ID, village, Aadhar…")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button
              type="button"
              className={`directory-toggle${showAadhar ? " is-on" : ""}`}
              aria-pressed={showAadhar}
              onClick={() => setShowAadhar((on) => !on)}
            >
              {showAadhar ? t("Hide Aadhar") : t("Show Aadhar")}
            </button>
            <button
              type="button"
              className={`directory-toggle${showFarmerId ? " is-on" : ""}`}
              aria-pressed={showFarmerId}
              onClick={() => setShowFarmerId((on) => !on)}
            >
              {showFarmerId ? t("Hide Farmer ID") : t("Show Farmer ID")}
            </button>
          </div>
        )}
      </div>

      {error ? (
        <p className="directory-empty" role="alert">{t(error)}</p>
      ) : loading && !farmers.length ? (
        <SkeletonTable rows={8} columns={6} label={t("Loading farmers…")} />
      ) : farmers.length ? (
        <div className="farmers-directory-groups" key={`${villageFilter}-${groupBy}-${sortBy}-${page}`}>
          {groupBy.includes("company") && (
            <p className="directory-hint">{t("A farmer who grows two companies appears under both.")}</p>
          )}
          {farmerGroups.map((group) => (
            <section className="farmers-directory-group" key={group.key}>
              <div className="farmers-directory-group-heading">
                <div className="farmers-directory-group-title">
                  <span className="farmers-village-marker" aria-hidden="true" />
                  <h3>{t(group.label)}</h3>
                  {groupBy === "employee" && group.employeeId && (
                    <span className="farmers-group-employee-id">{t("EMP")} {group.employeeId}</span>
                  )}
                </div>
                <span className="farmers-village-count">
                  {group.farmers.length} {group.farmers.length === 1 ? t("farmer") : t("farmers")}
                </span>
              </div>
              <div className="table-scroll farmers-directory-table-scroll">
                <table
                  className={`farmers-table farmers-village-table${showFarmerId ? "" : " hide-farmer-id"}`}
                >
                  <thead>
                    <tr>
                      <th>{t("Farmer ID")}</th>
                      <th>{t("Farmer Name")}</th>
                      <th>{t("Father Name")}</th>
                      <th>{t("Phone Number")}</th>
                      <th>{t("Aadhar Number")}</th>
                      <th>{t("Added By")}</th>
                      <th>{t("Village")}</th>
                      <th>{t("Companies")}</th>
                      <th>{t("Records")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.farmers.map((farmer) => (
                      <tr key={farmer.id}>
                        <td className="mono-cell">{farmer.farmer_id}</td>
                        <td className="farmer-name-cell">
                          <strong>{n(farmer.farmer_name)}</strong>
                        </td>
                        <td>{n(farmer.father_name) || "-"}</td>
                        <td className="mono-cell">{farmer.phone_number || "-"}</td>
                        <td className="mono-cell">
                          {showAadhar ? formatAadhar(farmer.aadhar_number) : AADHAR_MASK}
                        </td>
                        <td>
                          {farmer.emp_id ? (
                            <>
                              <span className="id-chip">{t("EMP")} {farmer.emp_id}</span>
                              {farmer.employee_username ? (
                                <span className="table-subtext">
                                  {n(farmer.employee_username)}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="id-chip id-chip-admin">{t("Organizer")}</span>
                          )}
                        </td>
                        <td>
                          <span className="village-pill">{n(farmer.village) || "-"}</span>
                        </td>
                        <td>
                          {farmer.companies?.length ? (
                            <span className="farmer-company-list">
                              {farmer.companies.map((company) => (
                                <span className="village-pill" key={company}>{n(company)}</span>
                              ))}
                            </span>
                          ) : (
                            <span className="table-subtext">{t("No company yet")}</span>
                          )}
                        </td>
                        <td>
                          <RecordBookButton label={t("All records")} onOpen={() => onOpenRecords?.(farmer.id)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : allCount > 0 ? (
        <p className="directory-empty">
          {t("No farmers match your current village or search filter.")}
        </p>
      ) : (
        <p className="directory-empty">
          {t("No verified farmers in the database yet.")}
        </p>
      )}

      <Pager
        page={page}
        pageCount={data.pageCount}
        total={data.total}
        onPage={(next) =>
          setPageState({ key: filterKey, page: Math.max(1, Math.min(next, data.pageCount)) })
        }
      />
    </section>
  );
}

const EMPTY_SEED_ROW = { company: "", varietyId: "", acres: "" };

export function FarmerForm({
  headingId,
  title,
  submitLabel,
  busyLabel,
  busy,
  onSubmit,
  varieties = [],
  authenticatedRequest,
  message,
  onDismissMessage,
}) {
  const { t, n } = useLanguage();
  const [seedRows, setSeedRows] = useState([]);
  const [existingFarmer, setExistingFarmer] = useState(null);
  const formRef = useRef(null);

  // An error from the server is shown in this form and the field it names gets focus.
  useEffect(() => {
    if (!message || message.type !== "error") return;
    const form = formRef.current;
    if (!form) return;
    form.querySelectorAll("[aria-invalid=true]").forEach((el) => el.removeAttribute("aria-invalid"));
    const name = fieldForError(message.text);
    const field = name ? form.elements.namedItem(name) : null;
    if (field && typeof field.focus === "function") {
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }
  }, [message]);
  const companies = [...new Set(varieties.map((variety) => variety.company_name))].sort(
    (a, b) => a.localeCompare(b),
  );

  function updateSeedRow(index, patch) {
    setSeedRows((rows) =>
      rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }

  function removeSeedRow(index) {
    setSeedRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
  }

  // Which field a server validation message is about (matched on the English text the server sends).
const FIELD_FOR_ERROR = [
  [/aadhar/i, "aadharNumber"],
  [/farmer name/i, "farmerName"],
  [/father name/i, "fatherName"],
  [/village/i, "village"],
  [/phone number/i, "phoneNumber"],
];

function fieldForError(text) {
  const match = FIELD_FOR_ERROR.find(([pattern]) => pattern.test(text || ""));
  return match ? match[1] : null;
}

// Looks up the Aadhar when it has 12 digits, so the employee sees what is already planted.
  async function checkAadhar(event) {
    const digits = event.currentTarget.value.replace(/\D/g, "");
    if (digits.length !== 12 || !authenticatedRequest) {
      setExistingFarmer(null);
      return;
    }
    try {
      const result = await authenticatedRequest(`/api/farmers/lookup?aadhar=${digits}`);
      setExistingFarmer(result.match);
    } catch {
      setExistingFarmer(null);
    }
  }

  // Rows that are completely empty are ignored; partial rows are rejected by the server.
  const plantingsValue = JSON.stringify(
    seedRows
      .filter((row) => row.company || row.varietyId || row.acres !== "")
      .map((row) => ({ varietyId: row.varietyId, acres: row.acres })),
  );

  return (
    <section className="panel-card farmer-form-card" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <form onSubmit={onSubmit} ref={formRef}>
        {message && (
          <Message message={message} onClose={onDismissMessage} />
        )}
        <label>
          {t("Farmer name")}
          <input name="farmerName" required minLength="2" maxLength="80" />
        </label>
        <label>
          {t("Father name (optional)")}
          <input name="fatherName" maxLength="80" />
        </label>
        <label>
          {t("Village")}
          <input name="village" required minLength="2" maxLength="80" />
        </label>
        <label>
          {t("Phone number")}
          <input
            name="phoneNumber"
            type="tel"
            required
            minLength="5"
            maxLength="30"
          />
        </label>
        <label>
          {t("Aadhar number")}
          <input
            name="aadharNumber"
            inputMode="numeric"
            placeholder="1234 5678 9012"
            required
            minLength="12"
            maxLength="16"
            onBlur={checkAadhar}
          />
        </label>
        {existingFarmer?.hidden && (
          <p className="farmer-existing-note" role="status">{t("Already registered. Seeds entered here are added to this farmer.")}</p>
        )}
        {existingFarmer && !existingFarmer.hidden && (
          <p className="farmer-existing-note" role="status">
            {t("Already registered as {id}", { id: existingFarmer.farmer.farmer_id })}
            {existingFarmer.plantings.length
              ? `. ${t("Seeds so far: {list}", {
                  list: existingFarmer.plantings
                    .map((p) => `${n(p.company_name)} ${n(p.variety)} (${Number(p.acres)} ${t("acres")})`)
                    .join(", "),
                })}. ${t("Seeds entered here are added to this farmer.")}`
              : `. ${t("No seeds recorded yet; seeds entered here are added to this farmer.")}`}
          </p>
        )}

        <fieldset className="seed-fieldset">
          <legend>{t("Seeds planted")}</legend>
          {seedRows.length === 0 && (
            <p className="seed-empty">{t("No seeds added yet.")}</p>
          )}
          {seedRows.map((row, index) => (
            <div className="seed-row" key={index}>
              <label>
                {t("Company")}
                <select
                  value={row.company}
                  onChange={(event) =>
                    updateSeedRow(index, { company: event.target.value, varietyId: "" })
                  }
                >
                  <option value="">{t("Select company")}</option>
                  {companies.map((company) => (
                    <option key={company} value={company}>
                      {company}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Variety")}
                <select
                  value={row.varietyId}
                  disabled={!row.company}
                  onChange={(event) => updateSeedRow(index, { varietyId: event.target.value })}
                >
                  <option value="">{t("Select variety")}</option>
                  {varieties
                    .filter((variety) => variety.company_name === row.company)
                    .map((variety) => (
                      <option key={variety.id} value={variety.id}>
                        {n(variety.variety)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {t("Acres")}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  max="100000"
                  step="0.01"
                  value={row.acres}
                  onChange={(event) => updateSeedRow(index, { acres: event.target.value })}
                />
              </label>
              <button
                className="btn seed-remove"
                type="button"
                onClick={() => removeSeedRow(index)}
                aria-label={t("Remove this seed entry")}
              >
                {t("Remove")}
              </button>
            </div>
          ))}
          <button
            className="btn seed-add"
            type="button"
            onClick={() => setSeedRows((rows) => [...rows, { ...EMPTY_SEED_ROW }])}
            disabled={companies.length === 0}
          >
            {t("+ Add seeds")}
          </button>
          {companies.length === 0 && (
            <p className="seed-empty">
              {t("Add companies and varieties under Paddy varieties first.")}
            </p>
          )}
        </fieldset>
        <input type="hidden" name="plantings" value={plantingsValue} />

        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? busyLabel : submitLabel}
        </button>
      </form>
    </section>
  );
}

export function FarmersPage({ user, token, onSignOut, onNavigate, showCommits }) {
  const { t, lang, n } = useLanguage();
  const [farmerTotal, setFarmerTotal] = useState(0);
  // Bumped after a change so the paged farmer directory refetches its current page.
  const [reloadKey, setReloadKey] = useState(0);
  const [commits, setCommits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  // Errors from the add and submit forms stay inside the form, next to the fields.
  const [formMessage, setFormMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [activeCommitId, setActiveCommitId] = useState(null);
  // Commit cards hide the Aadhar number until the organizer asks to see it, like the directory.
  const [showCommitAadhar, setShowCommitAadhar] = useState(false);
  const commitAadhar = (value) => (showCommitAadhar ? formatAadhar(value) : AADHAR_MASK);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [varieties, setVarieties] = useState([]);
  // Bumped after a successful save so the form remounts with its seed rows cleared.
  const [formVersion, setFormVersion] = useState(0);
  const isOrganizer = user.role === "organizer";
  const commitsView = isOrganizer && showCommits;

  async function authenticatedRequest(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
  }

  async function loadWorkspace() {
    setReloadKey((key) => key + 1);
    const commitsResult = await authenticatedRequest("/api/farmers/commits");
    setCommits(commitsResult.commits);
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const commitsResult = await authenticatedRequest("/api/farmers/commits");
        if (!active) return;
        setCommits(commitsResult.commits);
      } catch (error) {
        if (error.status === 401) {
          onSignOut();
          return;
        }
        if (active) setMessage({ type: "error", text: error.message });
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    authenticatedRequest("/api/paddy-varieties")
      .then((result) => {
        if (active) setVarieties(result.varieties || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!addOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setAddOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [addOpen]);

  async function handleFarmerSubmit(endpoint, event) {
    event.preventDefault();
    setMessage(null);
    setFormMessage(null);
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    try {
      const result = await authenticatedRequest(endpoint, {
        method: "POST",
        body: JSON.stringify({
          farmerName: form.get("farmerName").trim(),
          fatherName: form.get("fatherName").trim(),
          village: form.get("village").trim(),
          phoneNumber: form.get("phoneNumber").trim(),
          aadharNumber: form.get("aadharNumber").trim(),
          plantings: JSON.parse(form.get("plantings") || "[]"),
        }),
      });
      setMessage({ type: "success", text: result.message });
      formElement.reset();
      setFormVersion((version) => version + 1);
      if (endpoint === "/api/farmers") setAddOpen(false);
      await loadWorkspace();
    } catch (error) {
      setFormMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveCommit(commitId) {
    setMessage(null);
    setActiveCommitId(commitId);
    try {
      const result = await authenticatedRequest(
        `/api/farmers/commits/${commitId}/approve`,
        { method: "POST" },
      );
      setMessage({ type: "success", text: result.message });
      await loadWorkspace();
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setActiveCommitId(null);
    }
  }

  async function handleRejectCommit(commitId) {
    setMessage(null);
    setActiveCommitId(commitId);
    try {
      const result = await authenticatedRequest(
        `/api/farmers/commits/${commitId}/reject`,
        {
          method: "POST",
          body: JSON.stringify({ reason: rejectReason.trim() }),
        },
      );
      setMessage({ type: "success", text: result.message });
      setRejectingId(null);
      setRejectReason("");
      await loadWorkspace();
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setActiveCommitId(null);
    }
  }

  const pendingCommits = commits.filter((commit) => commit.status === "pending");

  const commitsByEmployee = [];
  if (isOrganizer) {
    const groups = new Map();
    for (const commit of pendingCommits) {
      const key = commit.emp_id || "unknown";
      if (!groups.has(key)) {
        groups.set(key, {
          empId: commit.emp_id,
          username: commit.employee_username || t("Employee"),
          items: [],
        });
      }
      groups.get(key).items.push(commit);
    }
    commitsByEmployee.push(...groups.values());
  }

  const reviewedCommits = commits.filter((commit) => commit.status !== "pending");

  return (
    <section className={`farmers-page${commitsView ? " commits-page" : ""}`}>
      <div className="page-header">
        <div>
          <Brand />
          <h1>{commitsView ? t("Commits") : t("Farmers")}</h1>
        </div>
        <div className="page-meta">
          {!isOrganizer && user.emp_id && (
            <span className="meta-pill">
              {t("Employee ID:")} <strong>{t("EMP")} {user.emp_id}</strong>
            </span>
          )}
          <span className="meta-pill">
            <strong>{farmerTotal}</strong>{" "}
            {farmerTotal === 1 ? t("farmer") : t("farmers")}
          </span>
          {commitsView && (
            <button
              type="button"
              className={`directory-toggle${showCommitAadhar ? " is-on" : ""}`}
              aria-pressed={showCommitAadhar}
              onClick={() => setShowCommitAadhar((on) => !on)}
            >
              {showCommitAadhar ? t("Hide Aadhar") : t("Show Aadhar")}
            </button>
          )}
          {isOrganizer && !commitsView && (
            <button type="button" className="farmer-add-button" onClick={() => setAddOpen(true)}>
              {t("+ Add farmer")}
            </button>
          )}
          {!isOrganizer ? (
          <span className="meta-pill">
            <strong>{pendingCommits.length}</strong>{" "}
            {pendingCommits.length === 1 ? t("commit") : t("commits")} {t("to merge")}
          </span>
          ) : commitsView ? (
            <PageLink className="commits-button" href="/farmers" onNavigate={onNavigate}>
              {t("← Back to farmers")}
            </PageLink>
          ) : (
            <PageLink className="commits-button" href="/farmers/commits" onNavigate={onNavigate}>
              {t("Commits to merge")} <strong>{pendingCommits.length}</strong>
            </PageLink>
          )}
        </div>
      </div>

      <Message message={message} />

      {loading ? (
        <SkeletonLines lines={6} label={t("Loading farmers workspace…")} />
      ) : (
        <div className={`farmers-stack${isOrganizer && !commitsView ? " is-single" : ""}`}>
          {commitsView ? (
            <>
              <section
                className="panel-card commit-review-card"
                aria-labelledby="commits-merge-heading"
              >
                <div className="directory-header">
                  <h2 id="commits-merge-heading">{t("Commits to merge")}</h2>
                  <span className="meta-pill">
                    <strong>{commitsByEmployee.length}</strong>{" "}
                    {commitsByEmployee.length === 1 ? t("employee") : t("employees")}{" "}
                    {t("with pending commits")}
                  </span>
                </div>

                {commitsByEmployee.length ? (
                  <div className="commit-groups">
                    {commitsByEmployee.map((group) => (
                      <article key={group.empId} className="commit-group-card">
                        <header className="commit-group-header">
                          <div className="employee-identity">
                            <span className="employee-avatar" aria-hidden="true">
                              {n(group.username).charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <strong className="employee-name">
                                {n(group.username)}{" "}
                                <span className="id-chip">
                                  {t("EMP")} {group.empId}
                                </span>
                              </strong>
                              <span className="employee-phone">
                                {group.items.length}{" "}
                                {group.items.length === 1
                                  ? t("pending commit")
                                  : t("pending commits")}
                              </span>
                            </div>
                          </div>
                        </header>

                        <ul className="commit-list">
                          {group.items.map((commit) => {
                            const isBusy = activeCommitId === commit.id;
                            const isRejecting = rejectingId === commit.id;
                            return (
                              <li key={commit.id} className="commit-item">
                                <div className="commit-details">
                                  <div className="commit-title-row">
                                    <strong>{n(commit.farmer_name)}</strong>
                                    <span className="village-pill">
                                      {n(commit.village)}
                                    </span>
                                  </div>
                                  <dl className="commit-meta-grid">
                                    <div>
                                      <dt>{t("Father Name")}</dt>
                                      <dd>{n(commit.father_name) || "-"}</dd>
                                    </div>
                                    <div>
                                      <dt>{t("Phone Number")}</dt>
                                      <dd>{commit.phone_number}</dd>
                                    </div>
                                    <div>
                                      <dt>{t("Aadhar Number")}</dt>
                                      <dd>{commitAadhar(commit.aadhar_number)}</dd>
                                    </div>
                                    <div>
                                      <dt>{t("Submitted")}</dt>
                                      <dd>
                                        {new Date(
                                          commit.created_at,
                                        ).toLocaleDateString("en-IN")}
                                      </dd>
                                    </div>
                                  </dl>
                                </div>

                                <div className="commit-actions">
                                  <button
                                    className="btn btn-primary btn-sm"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleApproveCommit(commit.id)}
                                  >
                                    {isBusy ? t("Merging…") : t("Approve & Merge")}
                                  </button>
                                  {!isRejecting ? (
                                    <button
                                      className="btn btn-danger-outline btn-sm commit-reject-btn"
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setRejectingId(commit.id);
                                        setRejectReason("");
                                      }}
                                    >
                                      {t("Reject")}
                                    </button>
                                  ) : (
                                    <div className="reject-box">
                                      <input
                                        type="text"
                                        aria-label={t("Rejection reason (optional)")}
                                        placeholder={t("Reason (optional)")}
                                        value={rejectReason}
                                        onChange={(event) =>
                                          setRejectReason(event.target.value)
                                        }
                                      />
                                      <div className="reject-box-actions">
                                        <button
                                          className="btn btn-danger-outline btn-sm"
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            handleRejectCommit(commit.id)
                                          }
                                        >
                                          {t("Confirm")}
                                        </button>
                                        <button
                                          className="btn btn-secondary btn-sm"
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => {
                                            setRejectingId(null);
                                            setRejectReason("");
                                          }}
                                        >
                                          {t("Cancel")}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="directory-empty">{t("No pending commits.")}</p>
                )}
              </section>

              <section className="panel-card commit-review-card" aria-labelledby="commit-history-heading">
                <div className="directory-header">
                  <h2 id="commit-history-heading">{t("Reviewed commits")}</h2>
                  <span className="meta-pill">
                    <strong>{reviewedCommits.length}</strong> {t("reviewed")}
                  </span>
                </div>
                {reviewedCommits.length ? (
                  <ul className="employee-list">
                    {reviewedCommits.map((commit) => (
                      <li key={commit.id} className="employee-row">
                        <div>
                          <strong className="employee-name">
                            {n(commit.farmer_name)}{" "}
                            <span className="village-pill">{n(commit.village)}</span>
                          </strong>
                          <span className="employee-phone">
                            {n(commit.employee_username) || t("Employee")} ({t("EMP")} {commit.emp_id}) ·{" "}
                            {commit.phone_number} · {commitAadhar(commit.aadhar_number)}
                          </span>
                          {commit.rejection_reason && (
                            <span className="commit-note">{t("Note:")} {commit.rejection_reason}</span>
                          )}
                        </div>
                        <span className={`commit-status status-${commit.status}`}>
                          {commit.status === "approved"
                            ? t("Merged · {id}", { id: commit.merged_farmer_id })
                            : t("Rejected")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="directory-empty">{t("No reviewed commits yet.")}</p>
                )}
              </section>
            </>
          ) : isOrganizer ? null : (
            <div className="employees-layout">
              <FarmerForm
                key={`commit-${formVersion}`}
                headingId="submit-farmer-heading"
                title={t("Submit farmer")}
                submitLabel={t("Submit for review")}
                busyLabel={t("Submitting commit…")}
                busy={busy}
                varieties={varieties}
                authenticatedRequest={authenticatedRequest}
                message={formMessage}
                onDismissMessage={() => setFormMessage(null)}
                onSubmit={(event) =>
                  handleFarmerSubmit("/api/farmers/commits", event)
                }
              />

              <section
                className="panel-card commit-review-card"
                aria-labelledby="my-commits-heading"
              >
                <div className="directory-header">
                  <h2 id="my-commits-heading">{t("My commits")}</h2>
                </div>

                {commits.length ? (
                  <ul className="employee-list">
                    {commits.map((commit) => (
                      <li key={commit.id} className="employee-row">
                        <div>
                          <strong className="employee-name">
                            {n(commit.farmer_name)}{" "}
                            <span className="village-pill">
                              {n(commit.village)}
                            </span>
                          </strong>
                          <span className="employee-phone">
                            {commit.phone_number} ·{" "}
                            {commitAadhar(commit.aadhar_number)}
                          </span>
                          {commit.status === "rejected" &&
                            commit.rejection_reason && (
                              <span className="commit-note">
                                {t("Note:")} {commit.rejection_reason}
                              </span>
                            )}
                        </div>
                        <span className={`commit-status status-${commit.status}`}>
                          {commit.status === "approved"
                            ? t("Merged · {id}", { id: commit.merged_farmer_id })
                            : commit.status === "rejected"
                              ? t("Rejected")
                              : t("Pending merge")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="directory-empty">{t("No commits yet.")}</p>
                )}
              </section>
            </div>
          )}

          {!commitsView && (
            <FarmersDirectory
              authenticatedRequest={authenticatedRequest}
              reloadKey={reloadKey}
              onSignOut={onSignOut}
              onTotal={setFarmerTotal}
              onOpenRecords={(id) => onNavigate(`/farmers/${encodeURIComponent(id)}/records`)}
            />
          )}

          {isOrganizer && !commitsView && addOpen && (
            <div className="farmer-modal-backdrop">
              <div className="farmer-modal" role="dialog" aria-modal="true" aria-labelledby="add-farmer-heading">
                <button
                  type="button"
                  className="farmer-modal-close"
                  aria-label={t("Close")}
                  onClick={() => setAddOpen(false)}
                >
                  ×
                </button>
                <FarmerForm
                  key={`farmer-${formVersion}`}
                  headingId="add-farmer-heading"
                  title={t("Add farmer")}
                  submitLabel={t("Add farmer")}
                  busyLabel={t("Adding farmer…")}
                  busy={busy}
                  varieties={varieties}
                  authenticatedRequest={authenticatedRequest}
                  message={formMessage}
                  onDismissMessage={() => setFormMessage(null)}
                  onSubmit={(event) => handleFarmerSubmit("/api/farmers", event)}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
