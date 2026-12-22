import React from "react";
import { PageLink } from "../shared/components.jsx";
import { RecordBookButton } from "../shared/RecordBookButton.jsx";
import { formatCurrency } from "../shared/formatters.js";
import { useLanguage } from "../shared/i18n.jsx";
import "./company-book.css";

// Groups the farmer's plantings by company: each company with its varieties and acres.
function groupByCompany(plantings) {
  const groups = new Map();
  for (const row of plantings || []) {
    const key = String(row.company_name || "").trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name: row.company_name, varieties: [], acres: 0 });
    const group = groups.get(key);
    if (!group.varieties.includes(row.variety)) group.varieties.push(row.variety);
    group.acres += Number(row.acres || 0);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// The top of a farmer's records: every company and variety, and the company buttons.
// companyKey marks the company whose records are open; null means all companies.
export function FarmerCompanyOverview({ farmer, plantings, scopedPlantings = null, summary, companyKey = null, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const money = (value) => formatCurrency(value, lang);
  // Tabs list every company; on a company page the totals and varieties cover that company only.
  const groups = groupByCompany(plantings);
  const shown = scopedPlantings ? groupByCompany(scopedPlantings) : groups;
  const totalAcres = shown.reduce((total, group) => total + group.acres, 0);
  const formatAcres = (value) =>
    Number(value).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });
  const companyHref = (key) => `/companies/${encodeURIComponent(key)}/farmers/${encodeURIComponent(farmer.id)}`;
  const allHref = `/farmers/${encodeURIComponent(farmer.id)}/records`;

  return (
    <section className="farmer-company-overview panel-card" aria-labelledby="farmer-company-heading">
      <div className="farmer-company-overview-head">
        <div className="farmer-company-identity">
          <h2 id="farmer-company-heading">{n(farmer.farmer_name)}</h2>
          <dl className="farmer-company-details">
            <div><dt>{t("Farmer ID")}</dt><dd>{farmer.farmer_id}</dd></div>
            <div><dt>{t("Village")}</dt><dd>{n(farmer.village)}</dd></div>
            <div><dt>{t("Phone")}</dt><dd>{farmer.phone_number || "-"}</dd></div>
          </dl>
        </div>
        <dl className="farmer-company-totals">
          {!companyKey && <div><dt>{t("Companies")}</dt><dd>{shown.length}</dd></div>}
          <div><dt>{t("Acres")}</dt><dd>{formatAcres(totalAcres)}</dd></div>
          <div><dt>{t("Money taken")}</dt><dd>{money(summary.loan_principal)}</dd></div>
          <div><dt>{summary.remaining_due < 0 ? t("Farmer credit") : t("Amount due today")}</dt><dd>{money(Math.abs(summary.remaining_due))}</dd></div>
        </dl>
      </div>

      <nav className="farmer-company-tabs" aria-label={t("Companies")}>
        <PageLink className={`farmer-company-tab${companyKey ? "" : " is-active"}`} href={allHref} onNavigate={onNavigate}>
          {t("All companies")}
        </PageLink>
        {groups.map((group) => (
          <PageLink
            key={group.key}
            className={`farmer-company-tab${companyKey === group.key ? " is-active" : ""}`}
            href={companyHref(group.key)}
            onNavigate={onNavigate}
          >
            {n(group.name)}
          </PageLink>
        ))}
      </nav>

      {companyKey && <p className="catalogue-muted">{t("Money is shared by every company, so it is included here too.")}</p>}
      {!shown.length && <p className="catalogue-muted">{t("No seeds planted yet.")}</p>}
      {/* All companies: one row per company. A company page already names the company in its tab, so it lists only the varieties. */}
      {!companyKey && shown.length > 0 && (
        <div className="catalogue-table-wrap">
          <table className="catalogue-table">
            <thead>
              <tr>
                <th scope="col">{t("Company")}</th>
                <th scope="col">{t("Varieties")}</th>
                <th scope="col" className="num">{t("Acres")}</th>
                <th scope="col">{t("Company records")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((group) => (
                <tr key={group.key}>
                  <td><strong>{n(group.name)}</strong></td>
                  <td>
                    <div className="company-variety-chips">
                      {group.varieties.map((variety) => (
                        <span key={variety} className="company-variety-chip">{n(variety)}</span>
                      ))}
                    </div>
                  </td>
                  <td className="num">{formatAcres(group.acres)}</td>
                  <td>
                    <RecordBookButton compact label={t("Open record book")} onOpen={() => onNavigate(companyHref(group.key))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {companyKey && shown.length > 0 && (
        <div className="company-variety-chips">
          {shown[0].varieties.map((variety) => (
            <span key={variety} className="company-variety-chip">{n(variety)}</span>
          ))}
        </div>
      )}
    </section>
  );
}
