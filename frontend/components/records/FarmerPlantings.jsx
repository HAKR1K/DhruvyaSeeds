import React from "react";
import { PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./farmer-plantings.css";

// The company, variety and acres this farmer is cultivating. Shown at the top of the farmer's records.
export function FarmerPlantings({ plantings, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const rows = plantings || [];
  const totalAcres = rows.reduce((sum, row) => sum + Number(row.acres), 0);
  const formatAcres = (value) =>
    Number(value).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });

  return (
    <section className="farmer-plantings" aria-labelledby="farmer-plantings-heading">
      <div className="farmer-plantings-heading">
        <h2 id="farmer-plantings-heading">{t("Seeds cultivated")}</h2>
        {rows.length > 0 && (
          <span className="farmer-plantings-total">
            {formatAcres(totalAcres)} {t("acres")}
          </span>
        )}
      </div>
      {rows.length ? (
        <div className="catalogue-table-wrap">
          <table className="catalogue-table">
            <thead>
              <tr>
                <th scope="col">{t("Company")}</th>
                <th scope="col">{t("Variety")}</th>
                <th scope="col" className="num">{t("Acres")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.paddy_variety_id}>
                  <td>
                    <PageLink href={`/companies/${encodeURIComponent(row.company_name.trim().toLowerCase())}`} onNavigate={onNavigate}>
                      {n(row.company_name)}
                    </PageLink>
                  </td>
                  <td>
                    {n(row.variety)}
                  </td>
                  <td className="num">{formatAcres(row.acres)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="catalogue-muted">{t("No seeds planted yet.")}</p>
      )}
    </section>
  );
}
