import React from "react";
import { formatCurrency } from "../shared/formatters.js";
import { useLanguage } from "../shared/i18n.jsx";

// Analysis at the top of a record section: one row per company, or the shared money totals.
// analysis is the company analysis from /api/books/companies (null while loading).
export function SectionAnalysis({ sectionKey, analysis }) {
  const { t, lang, n } = useLanguage();
  const money = (value) => formatCurrency(value, lang);
  const formatNumber = (value) =>
    Number(value || 0).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });

  if (!analysis) return null;

  // Money has its own overview (MoneyOverview); this is for the company books only.
  if (sectionKey === "money") return null;

  const rows = analysis.companies.map((company) => {
    const book = company.books[sectionKey];
    return {
      key: company.company_key,
      name: company.company_name,
      farmers: company.farmers,
      acres: company.acres,
      entries: book.entries,
      quantity: book.quantity,
      amount: book.amount,
    };
  });
  const totals = rows.reduce(
    (sum, row) => ({
      entries: sum.entries + row.entries,
      amount: sum.amount + row.amount,
    }),
    { entries: 0, amount: 0 },
  );

  return (
    <section className="section-analysis" aria-label={t("Analysis")}>
      <div className="section-analysis-head">
        <h2>{t("Analysis")}</h2>
        <p>{t("Totals for each company in this section.")}</p>
      </div>
      <div className="section-analysis-cards">
        <div className="section-analysis-card">
          <small>{t("Total amount")}</small>
          <strong>{money(totals.amount)}</strong>
          <span>{totals.entries} {totals.entries === 1 ? t("entry") : t("entries")}</span>
        </div>
        <div className="section-analysis-card">
          <small>{t("Companies")}</small>
          <strong>{rows.length}</strong>
          <span>{t("in this section")}</span>
        </div>
      </div>
      <div className="catalogue-table-wrap">
        <table className="catalogue-table section-analysis-table">
          <thead>
            <tr>
              <th scope="col">{t("Company")}</th>
              <th scope="col" className="num">{t("Farmers")}</th>
              <th scope="col" className="num">{t("Acres")}</th>
              <th scope="col" className="num">{t("Entries")}</th>
              <th scope="col" className="num">{t("Quantity")}</th>
              <th scope="col" className="num">{t("Amount")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td><strong>{n(row.name)}</strong></td>
                <td className="num">{row.farmers}</td>
                <td className="num">{formatNumber(row.acres)}</td>
                <td className="num">{row.entries}</td>
                <td className="num">{formatNumber(row.quantity)}</td>
                <td className="num">{money(row.amount)}</td>
              </tr>
            ))}
            <tr className="section-analysis-total">
              <th scope="row">{t("Total")}</th>
              <td className="num" title={t("A farmer who grows two companies is counted under both.")} />
              <td className="num" />
              <td className="num">{totals.entries}</td>
              <td className="num" />
              <td className="num">{money(totals.amount)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
