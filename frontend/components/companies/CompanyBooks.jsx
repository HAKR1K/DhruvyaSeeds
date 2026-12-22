import React, { useEffect, useState } from "react";
import { SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { notify } from "../shared/toast.jsx";
import { PageLink } from "../shared/components.jsx";
import { paletteVars } from "../shared/companyColors.js";
import { useLanguage } from "../shared/i18n.jsx";
import "./company-books.css";

// The tabs under a company's name: its farmers and its four separate books.
export const COMPANY_BOOK_TABS = [{ key: "farmers", label: "Farmers" }];

export function CompanyTabs({ companyKey, active, onNavigate }) {
  const { t } = useLanguage();
  const base = `/companies/${encodeURIComponent(companyKey)}`;
  return (
    <nav className="company-tabs" aria-label={t("Company books")}>
      {COMPANY_BOOK_TABS.map((tab) => (
        <PageLink
          key={tab.key}
          className={`company-tab${active === tab.key ? " active" : ""}`}
          href={`${base}/book/${tab.key}`}
          onNavigate={onNavigate}
        >
          {t(tab.label)}
        </PageLink>
      ))}
    </nav>
  );
}

// The employee who keeps this company's books. The organizer picks one (or none); others see the name.
function CompanyEmployee({ companyKey, assigned, token, onSignOut, onChange }) {
  const { t, n } = useLanguage();
  const [employees, setEmployees] = useState(null);
  const [choice, setChoice] = useState(assigned?.id || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setChoice(assigned?.id || "");
  }, [assigned?.id]);

  // Only the organizer can list and assign employees; for an employee this request is refused.
  useEffect(() => {
    let active = true;
    requestJson("/api/access/employees", { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => {
        if (active) setEmployees(result.employees || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const result = await requestJson(`/api/books/companies/${encodeURIComponent(companyKey)}/employee`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: choice || null }),
      });
      onChange(result.assignedEmployee);
      notify({ type: "success", text: choice ? t("Company employee assigned.") : t("Company employee removed.") });
    } catch (err) {
      if (err.status === 401) onSignOut();
      else setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canAssign = Array.isArray(employees);
  return (
    <div className="company-employee">
      <span className="catalogue-kicker">{t("Company employee")}</span>
      {canAssign ? (
        <div className="company-employee-form">
          <select
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
            disabled={saving}
            aria-label={t("Company employee")}
          >
            <option value="">{t("Unassigned")}</option>
            {employees
              .filter((employee) => employee.is_active)
              .map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {n(employee.username)}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="company-employee-save"
            onClick={save}
            disabled={saving || choice === (assigned?.id || "")}
          >
            {saving ? t("Saving…") : t("Save")}
          </button>
        </div>
      ) : (
        <p className="company-employee-name">
          {assigned ? n(assigned.username) : t("No employee assigned yet")}
        </p>
      )}
      {error && <p className="catalogue-message" role="alert">{error}</p>}
    </div>
  );
}

const byText = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });

function sortFarmers(list, sortBy) {
  const copy = [...list];
  copy.sort((a, b) => {
    if (sortBy === "farmer_id") return byText(a.farmer_id, b.farmer_id);
    if (sortBy === "village") return byText(a.village, b.village) || byText(a.farmer_name, b.farmer_name);
    if (sortBy === "acres") return Number(b.acres) - Number(a.acres) || byText(a.farmer_name, b.farmer_name);
    return byText(a.farmer_name, b.farmer_name);
  });
  return copy;
}

// Groups are by village or by variety. A farmer with two varieties appears under both.
function groupFarmers(list, groupBy, sortBy) {
  const sorted = sortFarmers(list, sortBy);
  if (groupBy === "none") return [{ key: "all", label: null, farmers: sorted }];
  const groups = new Map();
  for (const farmer of sorted) {
    const keys = groupBy === "village"
      ? [farmer.village || "-"]
      : (farmer.varieties && farmer.varieties.length ? farmer.varieties : ["-"]);
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(farmer);
    }
  }
  return [...groups.keys()].sort(byText).map((label) => ({ key: label, label, farmers: groups.get(label) }));
}

export function CompanyBook({ companyKey, kind, token, onSignOut, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [groupBy, setGroupBy] = useState("none");
  const [sortBy, setSortBy] = useState("name");
  const formatNumber = (value) =>
    value === null || value === undefined || value === ""
      ? "-"
      : Number(value).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });

  useEffect(() => {
    let active = true;
    setData(null);
    requestJson(`/api/books/companies/${encodeURIComponent(companyKey)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) onSignOut();
        else setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [companyKey, token]);

  const companyName = data?.company?.company_name || companyKey;

  return (
    <section className="catalogue-page company-book-page" style={paletteVars(companyName)}>
      <PageLink className="catalogue-back" href={`/companies/${encodeURIComponent(companyKey)}`} onNavigate={onNavigate}>
        <span aria-hidden="true">←</span> {n(companyName)}
      </PageLink>

      {error && <p className="catalogue-message" role="alert">{error}</p>}
      {!error && !data && <SkeletonTitle />}
      {!error && !data && <SkeletonTable rows={6} columns={4} label={t("Loading the company book…")} />}

      {data && (
        <>
              <header className="company-farmers-head">
                <div className="company-farmers-title">
                  <span className="catalogue-kicker">{t("Company book")}</span>
                  <h1>{n(companyName)}</h1>
                </div>
                <dl className="book-stats company-farmers-stats">
                  <div>
                    <dt>{t("farmers")}</dt>
                    <dd>{data.farmers.length}</dd>
                  </div>
                  <div>
                    <dt>{t("acres")}</dt>
                    <dd>{formatNumber(data.farmers.reduce((sum, farmer) => sum + Number(farmer.acres || 0), 0))}</dd>
                  </div>
                </dl>
                <CompanyEmployee
                  companyKey={companyKey}
                  assigned={data.assignedEmployee}
                  token={token}
                  onSignOut={onSignOut}
                  onChange={(assignedEmployee) => setData((current) => ({ ...current, assignedEmployee }))}
                />
              </header>

              <section className="company-farmers-panel" aria-labelledby="company-farmers-heading">
                <div className="company-farmers-toolbar">
                  <h2 id="company-farmers-heading">{t("Farmers cultivating {company}", { company: n(companyName) })}</h2>
                  <div className="company-farmers-controls">
                    <label>
                      {t("Group by")}
                      <select value={groupBy} onChange={(event) => setGroupBy(event.target.value)}>
                        <option value="none">{t("No grouping")}</option>
                        <option value="village">{t("Village")}</option>
                        <option value="variety">{t("Variety")}</option>
                      </select>
                    </label>
                    <label>
                      {t("Sort by")}
                      <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                        <option value="name">{t("Farmer Name")}</option>
                        <option value="farmer_id">{t("Farmer ID")}</option>
                        <option value="village">{t("Village")}</option>
                        <option value="acres">{t("Acres")}</option>
                      </select>
                    </label>
                  </div>
                </div>
                {groupBy === "variety" && data.farmers.length > 0 && (
                  <p className="catalogue-muted">{t("A farmer who grows two varieties appears under both.")}</p>
                )}
                {data.farmers.length ? (
                  <div className="catalogue-table-wrap">
                    <table className="catalogue-table company-farmers-table">
                      <thead>
                        <tr>
                          <th scope="col">{t("Farmer ID")}</th>
                          <th scope="col">{t("Farmer Name")}</th>
                          <th scope="col">{t("Village")}</th>
                          <th scope="col">{t("Varieties")}</th>
                          <th scope="col" className="num">{t("Acres")}</th>
                          <th scope="col">{t("Company records")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupFarmers(data.farmers, groupBy, sortBy).map((group) => (
                          <React.Fragment key={group.key}>
                            {group.label !== null && (
                              <tr className="company-group-row">
                                <th scope="rowgroup" colSpan={6}>
                                  {n(group.label)} <span className="company-group-count">{group.farmers.length} {t("farmers")}</span>
                                </th>
                              </tr>
                            )}
                            {group.farmers.map((farmer) => (
                              <tr key={`${group.key}-${farmer.id}`}>
                                <td className="mono-cell">{farmer.farmer_id}</td>
                                <td>
                                  <PageLink
                                    className="catalogue-records-link"
                                    href={`/companies/${encodeURIComponent(companyKey)}/farmers/${encodeURIComponent(farmer.id)}`}
                                    onNavigate={onNavigate}
                                  >
                                    <strong>{n(farmer.farmer_name)}</strong>
                                  </PageLink>
                                </td>
                                <td>{n(farmer.village)}</td>
                                <td>
                                  <div className="company-variety-chips">
                                    {(farmer.varieties || []).map((variety) => (
                                      <span key={variety} className="company-variety-chip">{n(variety)}</span>
                                    ))}
                                  </div>
                                </td>
                                <td className="num">{formatNumber(farmer.acres)}</td>
                                <td>
                                  <PageLink
                                    className="catalogue-records-link"
                                    href={`/companies/${encodeURIComponent(companyKey)}/farmers/${encodeURIComponent(farmer.id)}`}
                                    onNavigate={onNavigate}
                                  >
                                    {t("Company records")} <span aria-hidden="true">→</span>
                                  </PageLink>
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="catalogue-muted">{t("No farmers are cultivating {company} yet.", { company: n(companyName) })}</p>
                )}
              </section>
        </>
      )}
    </section>
  );
}
