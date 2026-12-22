import React, { useEffect, useState } from "react";
import { requestJson } from "../shared/api.js";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { formatCurrency, formatRecordDate } from "../shared/formatters.js";
import { PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./money-redesign.css";

export function MoneyOverview({ token, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const money = (value) => formatCurrency(value, lang);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  // One view at a time: the farmer amounts open first, the loan log is the second tab.
  const [view, setView] = useState("amounts");
  const showAmounts = view === "amounts";
  const showLogs = view === "logs";
  const [groupBy, setGroupBy] = useState("none");
  const [sortBy, setSortBy] = useState("name");

  useEffect(() => {
    let active = true;
    requestJson("/api/books/money", { headers: { Authorization: "Bearer " + token } })
      .then((result) => {
        if (active) setOverview(result);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (error) {
    return <p className="records-cost-hint" role="alert">{t(error)}</p>;
  }
  if (!overview) return <SkeletonLines lines={6} label={t("Loading money overview…")} />;

  const { totals, loans, farmers = [], today, next_month: nextMonth } = overview;
  const groups = [];
  for (const loan of loans) {
    const last = groups[groups.length - 1];
    if (last && last.date === loan.loan_given_on) {
      last.loans.push(loan);
    } else {
      groups.push({ date: loan.loan_given_on, loans: [loan] });
    }
  }
  const sortRows = (rows) => {
    const byText = (first, second, field) => String(first[field] || "").localeCompare(String(second[field] || ""), undefined, { sensitivity: "base" });
    const sorters = {
      name: (first, second) => byText(first, second, "farmer_name"),
      village: (first, second) => byText(first, second, "village") || byText(first, second, "farmer_name"),
      total: (first, second) => second.total - first.total,
      principal: (first, second) => second.principal - first.principal,
      interest: (first, second) => second.interest - first.interest,
    };
    return [...rows].sort(sorters[sortBy]);
  };
  const sumRows = (rows) =>
    rows.reduce(
      (sum, row) => ({ principal: sum.principal + row.principal, interest: sum.interest + row.interest, total: sum.total + row.total }),
      { principal: 0, interest: 0, total: 0 },
    );
  const sortedFarmers = sortRows(farmers);
  const amountGroups = groupBy === "village"
    ? Array.from(
        sortedFarmers.reduce((map, row) => {
          const key = String(row.village || "").toLowerCase();
          if (!map.has(key)) map.set(key, { key, label: row.village || "-", rows: [] });
          map.get(key).rows.push(row);
          return map;
        }, new Map()).values(),
      )
        .sort((first, second) => String(first.label).localeCompare(String(second.label)))
        .map((group) => ({ ...group, totals: sumRows(group.rows) }))
    : [{ key: "all", label: "", rows: sortedFarmers, totals: sumRows(sortedFarmers) }];
  const enteredAt = (value) =>
    new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="section-analysis money-overview" aria-label={t("Analysis")}>
      <div className="section-analysis-head">
        <h2>{t("Analysis")}</h2>
        <p>
          {t("Money is one book for every company, so it is not split by company.")}{" "}
          {t("Interest is counted at each loan's monthly rate, to today and to the same day next month.")}
        </p>
      </div>
      <div className="section-analysis-cards money-overview-cards money-stats">
        <div className="section-analysis-card money-stat">
          <small>{t("Total principal")}</small>
          <strong>{money(totals.principal_given)}</strong>
          <span>{loans.length} {loans.length === 1 ? t("loan") : t("loans")} · {t("given")}</span>
        </div>
        <div className="section-analysis-card money-stat money-stat-featured">
          <small>{t("Principal outstanding")}</small>
          <strong>{money(totals.principal_outstanding)}</strong>
          <span>{t("After repayments: {amount}", { amount: money(totals.repaid) })}</span>
          <i className="money-progress" aria-hidden="true" style={{ "--w": `${totals.principal_given > 0 ? Math.min(100, (totals.repaid / totals.principal_given) * 100) : 0}%` }} />
        </div>
        <div className="section-analysis-card money-stat">
          <small>{t("Interest earned till today")}</small>
          <strong>{money(totals.interest_to_today)}</strong>
          <span>{formatRecordDate(today)}</span>
        </div>
        <div className="section-analysis-card money-stat">
          <small>{t("Interest earned till next month")}</small>
          <strong>{money(totals.interest_next_month)}</strong>
          <span>{formatRecordDate(nextMonth)}</span>
        </div>
      </div>

      <div className="money-tabs" role="tablist" aria-label={t("Analysis")}>
        <button type="button" role="tab" id="money-tab-amounts" aria-selected={showAmounts} aria-controls="money-panel" className={`money-tab${showAmounts ? " is-active" : ""}`} onClick={() => setView("amounts")}>
          {t("Amount list")}
        </button>
        <button type="button" role="tab" id="money-tab-logs" aria-selected={showLogs} aria-controls="money-panel" className={`money-tab${showLogs ? " is-active" : ""}`} onClick={() => setView("logs")}>
          {t("Loan log")}
        </button>
      </div>
      <div id="money-panel" role="tabpanel" className="money-panel" aria-labelledby={showLogs ? "money-tab-logs" : "money-tab-amounts"}>

      {showAmounts && (
        <section className="money-amount-list" aria-labelledby="money-amount-list-heading">
          <div className="money-log-heading">
            <h3 id="money-amount-list-heading">{t("Amount list")}</h3>
            <p>{t("Per farmer: principal given, interest till today, and total amount (principal + interest − repayments).")}</p>
          </div>
          <div className="money-amount-controls">
            <select className="directory-select" aria-label={t("Group by")} value={groupBy} onChange={(event) => setGroupBy(event.target.value)}>
              <option value="none">{t("No grouping")}</option>
              <option value="village">{t("Group by village")}</option>
            </select>
            <select className="directory-select" aria-label={t("Sort by")} value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="name">{t("Sort by name")}</option>
              <option value="village">{t("Sort by village")}</option>
              <option value="total">{t("Sort by total amount (high to low)")}</option>
              <option value="principal">{t("Sort by principal (high to low)")}</option>
              <option value="interest">{t("Sort by interest (high to low)")}</option>
            </select>
          </div>
          {farmers.length === 0 ? (
            <p className="records-cost-hint">{t("No money entries yet.")}</p>
          ) : (
            amountGroups.map((group) => (
              <div className="catalogue-table-wrap" key={group.key}>
                {groupBy === "village" && (
                  <div className="money-log-group-head">
                    <strong>{n(group.label)}</strong>
                    <span>{group.rows.length} {group.rows.length === 1 ? t("farmer") : t("farmers")}</span>
                  </div>
                )}
                <table className="catalogue-table money-log-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("Farmer")}</th>
                      <th scope="col">{t("Village")}</th>
                      <th scope="col" className="num">{t("Total principal")}</th>
                      <th scope="col" className="num">{t("Total interest")}</th>
                      <th scope="col" className="num">{t("Total amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((row) => {
                      // Bars compare farmers: each bar is measured against the largest total in this group.
                      const largest = Math.max(0, ...group.rows.map((item) => item.total));
                      return (
                      <tr
                        key={row.farmer_uuid}
                        className="money-row-link"
                        onClick={(event) => {
                          if (event.target.closest("a")) return;
                          onNavigate(`/farmers/${encodeURIComponent(row.farmer_uuid)}/records`);
                        }}
                      >
                        <td>
                          <PageLink href={`/farmers/${encodeURIComponent(row.farmer_uuid)}/records`} onNavigate={onNavigate}>
                            <strong>{n(row.farmer_name)}</strong>
                          </PageLink>
                          <span className="table-subtext"> {row.farmer_id}</span>
                        </td>
                        <td>{n(row.village)}</td>
                        <td className="num">{money(row.principal)}</td>
                        <td className="num">{money(row.interest)}</td>
                        <td className="num money-total-cell">
                          {money(row.total)}
                          <i className="money-share" aria-hidden="true" style={{ "--w": `${largest > 0 ? Math.max(0, Math.min(100, (row.total / largest) * 100)) : 0}%` }} />
                        </td>
                      </tr>
                      );
                    })}
                    <tr className="section-analysis-total">
                      <th scope="row">{groupBy === "village" ? t("Village total") : t("Total")}</th>
                      <td />
                      <td className="num">{money(group.totals.principal)}</td>
                      <td className="num">{money(group.totals.interest)}</td>
                      <td className="num">{money(group.totals.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))
          )}
        </section>
      )}

      {showLogs && (
        <>
      <div className="money-log-heading">
        <h3>{t("Loan log")}</h3>
        <p>{t("Grouped by the date each loan was given. Entered on is when the entry was saved.")}</p>
      </div>
      {groups.length === 0 && <p className="records-cost-hint">{t("No money entries yet.")}</p>}
      {groups.map((group) => (
        <section className="money-log-group" key={group.date}>
          <div className="money-log-group-head">
            <strong>{formatRecordDate(group.date)}</strong>
            <span>
              {group.loans.length} {group.loans.length === 1 ? t("loan") : t("loans")}
            </span>
          </div>
          <div className="catalogue-table-wrap">
            <table className="catalogue-table money-log-table">
              <thead>
                <tr>
                  <th scope="col">{t("Entered on")}</th>
                  <th scope="col">{t("Farmer")}</th>
                  <th scope="col">{t("Village")}</th>
                  <th scope="col" className="num">{t("Loan amount")}</th>
                  <th scope="col" className="num">{t("Rate / month")}</th>
                  <th scope="col" className="num">{t("Interest till today")}</th>
                  <th scope="col" className="num">{t("Interest till next month")}</th>
                </tr>
              </thead>
              <tbody>
                {group.loans.map((loan) => (
                  <tr key={loan.id}>
                    <td>{enteredAt(loan.entered_at)}</td>
                    <td>
                      <PageLink href={`/records/money/${encodeURIComponent(loan.farmer_uuid)}`} onNavigate={onNavigate}>
                        <strong>{n(loan.farmer_name)}</strong>
                      </PageLink>
                      <span className="table-subtext"> {loan.farmer_id}</span>
                    </td>
                    <td>{n(loan.village)}</td>
                    <td className="num">{money(loan.amount)}</td>
                    <td className="num">{loan.interest_rate}%</td>
                    <td className="num">{money(loan.interest_to_today)}</td>
                    <td className="num">{money(loan.interest_next_month)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="section-analysis-total">
                  <th scope="row">{t("Total")}</th>
                  <td />
                  <td />
                  <td className="num">{money(group.loans.reduce((sum, loan) => sum + loan.amount, 0))}</td>
                  <td />
                  <td className="num">{money(group.loans.reduce((sum, loan) => sum + loan.interest_to_today, 0))}</td>
                  <td className="num">{money(group.loans.reduce((sum, loan) => sum + loan.interest_next_month, 0))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}
        </>
      )}
      </div>
    </section>
  );
}
