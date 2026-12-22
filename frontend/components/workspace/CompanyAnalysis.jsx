import React, { useEffect, useState } from "react";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { formatCurrency } from "../shared/formatters.js";
import { PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./company-analysis.css";

// Dashboard analysis: each company's farmers, acres, its four books, and what is left after investments.
export function CompanyAnalysis({ token, onSignOut, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const money = (value) => formatCurrency(Number(value || 0), lang);
  const count = (value) => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  useEffect(() => {
    let active = true;
    requestJson("/api/books/companies", { headers: { Authorization: `Bearer ${token}` } })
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
  }, [token]);

  if (error) return <p className="records-cost-hint" role="alert">{t("Company analysis could not be loaded.")}</p>;
  if (!data) return <SkeletonLines lines={4} label={t("Loading company analysis…")} />;
  if (!data.companies.length) return null;

  const { totals, money: moneyTotals } = data;
  const companyHref = (key, book) =>
    `/companies/${encodeURIComponent(key)}${book ? `/book/${book}` : ""}`;

  return (
    <section className="company-analysis" aria-labelledby="company-analysis-heading">
      <div className="company-analysis-heading">
        <div>
          <span className="workspace-eyebrow">{t("Analysis")}</span>
          <h2 id="company-analysis-heading">{t("Company analysis")}</h2>
        </div>
      </div>

      <dl className="company-analysis-totals">
        <div><dt>{t("Farmers")}</dt><dd>{count(totals.farmers)}</dd></div>
        <div><dt>{t("Acres")}</dt><dd>{count(totals.acres)}</dd></div>
        <div><dt>{t("Investments")}</dt><dd>{money(totals.investments)}</dd></div>
        <div><dt>{t("Yield")}</dt><dd>{money(totals.yield_amount)}</dd></div>
        <div className={totals.net_after_investments < 0 ? "negative" : "positive"}>
          <dt>{t("Left after investments")}</dt>
          <dd>{money(totals.net_after_investments)}</dd>
        </div>
      </dl>

      {moneyTotals && (
        <p className="company-analysis-money">
          {t("Money book (all companies)")}: {t("Loans")} {money(moneyTotals.loan.amount)} · {t("Repayments")} {money(moneyTotals.repayment.amount)} · {t("Other")} {money(moneyTotals.misc.amount)}
        </p>
      )}

      <div className="catalogue-table-wrap">
        <table className="catalogue-table company-analysis-table">
          <thead>
            <tr>
              <th scope="col">{t("Company")}</th>
              <th scope="col" className="num">{t("Farmers")}</th>
              <th scope="col" className="num">{t("Acres")}</th>
              <th scope="col" className="num">{t("Fertilizer")}</th>
              <th scope="col" className="num">{t("Labour")}</th>
              <th scope="col" className="num">{t("Harvesting")}</th>
              <th scope="col" className="num">{t("Investments")}</th>
              <th scope="col" className="num">{t("Yield")}</th>
              <th scope="col" className="num">{t("Left after investments")}</th>
            </tr>
          </thead>
          <tbody>
            {data.companies.map((company) => (
              <tr key={company.company_key}>
                <td>
                  <PageLink className="catalogue-records-link" href={companyHref(company.company_key)} onNavigate={onNavigate}>
                    {n(company.company_name)}
                  </PageLink>
                  <span className="company-analysis-books">
                    {[["fertilizer", t("Fertilizer")], ["labour", t("Labour")], ["harvesting", t("Harvesting")], ["yield", t("Yield")]].map(([book, label]) => (
                      <PageLink key={book} href={companyHref(company.company_key, book)} onNavigate={onNavigate}>
                        {label}
                      </PageLink>
                    ))}
                  </span>
                </td>
                <td className="num">{count(company.farmers)}</td>
                <td className="num">{count(company.acres)}</td>
                <td className="num">{money(company.books.fertilizer.amount)}</td>
                <td className="num">{money(company.books.labour.amount)}</td>
                <td className="num">{money(company.books.harvesting.amount)}</td>
                <td className="num">{money(company.investments)}</td>
                <td className="num">{money(company.yield_amount)}</td>
                <td className={`num ${company.net_after_investments < 0 ? "negative" : "positive"}`}>
                  {money(company.net_after_investments)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
