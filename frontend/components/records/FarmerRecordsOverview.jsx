import React, { useEffect, useState } from "react";
import { FarmerCompanyOverview } from "./FarmerCompanyOverview.jsx";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { formatCurrency, formatHours, formatRecordDate } from "../shared/formatters.js";
import { Message, PageLink } from "../shared/components.jsx";
import { RecordBookButton } from "../shared/RecordBookButton.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import { recordSections } from "./RecordsPage.jsx";
import "./records.css";
import "./company-book.css";
import "../shared/book.css";
import "./settlement.css";

const debitLabels = { loan: "Loan", repayment: "Repayment" };
const otherLabels = { yield: "Yield credit", misc: "Other" };
const MONEY_KINDS = ["loan", "repayment", "misc"];

function Section({ title, count, sectionKey, companyKey = null, onNavigate, farmerId, children, empty, totals }) {
  const { t } = useLanguage();
  return (
    <section className="panel-card farmer-overview-section">
      <div className="records-ledger-heading">
        <div>
          <h2>{title}</h2>
          <span className="records-count">
            {count} {count === 1 ? t("entry") : t("entries")}
          </span>
        </div>
        <RecordBookButton
          compact
          label={t("Open record book")}
          onOpen={() => onNavigate(`/records/${sectionKey}/${encodeURIComponent(farmerId)}${companyKey ? `?company=${encodeURIComponent(companyKey)}` : ""}`)}
        />
      </div>
      {count ? (
        <div className="table-scroll records-table-scroll">
          <table className="farmers-table records-table">
            {children}
            {totals && (
              <tfoot>
                <tr className="section-analysis-total">
                  {totals.map((cell, index) => (
                    index === 0
                      ? <th key="label" scope="row">{cell}</th>
                      : <td key={index} className={cell ? "records-amount-cell" : undefined}>{cell}</td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <div className="records-empty">{empty}</div>
      )}
    </section>
  );
}

export function FarmerRecordsOverview({ token, farmerId, onSignOut, onNavigate, companyKey = null, companyName = "" }) {
  const { t, lang, n } = useLanguage();
  const money = (value) => formatCurrency(value, lang);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setMessage(null);
      try {
        const result = await requestJson(`/api/records/${encodeURIComponent(farmerId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active) setData(result);
      } catch (error) {
        if (!active) return;
        if (error.status === 401) {
          onSignOut();
          return;
        }
        setMessage({ type: "error", text: error.message });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [farmerId, token]);

  const backLink = companyKey ? (
    <PageLink
      className="records-back-pill"
      href={`/companies/${encodeURIComponent(companyKey)}/book/farmers`}
      onNavigate={onNavigate}
    >
      ← {n(companyName || companyKey)} · {t("Farmers")}
    </PageLink>
  ) : (
    <PageLink className="records-back-pill" href="/farmers" onNavigate={onNavigate}>
      ← {t("Farmers")}
    </PageLink>
  );

  if (loading) {
    return (
      <section className="farmer-overview">
        {backLink}
        <SkeletonLines lines={8} label={t("Loading all records…")} />
      </section>
    );
  }
  if (!data) {
    return (
      <section className="farmer-overview">
        {backLink}
        <Message message={message || { type: "error", text: t("Farmer not found.") }} />
      </section>
    );
  }

  const { farmer, summary, transactions: allTransactions = [] } = data;
  const transactions = companyKey
    ? allTransactions.filter((item) => MONEY_KINDS.includes(item.record_type) || item.company_key === companyKey)
    : allTransactions;
  const companyTabs = [...new Map(data.plantings
    .map((row) => String(row.company_name || "").trim())
    .filter(Boolean)
    .map((name) => [name.toLowerCase(), { key: name.toLowerCase(), name }])).values()]
    .sort((first, second) => first.name.localeCompare(second.name));
  const plantings = companyKey
    ? data.plantings.filter((row) => (row.company_name || "").trim().toLowerCase() === companyKey)
    : data.plantings;
  const byKind = (types) => transactions.filter((item) => types.includes(item.record_type));
  const sum = (items) => items.reduce((total, item) => total + Number(item.amount || 0), 0);
  const money_ = byKind(["loan", "repayment"]);
  const fertilizer = byKind(["fertilizer"]);
  const labour = byKind(["labour", "misc"]);
  const harvesting = byKind(["harvesting"]);
  const other = byKind(["yield"]);
  const section = (key) => recordSections.find((item) => item.key === key);
  const common = { farmerId: farmer.id, onNavigate };
  const companyCell = (item) => (item.company_name ? n(item.company_name) : t("Mixed"));

  return (
    <section className="farmer-overview">
      {backLink}
      <FarmerCompanyOverview
        farmer={farmer}
        plantings={data.plantings}
        scopedPlantings={companyKey ? plantings : null}
        summary={summary}
        companyKey={companyKey}
        onNavigate={onNavigate}
      />
      {/* An open book: the settlement on the left page, every ledger on the right page. */}
      <div className={`book-spread book-spread-wide${message ? "" : " is-single"}`} key={farmer.id}>
      {/* The left page only carries a notification, so it is hidden when there is none. */}
      {message && (
      <aside className="book-page book-page-left">
      <Message message={message} />
      </aside>
      )}

      <div className="book-page book-page-right">
      <Section
        title={t(section("money").title)}
        count={money_.length}
        companyKey={companyKey}
        sectionKey="money"
        totals={[
          t("Total"),
          "",
          "",
          money(money_.filter((item) => item.record_type === "loan").reduce((total, item) => total + Number(item.interest_amount || 0), 0)),
          money(money_.filter((item) => item.record_type === "loan").reduce((total, item) => total + Number(item.amount || 0), 0)),
          money(money_.filter((item) => item.record_type === "repayment").reduce((total, item) => total + Number(item.amount || 0), 0)),
        ]}
        empty={t("No money entries yet.")}
        {...common}
      >
        <thead>
          <tr><th>{t("Date")}</th><th>{t("Transaction")}</th><th>{t("Interest / month")}</th><th>{t("Interest")}</th><th>{t("Debit")}</th><th>{t("Credit")}</th></tr>
        </thead>
        <tbody>
          {money_.map((item) => {
            const credit = item.record_type === "repayment";
            return (
              <tr key={item.id}>
                <td>{formatRecordDate(item.recorded_on)}</td>
                <td><span className={`records-type-badge type-${item.record_type}`}>{t(debitLabels[item.record_type])}</span></td>
                <td>{item.record_type === "loan" ? `${Number(item.interest_rate)}%` : "-"}</td>
                <td className="records-amount-cell is-debit">{item.record_type === "loan" ? money(item.interest_amount || 0) : "-"}</td>
                <td className="records-amount-cell is-debit">{credit ? "-" : money(item.amount)}</td>
                <td className="records-amount-cell is-credit">{credit ? money(item.amount) : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </Section>

      <Section
        title={t(section("fertilizer").title)}
        count={fertilizer.length}
        companyKey={companyKey}
        sectionKey="fertilizer"
        totals={[t("Total"), "", "", "", "", money(sum(fertilizer)), ""]}
        empty={t("No fertilizer given yet.")}
        {...common}
      >
        <thead>
          <tr><th>{t("Date")}</th><th>{t("Fertilizer")}</th><th>{t("Company")}</th><th>{t("Pack")}</th><th>{t("Qty")}</th><th>{t("Cost")}</th><th>{t("Added by")}</th></tr>
        </thead>
        <tbody>
          {fertilizer.map((item) => (
            <tr key={item.id}>
              <td>{formatRecordDate(item.recorded_on)}</td>
              <td>{n(item.fertilizer_name) || "-"}</td>
              <td>{item.company_name ? n(item.company_name) : t("Common stock")}</td>
              <td>{item.package_size || "-"}</td>
              <td>{Number(item.quantity)}</td>
              <td className="records-amount-cell is-debit">{money(item.amount)}</td>
              <td>{item.added_by || "-"}</td>
            </tr>
          ))}
        </tbody>
      </Section>

      <Section
        title={t(section("labour").title)}
        count={labour.length}
        companyKey={companyKey}
        sectionKey="labour"
        totals={[t("Total"), "", "", "", "", money(sum(labour))]}
        empty={t("No labour bills yet.")}
        {...common}
      >
        <thead><tr><th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Company")}</th><th>{t("Labourers")}</th><th>{t("Wage / hour")}</th><th>{t("Amount")}</th></tr></thead>
        <tbody>
          {labour.map((item) => (
            <tr key={item.id}>
              <td>{formatRecordDate(item.recorded_on)}</td>
              <td>
                {item.record_type === "misc"
                  ? item.details || t("Other")
                  : `${item.details || t("Labour")}${item.variety_name ? ` · ${n(item.variety_name)}` : ""}`}
              </td>
              <td>{companyCell(item)}</td>
              <td>{item.record_type === "labour" && item.quantity ? Number(item.quantity) : "-"}</td>
              <td>{item.record_type === "labour" && item.rate_per_unit ? money(item.rate_per_unit) : "-"}</td>
              <td className="records-amount-cell is-debit">{money(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </Section>

      <Section
        title={t(section("harvesting").title)}
        count={harvesting.length}
        companyKey={companyKey}
        sectionKey="harvesting"
        totals={[t("Total"), "", "", "", "", "", money(sum(harvesting))]}
        empty={t("No harvesting bills yet.")}
        {...common}
      >
        <thead><tr><th>{t("Date")}</th><th>{t("Company")}</th><th>{t("Harvester")}</th><th>{t("Work")}</th><th>{t("Time")}</th><th>{t("Wage / hour")}</th><th>{t("Amount")}</th></tr></thead>
        <tbody>
          {harvesting.map((item) => (
            <tr key={item.id}>
              <td>{formatRecordDate(item.recorded_on)}</td>
              <td>{companyCell(item)}</td>
              <td>{n(item.worker_name) || "-"}</td>
              <td>{item.details || t("Harvesting")}</td>
              <td>{item.quantity ? formatHours(item.quantity) : "-"}</td>
              <td>{item.rate_per_unit ? money(item.rate_per_unit) : "-"}</td>
              <td className="records-amount-cell is-debit">{money(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </Section>

      <Section
        title={t(section("yield").title)}
        count={other.length}
        companyKey={companyKey}
        sectionKey="yield"
        totals={[t("Total"), "", "", "", money(sum(other))]}
        empty={t("No yield or other entries yet.")}
        {...common}
      >
        <thead>
          <tr><th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Company")}</th><th>{t("Qty × rate")}</th><th>{t("Amount")}</th></tr>
        </thead>
        <tbody>
          {other.map((item) => (
            <tr key={item.id}>
              <td>{formatRecordDate(item.recorded_on)}</td>
              <td>{t(otherLabels[item.record_type])}</td>
              <td>{companyCell(item)}</td>
              <td>{item.record_type === "yield" ? `${Number(item.quantity)} × ${money(item.rate_per_unit)}` : "-"}</td>
              <td className={`records-amount-cell ${item.record_type === "yield" ? "is-credit" : "is-debit"}`}>{money(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </Section>
      </div>
      </div>

      <SettlementSummary
        summary={summary}
        money={money}
        companyKey={companyKey}
        companyName={companyName || companyKey}
        transactions={transactions}
        companyTabs={companyTabs}
        farmerId={farmer.id}
        onNavigate={onNavigate}
      />
    </section>
  );
}

function SettlementSummary({ summary, money, companyKey, companyName, transactions = [], companyTabs = [], farmerId, onNavigate }) {
  const { t, n } = useLanguage();
  const scoped = Boolean(companyKey);
  const costTypes = { fertilizer: t("Fertilizer"), labour: t("Labour"), harvesting: t("Harvesting bills") };
  const byCompany = new Map();
  for (const item of transactions) {
    if (!["fertilizer", "labour", "harvesting", "yield"].includes(item.record_type)) continue;
    const name = String(item.company_name || "").trim();
    const key = name.toLowerCase();
    if (!byCompany.has(key)) byCompany.set(key, { key, name, fertilizer: 0, labour: 0, harvesting: 0, yield: 0 });
    byCompany.get(key)[item.record_type] += Number(item.amount || 0);
  }
  const companies = [...byCompany.values()].sort((first, second) => first.name.localeCompare(second.name));
  const shared = t("Shared by all companies");
  const investments = [
    { label: t("Money given"), company: shared, amount: Number(summary.loan_principal || 0) },
    { label: t("Interest"), company: shared, amount: Number(summary.interest || 0) },
  ];
  for (const group of companies) {
    for (const type of ["fertilizer", "labour", "harvesting"]) {
      if (group[type] > 0) {
        investments.push({ label: costTypes[type], company: group.name ? n(group.name) : t(type === "fertilizer" ? "Common stock" : "Mixed"), amount: group[type] });
      }
    }
  }
  investments.push({ label: t("Other costs"), company: shared, amount: Number(summary.misc_cost || 0) });
  const totalInvestments = investments.reduce((total, line) => total + line.amount, 0);
  const repayments = Number(summary.repayments || 0);
  const netInvestments = totalInvestments - repayments;
  const yieldLines = companies
    .filter((group) => group.yield > 0)
    .map((group) => ({ label: t("Yield credit"), company: n(group.name), amount: group.yield }));
  const yieldCredit = yieldLines.reduce((total, line) => total + line.amount, 0);
  const remaining = Number((netInvestments - yieldCredit).toFixed(2));
  const allHref = `/farmers/${encodeURIComponent(farmerId)}/records`;
  const heading = scoped ? n(companyTabs.find((tab) => tab.key === companyKey)?.name || companyName) : t("All companies");
  return (
    <section className="settlement-summary panel-card" aria-labelledby="settlement-summary-heading">
      <header className="settlement-summary-head">
        <div className="settlement-summary-title">
          <div>
            <span className="employees-section-kicker">{t("Settlement summary")}</span>
            <h2 id="settlement-summary-heading">{heading}</h2>
          </div>
          <nav className="farmer-company-tabs settlement-tabs" aria-label={t("Companies")}>
            <PageLink className={`farmer-company-tab${scoped ? "" : " is-active"}`} href={allHref} onNavigate={onNavigate}>
              {t("All companies")}
            </PageLink>
            {companyTabs.map((tab) => (
              <PageLink
                key={tab.key}
                className={`farmer-company-tab${companyKey === tab.key ? " is-active" : ""}`}
                href={`/companies/${encodeURIComponent(tab.key)}/farmers/${encodeURIComponent(farmerId)}`}
                onNavigate={onNavigate}
              >
                {n(tab.name)}
              </PageLink>
            ))}
          </nav>
        </div>
        {scoped && <p className="settlement-scope-note">{t("Money is shared by every company, so it is included here too.")}</p>}
      </header>

      <div className="settlement-stats">
        <div className="settlement-stat">
          <small>{t("Net investments")}</small>
          <strong>{money(netInvestments)}</strong>
        </div>
        <div className="settlement-stat">
          <small>{t("Yield amount")}</small>
          <strong className="is-credit">{money(yieldCredit)}</strong>
        </div>
        <div className={`settlement-result ${remaining < 0 ? "is-credit" : "is-due"}`}>
          <small>{remaining < 0 ? t("Farmer credit") : t("Amount due today")}</small>
          <strong>{money(Math.abs(remaining))}</strong>
          <p>{t("Net investments minus yield amount")}</p>
        </div>
      </div>

      <div className="settlement-grid">
        <div className="settlement-column">
          <h3>{t("Investments")}</h3>
          <table className="settlement-table">
            <thead>
              <tr><th scope="col">{t("Item")}</th><th scope="col">{t("Company")}</th><th scope="col" className="num">{t("Amount")}</th></tr>
            </thead>
            <tbody>
              {investments.map((line, index) => (
                <tr key={`${line.label}-${line.company}-${index}`}>
                  <td>{line.label}</td>
                  <td><span className="settlement-company">{line.company}</span></td>
                  <td className="num">{money(line.amount)}</td>
                </tr>
              ))}
              <tr className="settlement-subtotal">
                <th scope="row" colSpan={2}>{t("Total investments")}</th>
                <td className="num">{money(totalInvestments)}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={2}>{t("Less repayments")}</th>
                <td className="num">− {money(repayments)}</td>
              </tr>
              <tr className="settlement-subtotal">
                <th scope="row" colSpan={2}>{t("Net investments")}</th>
                <td className="num">{money(netInvestments)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="settlement-column">
          <h3>{t("Yield")}</h3>
          <table className="settlement-table">
            <thead>
              <tr><th scope="col">{t("Item")}</th><th scope="col">{t("Company")}</th><th scope="col" className="num">{t("Amount")}</th></tr>
            </thead>
            <tbody>
              {yieldLines.map((line, index) => (
                <tr key={`${line.label}-${line.company}-${index}`}>
                  <td>{line.label}</td>
                  <td><span className="settlement-company">{line.company}</span></td>
                  <td className="num is-credit">{money(line.amount)}</td>
                </tr>
              ))}
              <tr className="settlement-subtotal">
                <th scope="row" colSpan={2}>{t("Yield amount")}</th>
                <td className="num is-credit">{money(yieldCredit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
