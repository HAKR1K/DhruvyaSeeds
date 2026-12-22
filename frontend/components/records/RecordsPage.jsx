import React, { useEffect, useRef, useState } from "react";
import { FarmerPlantings } from "./FarmerPlantings.jsx";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { readCachedResponse, requestJson, writeCachedResponse } from "../shared/api.js";
import { formatCurrency, formatHours, formatRecordDate } from "../shared/formatters.js";
import { Message, PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import { Pager, usePagination } from "../shared/Pager.jsx";
import { SectionAnalysis } from "./SectionAnalysis.jsx";
import { MoneyOverview } from "./MoneyOverview.jsx";
import { SectionLog } from "./SectionLog.jsx";
import "./records.css";
import "../farmers/farmers.css";

export const recordSections = [
  {
    key: "money",
    title: "Money records",
    description: "Loans, repayments and balances",
    icon: "money",
    types: ["loan", "repayment"],
  },
  {
    key: "fertilizer",
    title: "Fertilizer distribution",
    description: "Fertilizer distributed to farmers",
    icon: "fertilizer",
    types: ["fertilizer"],
  },
  {
    key: "labour",
    title: "Labour & other",
    description: "Labour bills and other entries",
    icon: "labour",
    types: ["labour", "misc"],
  },
  {
    key: "harvesting",
    title: "Harvesting bills",
    description: "Harvest work and charges",
    icon: "harvesting",
    types: ["harvesting"],
  },
  {
    key: "yield",
    title: "Yield",
    description: "Yield credits",
    icon: "other",
    types: ["yield"],
  },
];

const companyBookTypes = new Set(["labour", "harvesting", "yield", "fertilizer"]);

const recordTypeLabels = {
  loan: "Loan",
  repayment: "Repayment",
  fertilizer: "Fertilizer",
  labour: "Labour",
  harvesting: "Harvesting",
  yield: "Yield credit",
  misc: "Other",
};

function formatDuration(months, t) {
  let whole = Math.floor(months);
  let days = Math.round((months - whole) * 30);
  if (days === 30) {
    whole += 1;
    days = 0;
  }
  const parts = [];
  if (whole) parts.push(`${whole} ${whole === 1 ? t("month") : t("months")}`);
  if (days || !whole) parts.push(`${days} ${days === 1 ? t("day") : t("days")}`);
  return parts.join(" ");
}

function ledgerUrl(farmerUuid) {
  return `/api/records/${encodeURIComponent(farmerUuid)}`;
}

export function RecordsPage({ user, path, token, onSignOut, onNavigate }) {
  const { t, n } = useLanguage();
  const pathParts = path.split("/").filter(Boolean);
  const routeSection = recordSections.find(
    (section) => section.key === pathParts[1],
  );
  const sectionKey = routeSection?.key || "money";
  const activeSection = recordSections.find((section) => section.key === sectionKey);
  const sectionTitle = t(activeSection.title);
  const farmerPathPart = routeSection ? pathParts[2] : pathParts[1];
  const farmerUuid = farmerPathPart ? decodeURIComponent(farmerPathPart) : "";
  const [analysis, setAnalysis] = useState(null);
  const [recordData, setRecordData] = useState(() =>
    farmerPathPart ? readCachedResponse(ledgerUrl(decodeURIComponent(farmerPathPart))) || null : null,
  );
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [recordType, setRecordType] = useState("loan");
  const [selectedFertilizerId, setSelectedFertilizerId] = useState("");
  const [varieties, setVarieties] = useState([]);
  const [formCompany, setFormCompany] = useState("");
  const [entryCompanies, setEntryCompanies] = useState([]);
  const [entry, setEntry] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const dialogRef = useRef(null);
  const editing = entry?.id ? entry : null;
  const canEdit = user?.role === "organizer";
  const sectionTypes = activeSection?.types || [];
  const activeRecordType = sectionTypes.includes(recordType)
    ? recordType
    : sectionTypes[0] || "loan";
  const archivedItems = activeSection
    ? (recordData?.archived || []).filter((item) => activeSection.types.includes(item.record_type))
    : [];
  const visibleTransactions = activeSection
    ? (recordData?.transactions || []).filter((transaction) =>
        activeSection.types.includes(transaction.record_type),
      )
      .sort((first, second) =>
        (first.record_type === "repayment") - (second.record_type === "repayment"),
      )
    : [];

  const transactionPaging = usePagination(visibleTransactions, `${sectionKey}|${farmerUuid}`);

  useEffect(() => {
    if (message?.type !== "success") return undefined;
    const timer = setTimeout(() => setMessage(null), 15000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (entry && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [entry]);

  function openEntry(transaction) {
    setMessage(null);
    if (transaction.id) {
      setRecordType(transaction.record_type);
      if (transaction.fertilizer_id) setSelectedFertilizerId(transaction.fertilizer_id);
    }
    setEntry(transaction);
  }

  function stopSelecting() {
    setSelecting(false);
    setSelectedId("");
  }

  async function archiveAction(id, restore) {
    const isFertilizer = (recordData?.transactions || []).some((item) => item.id === id && item.record_type === "fertilizer");
    if (!restore && !window.confirm(isFertilizer
      ? t("Delete this entry? It moves to the archive and the fertilizer goes back into stock.")
      : t("Delete this entry? It moves to the archive and can be restored from there."))) return;
    setBusy(true);
    setMessage(null);
    try {
      const url = `/api/records/${encodeURIComponent(farmerUuid)}/transactions/${encodeURIComponent(id)}`;
      const result = await authenticatedRequest(restore ? `${url}/restore` : url, {
        method: restore ? "POST" : "DELETE",
      });
      await loadRecordData(farmerUuid);
      stopSelecting();
      setMessage({ type: "success", text: result.message });
    } catch (error) {
      if (error.status === 401) {
        onSignOut();
        return;
      }
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadEntryCompanies() {
      try {
        const isEmployee = user.role === "employee";
        const result = await requestJson(isEmployee ? "/api/access/me" : "/api/access/companies", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active) return;
        const list = isEmployee
          ? (result.companies || []).filter((item) => item.access === "edit").map((item) => ({ key: item.companyKey, name: item.companyName || item.companyKey }))
          : (result.companies || []).map((item) => ({ key: item.company_key, name: item.company_name }));
        setEntryCompanies(list);
      } catch {
        if (active) setEntryCompanies([]);
      }
    }
    loadEntryCompanies();
    return () => {
      active = false;
    };
  }, [user.role, token]);

  async function authenticatedRequest(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
  }

  async function loadRecordData(id) {
    const result = await authenticatedRequest(ledgerUrl(id));
    writeCachedResponse(ledgerUrl(id), result);
    setRecordData(result);
  }

  useEffect(() => {
    setSelecting(false);
    setSelectedId("");
    setEntry(null);
  }, [sectionKey]);

  useEffect(() => {
    if (farmerUuid) return undefined;
    let active = true;
    requestJson("/api/books/companies", { headers: { Authorization: "Bearer " + token } })
      .then((result) => {
        if (active) setAnalysis(result);
      })
      .catch(() => {
        if (active) setAnalysis(null);
      });
    return () => {
      active = false;
    };
  }, [farmerUuid, token]);

  useEffect(() => {
    let active = true;
    setMessage(null);
    if (!farmerUuid) {
      setRecordData(null);
      setLedgerLoading(false);
      return undefined;
    }
    const cached = readCachedResponse(ledgerUrl(farmerUuid));
    setRecordData(cached || null);
    async function loadLedger() {
      setLedgerLoading(!cached);
      try {
        const result = await authenticatedRequest(ledgerUrl(farmerUuid));
        writeCachedResponse(ledgerUrl(farmerUuid), result);
        if (active) setRecordData(result);
      } catch (error) {
        if (!active) return;
        if (error.status === 401) {
          onSignOut();
          return;
        }
        setMessage({ type: "error", text: error.message });
      } finally {
        if (active) setLedgerLoading(false);
      }
    }
    loadLedger();
    return () => {
      active = false;
    };
  }, [farmerUuid, token]);

  const plantedKeys = new Set((recordData?.plantings || []).map((row) => String(row.company_name || "").trim().toLowerCase()));
  const addCompanies = entryCompanies.filter((company) => plantedKeys.has(company.key));
  const soleCompany = user?.role === "employee" && addCompanies.length === 1 ? addCompanies[0].key : "";
  const varietyCompany = editing ? String(editing.company_key || "") : formCompany || soleCompany;
  const varietyOptions = varieties
    .filter((item) => varietyCompany && String(item.company_name || "").trim().toLowerCase() === varietyCompany)
    .map((item) => item.variety);
  if (editing?.variety_name && !varietyOptions.includes(editing.variety_name)) varietyOptions.unshift(editing.variety_name);

  useEffect(() => {
    let active = true;
    requestJson("/api/paddy-varieties", { headers: { Authorization: "Bearer " + token } })
      .then((result) => {
        if (active) setVarieties(result.varieties || []);
      })
      .catch(() => {
        if (active) setVarieties([]);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    setFormCompany(new URLSearchParams(window.location.search).get("company") || "");
  }, [entry]);

  async function handleSubmit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setMessage(null);
    const payload = {
      recordType: activeRecordType,
      recordedOn: String(form.get("recordedOn") || ""),
      details: String(form.get("details") || "").trim(),
    };
    if (!editing && form.get("companyKey")) {
      payload.companyKey = String(form.get("companyKey"));
    }
    if (!editing && !payload.companyKey && soleCompany && ["labour", "harvesting"].includes(activeRecordType)) {
      payload.companyKey = soleCompany;
    }
    if (["loan", "repayment", "misc"].includes(activeRecordType)) {
      payload.amount = form.get("amount");
    }
    if (activeRecordType === "loan") {
      payload.interestRate = form.get("interestRate");
      payload.interestUntil = form.get("interestUntil");
    }
    if (activeRecordType === "fertilizer") {
      payload.fertilizerId = selectedFertilizerId;
      payload.quantity = form.get("quantity");
    }
    if (activeRecordType === "labour") {
      payload.quantity = form.get("quantity");
      payload.ratePerUnit = form.get("ratePerUnit");
    }
    if (["labour", "harvesting"].includes(activeRecordType)) {
      payload.varietyName = String(form.get("varietyName") || "").trim();
    }
    if (activeRecordType === "yield") {
      payload.quantity = form.get("quantity");
      payload.ratePerUnit = form.get("ratePerUnit");
      payload.bagWeightKg = form.get("bagWeightKg");
    }
    if (activeRecordType === "harvesting") {
      payload.hours = form.get("hours");
      payload.minutes = form.get("minutes");
      payload.ratePerUnit = form.get("ratePerUnit");
      payload.workerName = String(form.get("workerName") || "").trim();
    }
    try {
      const base = `/api/records/${encodeURIComponent(farmerUuid)}/transactions`;
      const result = await authenticatedRequest(
        editing ? `${base}/${encodeURIComponent(editing.id)}` : base,
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      formElement.reset();
      await loadRecordData(farmerUuid);
      setEntry(null);
      stopSelecting();
      setMessage({ type: "success", text: result.message });
    } catch (error) {
      if (error.status === 401) {
        onSignOut();
        return;
      }
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  const numberCurrency = (value) => formatCurrency(value);
  const hourUnits = { hour: t("h"), minute: t("m") };
  const chosenFertilizer = recordData?.fertilizers.find(
    (fertilizer) => fertilizer.id === selectedFertilizerId,
  );
  if (!farmerUuid) {
    return (
      <section className="records-page records-directory-page">
        <div className="records-page-heading records-directory-heading">
          <div>
            <span className="records-eyebrow">{t("Farmer accounts")}</span>
            <h1>{sectionTitle}</h1>
            <p>{t("Select a farmer to view or add {section}.", { section: sectionTitle.toLowerCase() })}</p>
          </div>
        </div>
        <Message message={message} />
        {sectionKey === "money" ? (
          <MoneyOverview token={token} onNavigate={onNavigate} />
        ) : (
          <>
            <SectionAnalysis sectionKey={sectionKey} analysis={analysis} />
            <SectionLog sectionKey={sectionKey} token={token} onNavigate={onNavigate} />
          </>
        )}
      </section>
    );
  }

  const farmer = recordData?.farmer;
  const summary = recordData?.summary;
  const fertilizers = recordData?.fertilizers || [];
  const stockCompany = formCompany || soleCompany;
  const fertilizerChoices = fertilizers.filter((item) => !stockCompany || !item.company_key || item.company_key === stockCompany);
  const sectionPath = `/records/${activeSection.key}`;

  return (
    <section className="records-page">
      <PageLink className="records-back-pill" href={sectionPath} onNavigate={onNavigate}>
        ← {t("{section} farmers", { section: sectionTitle })}
      </PageLink>
      {farmer && (
        <header className="records-profile">
          <span className="records-profile-avatar" aria-hidden="true">
            {String(n(farmer.farmer_name) || "?").trim().charAt(0).toUpperCase()}
          </span>
          <div className="records-profile-main">
            <h1>{n(farmer.farmer_name)}</h1>
            <dl>
              <div><dt>{t("Farmer ID")}</dt><dd>{farmer.farmer_id}</dd></div>
              <div><dt>{t("Father name")}</dt><dd>{n(farmer.father_name) || "-"}</dd></div>
              <div><dt>{t("Village")}</dt><dd>{n(farmer.village)}</dd></div>
              <div><dt>{t("Phone")}</dt><dd>{farmer.phone_number || "-"}</dd></div>
            </dl>
          </div>
          {activeSection.key === "money" && summary && (
            <div className="records-profile-due">
              <small>{summary.remaining_due < 0 ? t("Farmer credit") : t("Amount due today")}</small>
              <strong>{numberCurrency(Math.abs(summary.remaining_due))}</strong>
            </div>
          )}
        </header>
      )}
      {farmer && recordData && <FarmerPlantings plantings={recordData.plantings} onNavigate={onNavigate} />}
      {!entry && <Message message={message} onClose={() => setMessage(null)} />}
      {ledgerLoading || !recordData || !summary ? (
        <SkeletonLines lines={6} label={t("Loading farmer ledger…")} />
      ) : (
        <>
          <div className="records-detail-stack">
            <section className="panel-card records-ledger-card">
              <div className="records-ledger-heading">
                <div>
                  <h2>{sectionTitle}</h2>
                </div>
                <div className="records-ledger-actions">
                  <span className="records-count">
                    {visibleTransactions.length} {visibleTransactions.length === 1 ? t("entry") : t("entries")}
                  </span>
                  {selecting ? (
                    <>
                      {selectedId && (
                        <button
                          type="button"
                          className="records-action is-update"
                          onClick={() => openEntry(visibleTransactions.find((item) => item.id === selectedId))}
                        >
                          {t("Update")}
                        </button>
                      )}
                      {selectedId && (
                        <button
                          type="button"
                          className="records-action is-delete"
                          disabled={busy}
                          onClick={() => archiveAction(selectedId, false)}
                        >
                          {t("Delete")}
                        </button>
                      )}
                      <button type="button" className="records-action" onClick={stopSelecting}>{t("Cancel")}</button>
                    </>
                  ) : (
                    <>
                      {canEdit && visibleTransactions.length > 0 && (
                        <button type="button" className="records-action" onClick={() => setSelecting(true)}>{t("Edit")}</button>
                      )}
                      <button type="button" className="records-action is-add" onClick={() => openEntry({})}>+ {t("Add entry")}</button>
                    </>
                  )}
                </div>
              </div>
              <div className="table-scroll records-table-scroll">
                  <table className={`farmers-table records-table records-table-${activeSection.key}${selecting ? " has-select" : ""}`}>
                    <thead>
                      {activeSection.key === "money" ? (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Transaction")}</th><th>{t("Rate")}</th><th>{t("Period")}</th><th className="records-money-column">{t("Interest")}</th><th className="records-money-column">{t("Debit")}</th><th className="records-money-column">{t("Credit")}</th><th>{t("Notes")}</th></tr>
                      ) : activeSection.key === "fertilizer" ? (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Fertilizer")}</th><th>{t("Pack")}</th><th>{t("Qty")}</th><th className="records-money-column">{t("Cost")}</th><th>{t("Added by")}</th><th>{t("Notes")}</th></tr>
                      ) : ["labour", "harvesting"].includes(activeSection.key) ? (
                        activeSection.key === "harvesting" ? (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Harvester")}</th><th>{t("Work")}</th><th>{t("Time")}</th><th>{t("Wage / hour")}</th><th className="records-money-column">{t("Amount")}</th></tr>
                      ) : activeSection.key === "labour" ? (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Labourers")}</th><th>{t("Wage / hour")}</th><th className="records-money-column">{t("Amount")}</th></tr>
                      ) : (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th className="records-money-column">{t("Amount")}</th><th>{t("Notes")}</th></tr>
                      )
                      ) : activeSection.key === "yield" ? (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("No. of bags")}</th><th>{t("Price per quintal")}</th><th className="records-money-column">{t("Amount")}</th><th>{t("Notes")}</th></tr>
                      ) : (
                        <tr>{selecting && <th className="records-select-column">{t("Select")}</th>}<th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Qty × rate")}</th><th className="records-money-column">{t("Debit")}</th><th className="records-money-column">{t("Credit")}</th><th>{t("Notes")}</th></tr>
                      )}
                    </thead>
                    <tbody>
                      {transactionPaging.pageItems.length ? transactionPaging.pageItems.map((transaction) => {
                        const credit = transaction.record_type === "repayment" || transaction.record_type === "yield";
                        const details =
                          transaction.record_type === "fertilizer"
                            ? `${n(transaction.fertilizer_name) || t("Fertilizer")} · ${transaction.package_size || ""}${transaction.details ? ` · ${transaction.details}` : ""}`
                            : transaction.details || (transaction.interest_until
                              ? t("Interest until {date}", { date: formatRecordDate(transaction.interest_until) })
                              : "-");
                        const quantityRate =
                          transaction.record_type === "fertilizer"
                            ? `${transaction.quantity} × ${transaction.package_size || t("pack")}`
                            : transaction.record_type === "yield"
                              ? `${t("{count} bags × {rate}/qtl", { count: Math.round(Number(transaction.quantity)), rate: numberCurrency(transaction.rate_per_unit) })}`
                              : transaction.record_type === "loan"
                                ? t("{rate}% per month", { rate: Number(transaction.interest_rate) })
                                : "-";
                        const amount = numberCurrency(transaction.amount);
                        return (
                          <tr
                            key={transaction.id}
                            className={selectedId === transaction.id ? "is-selected" : selecting ? "is-selectable" : undefined}
                            onClick={selecting ? () => setSelectedId(transaction.id) : undefined}
                          >
                            {selecting && (
                              <td className="records-select-column">
                                <input
                                  type="radio"
                                  name="selectedEntry"
                                  aria-label={t("Select entry of {date}", { date: formatRecordDate(transaction.recorded_on) })}
                                  checked={selectedId === transaction.id}
                                  onChange={() => setSelectedId(transaction.id)}
                                />
                              </td>
                            )}
                            <td className="records-date-cell">{formatRecordDate(transaction.recorded_on)}</td>
                            {activeSection.key === "money" ? (
                              <>
                                <td><span className={`records-type-badge type-${transaction.record_type}`}>{t(recordTypeLabels[transaction.record_type])}</span></td>
                                <td>{transaction.record_type === "loan" ? `${Number(transaction.interest_rate)}%` : "-"}</td>
                                <td>
                                  {transaction.record_type === "loan" ? (
                                    <>
                                      {formatDuration(transaction.interest_months || 0, t)}
                                      <small className="records-period-note">
                                        {t("{from} to {to}", {
                                          from: formatRecordDate(transaction.recorded_on),
                                          to: transaction.interest_until && transaction.interest_until < recordData.today
                                            ? formatRecordDate(transaction.interest_until)
                                            : t("today"),
                                        })}
                                      </small>
                                    </>
                                  ) : "-"}
                                </td>
                                <td className="records-amount-cell is-debit">{transaction.record_type === "loan" ? numberCurrency(transaction.interest_amount || 0) : "-"}</td>
                                <td className="records-amount-cell is-debit">{credit ? "-" : amount}</td>
                                <td className="records-amount-cell is-credit">{credit ? amount : "-"}</td>
                                <td className="records-details-cell"><span className="records-note">{details}</span></td>
                              </>
                            ) : activeSection.key === "fertilizer" ? (
                              <>
                                <td className="records-details-cell">{transaction.fertilizer_name || t("Fertilizer")}<small className="records-variety"> · {transaction.company_name ? n(transaction.company_name) : t("Common stock")}</small></td>
                                <td>{transaction.package_size || "-"}</td>
                                <td>{Number(transaction.quantity)}</td>
                                <td className="records-amount-cell is-debit">{amount}</td>
                                <td>
                                  {transaction.added_by ? (
                                    <span className="records-added-by">
                                      <strong>{transaction.added_by}</strong>
                                      <small>
                                        {transaction.added_by_role === "admin"
                                          ? t("Admin")
                                          : `${t("EMP")} ${transaction.added_by_emp_id}`}
                                      </small>
                                    </span>
                                  ) : "-"}
                                </td>
                                <td className="records-details-cell"><span className="records-note">{transaction.details || "-"}</span></td>
                              </>
                            ) : activeSection.key === "harvesting" ? (
                              <>
                                <td>{n(transaction.worker_name) || "-"}{transaction.variety_name ? <small className="records-variety"> · {n(transaction.variety_name)}</small> : null}</td>
                                <td className="records-details-cell"><span className="records-note">{transaction.details || t("Harvesting")}</span></td>
                                <td>{transaction.quantity ? formatHours(transaction.quantity, hourUnits) : "-"}</td>
                                <td>{transaction.rate_per_unit ? numberCurrency(transaction.rate_per_unit) : "-"}</td>
                                <td className="records-amount-cell is-debit">{amount}</td>
                              </>
                            ) : activeSection.key === "labour" && transaction.record_type === "misc" ? (
                              <>
                                <td className="records-details-cell"><span className="records-note">{transaction.details || t("Other")}</span></td>
                                <td>-</td>
                                <td>-</td>
                                <td className="records-amount-cell is-debit">{amount}</td>
                              </>
                            ) : activeSection.key === "labour" ? (
                              <>
                                <td className="records-details-cell"><span className="records-note">{transaction.details || t("Labour")}{transaction.variety_name ? ` · ${n(transaction.variety_name)}` : ""}</span></td>
                                <td>{transaction.quantity ? Number(transaction.quantity) : "-"}</td>
                                <td>{transaction.rate_per_unit ? numberCurrency(transaction.rate_per_unit) : "-"}</td>
                                <td className="records-amount-cell is-debit">{amount}</td>
                              </>
                            ) : ["labour", "harvesting"].includes(activeSection.key) ? (
                              <>
                                <td className="records-amount-cell is-debit">{amount}</td>
                                <td className="records-details-cell"><span className="records-note">{transaction.details || t(recordTypeLabels[transaction.record_type])}</span></td>
                              </>
                            ) : activeSection.key === "yield" ? (
                              <>
                                <td><span className={`records-type-badge type-${transaction.record_type}`}>{t(recordTypeLabels[transaction.record_type])}</span></td>
                                <td>{transaction.record_type === "yield" ? Math.round(Number(transaction.quantity)) : "-"}</td>
                                <td>{transaction.record_type === "yield" ? numberCurrency(transaction.rate_per_unit) : "-"}</td>
                                <td className={`records-amount-cell ${credit ? "is-credit" : "is-debit"}`}>{amount}</td>
                                <td className="records-details-cell"><span className="records-note">{details}</span></td>
                              </>
                            ) : (
                              <>
                                <td><span className={`records-type-badge type-${transaction.record_type}`}>{t(recordTypeLabels[transaction.record_type])}</span></td>
                                <td>{quantityRate}</td>
                                <td className="records-amount-cell is-debit">{credit ? "-" : amount}</td>
                                <td className="records-amount-cell is-credit">{credit ? amount : "-"}</td>
                                <td className="records-details-cell"><span className="records-note">{details}</span></td>
                              </>
                            )}
                          </tr>
                        );
                      }) : (
                        <tr>
                          <td className="records-table-empty" colSpan={(activeSection.key === "money" ? 8 : activeSection.key === "fertilizer" ? 7 : activeSection.key === "labour" ? 5 : activeSection.key === "harvesting" ? 6 : ["labour", "harvesting"].includes(activeSection.key) ? 3 : 6) + (selecting ? 1 : 0)}>
                            {t("No {section} entries yet.", { section: sectionTitle.toLowerCase() })}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
              </div>
              <Pager
                page={transactionPaging.page}
                pageCount={transactionPaging.pageCount}
                total={transactionPaging.total}
                onPage={transactionPaging.setPage}
              />
              {activeSection.key === "money" && (
                (() => {
                  const remaining = summary.loan_principal + summary.interest - summary.repayments;
                  const due = remaining > 0.005;
                  return (
                    <div className="records-equation">
                      <div className="is-debit"><small>{t("Total amount")}</small><strong>{numberCurrency(summary.loan_principal)}</strong></div>
                      <span aria-hidden="true">+</span>
                      <div className="is-debit"><small>{t("Interest")}</small><strong>{numberCurrency(summary.interest)}</strong></div>
                      <span aria-hidden="true">−</span>
                      <div className="is-credit"><small>{t("Repayments")}</small><strong>{numberCurrency(summary.repayments)}</strong></div>
                      <span aria-hidden="true">=</span>
                      <div className={`is-result ${due ? "is-debit" : "is-credit"}`}>
                        <small>{due ? t("Remaining due") : remaining < -0.005 ? t("Farmer credit") : t("Fully paid")}</small>
                        <strong>{numberCurrency(Math.abs(remaining))}</strong>
                      </div>
                    </div>
                  );
                })()
              )}
            </section>

          </div>

          {entry && (
            <dialog
              className="records-modal records-entry-card"
              ref={dialogRef}
              onClose={() => setEntry(null)}
              onClick={(event) => event.target === event.currentTarget && setEntry(null)}
              aria-labelledby="records-modal-title"
            >
              <div className="records-modal-body">
              <div className="records-modal-head">
                <div>
                  <span className="records-eyebrow">{sectionTitle}</span>
                  <h2 id="records-modal-title">{editing ? t("Update entry") : t("Add entry")}</h2>
                </div>
                <button type="button" aria-label={t("Close")} onClick={() => setEntry(null)}>×</button>
              </div>
              <Message message={message} />
              <form onSubmit={handleSubmit} key={editing?.id || "new"}>
                <div className="records-form-fields">
                  {!editing && companyBookTypes.has(activeRecordType) && addCompanies.length > 0 && (user.role !== "employee" || addCompanies.length > 1) && (
                    <label className="records-form-wide">
                      <span>{t("Company")}</span>
                      <select name="companyKey" required={activeRecordType === "yield"} value={formCompany} onChange={(event) => {
                          setFormCompany(event.target.value);
                          setSelectedFertilizerId("");
                        }}>
                        {activeRecordType === "fertilizer" ? (
                          <option value="">{t("Same company as the stock")}</option>
                        ) : activeRecordType === "yield" ? (
                          <option value="" disabled>{t("Choose a company")}</option>
                        ) : (
                          <option value="">{t("Mixed (several companies)")}</option>
                        )}
                        {addCompanies.map((company) => (
                          <option key={company.key} value={company.key}>{n(company.name)}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!editing && companyBookTypes.has(activeRecordType) && addCompanies.length === 0 && (
                    <p className="records-cost-hint records-form-wide">{t("This farmer is not cultivating any company you can record for yet.")}</p>
                  )}
                  {sectionTypes.length > 1 && !editing && (
                    <fieldset className="records-type-picker records-form-wide">
                      <legend>{t("Entry type")}</legend>
                      <div className="records-type-options">
                        {sectionTypes.map((type) => (
                          <button
                            className={`records-type-option${activeRecordType === type ? " is-selected" : ""}`}
                            type="button"
                            aria-pressed={activeRecordType === type}
                            onClick={() => setRecordType(type)}
                            key={type}
                          >
                            {t(recordTypeLabels[type])}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <label>
                    {activeRecordType === "yield" ? t("Loaded date") : t("Date")}
                    <input
                      type="date"
                      name="recordedOn"
                      max={recordData.today}
                      defaultValue={editing?.recorded_on || recordData.today}
                      required
                    />
                  </label>
                  {activeRecordType === "fertilizer" ? (
                    <>
                      {editing ? (
                        <p className="records-cost-hint records-form-wide">
                          {n(editing.fertilizer_name)} · {editing.package_size} · {t("changing the quantity updates warehouse stock")}
                        </p>
                      ) : (
                      <label>
                        {t("Fertilizer from warehouse")}
                        <select
                          value={selectedFertilizerId}
                          onChange={(event) => setSelectedFertilizerId(event.target.value)}
                          required
                        >
                          <option value="">{t("Select stock item")}</option>
                          {fertilizerChoices.map((item) => (
                            <option value={item.id} key={item.id}>
                              {n(item.fertilizer_name)} · {item.package_size}{item.company_name ? ` · ${n(item.company_name)}` : ""} · {item.stock_available} {t("left")}
                            </option>
                          ))}
                        </select>
                      </label>
                      )}
                      <label>
                        {t("Quantity")}
                        <input
                          name="quantity"
                          type="number"
                          min="1"
                          max={editing ? undefined : chosenFertilizer?.stock_available}
                          step="1"
                          defaultValue={editing ? Number(editing.quantity) : undefined}
                          required
                        />
                      </label>
                      {chosenFertilizer && !editing && (
                        <p className="records-cost-hint records-form-wide">
                          {t("Price per pack {price} · {count} in stock", { price: numberCurrency(chosenFertilizer.sell_price), count: chosenFertilizer.stock_available })}
                        </p>
                      )}
                      {!fertilizers.length && !editing && (
                        <p className="records-cost-hint records-form-wide">
                          {t("Add fertilizer stock before recording a fertilizer distribution.")}
                        </p>
                      )}
                    </>
                  ) : activeRecordType === "harvesting" ? (
                    <>
                      <label className="records-form-wide">
                        {t("Harvester name")}
                        <input name="workerName" maxLength="100" required defaultValue={editing?.worker_name || ""} placeholder={t("Who did the harvesting")} />
                      </label>
                      <label>
                        {t("Hours")}
                        <input name="hours" type="number" min="0" step="1" required defaultValue={editing ? Math.floor(Number(editing.quantity)) : undefined} />
                      </label>
                      <label>
                        {t("Minutes")}
                        <input name="minutes" type="number" min="0" max="59" step="1" required defaultValue={editing ? Math.round((Number(editing.quantity) - Math.floor(Number(editing.quantity))) * 60) : 0} />
                      </label>
                      <label className="records-form-wide">
                        {t("Wage per hour (₹)")}
                        <input name="ratePerUnit" type="number" min="0.01" step="0.01" defaultValue={editing?.rate_per_unit} required />
                      </label>
                      <p className="records-cost-hint records-form-wide">{t("Total = (hours + minutes ÷ 60) × wage per hour, calculated when you save.")}</p>
                    </>
                  ) : activeRecordType === "labour" ? (
                    <>
                      <label>
                        {t("Number of labourers")}
                        <input name="quantity" type="number" min="1" step="1" defaultValue={editing ? Number(editing.quantity) : undefined} required />
                      </label>
                      <label>
                        {t("Wage per labourer (₹)")}
                        <input name="ratePerUnit" type="number" min="0.01" step="0.01" defaultValue={editing?.rate_per_unit} required />
                      </label>
                      <p className="records-cost-hint records-form-wide">{t("Total = labourers × wage, calculated when you save.")}</p>
                    </>
                  ) : activeRecordType === "yield" ? (
                    <>
                      <label>
                        {t("Number of bags")}
                        <input name="quantity" type="number" min="1" step="1" defaultValue={editing ? Number(editing.quantity) : undefined} required />
                      </label>
                      <label>
                        {t("Bag weight (kg)")}
                        <input name="bagWeightKg" type="number" min="0.01" step="0.01" defaultValue={editing ? Number(editing.bag_weight_kg ?? 75) : 75} required />
                      </label>
                      <label className="records-form-wide">
                        {t("Price per quintal (₹)")}
                        <input name="ratePerUnit" type="number" min="0.01" step="0.01" defaultValue={editing?.rate_per_unit} required />
                      </label>
                      <p className="records-cost-hint records-form-wide">{t("Total = bags × bag weight ÷ 100 × price per quintal, calculated when you save. Yield is recorded as a credit against the balance.")}</p>
                    </>
                  ) : (
                    <label>
                      {t("Amount (₹)")}
                      <input name="amount" type="number" min="0.01" step="0.01" defaultValue={editing?.amount} required />
                    </label>
                  )}
                  {activeRecordType === "loan" && (
                    <>
                      <label>
                        {t("Interest per month (%)")}
                        <input name="interestRate" type="number" min="0" max="100" step="0.0001" defaultValue={editing ? Number(editing.interest_rate) : undefined} required />
                      </label>
                      <label>
                        {t("Interest fixed until")} <span className="records-optional">{t("(optional)")}</span>
                        <input type="date" name="interestUntil" defaultValue={editing?.interest_until || ""} />
                      </label>
                      <p className="records-cost-hint records-form-wide">{t("Simple interest per month on the unpaid loan. Extra days count as 1/30 of a month.")}</p>
                    </>
                  )}
                  {["labour", "harvesting"].includes(activeRecordType) && (
                    <label>
                      {t("Variety")} <span className="records-optional">{t("(optional)")}</span>
                      <select key={varietyCompany || "no-company"} name="varietyName" defaultValue={editing?.variety_name || ""} disabled={!varietyCompany}>
                        <option value="">{varietyCompany ? t("No variety (optional)") : t("Choose a company first")}</option>
                        {varietyOptions.map((name) => (
                          <option value={name} key={name}>{n(name)}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="records-form-wide">
                    {activeRecordType === "misc" ? t("Type of entry") : activeRecordType === "labour" || activeRecordType === "harvesting" ? t("Work") : t("Details")}{" "}
                    <span className="records-optional">{t("(optional)")}</span>
                    <input
                      name="details"
                      maxLength="500"
                      required={activeRecordType === "misc"}
                      placeholder={activeRecordType === "misc" ? t("e.g. household, transport") : activeRecordType === "labour" || activeRecordType === "harvesting" ? t("What work, e.g. harvesting paddy") : t("Description or note")}
                      defaultValue={editing?.details}
                    />
                  </label>
                  <button className="btn btn-primary records-form-wide" type="submit" disabled={busy || (activeRecordType === "fertilizer" && !fertilizers.length && !editing)}>
                    {busy ? t("Saving…") : editing ? t("Update entry") : t("Save entry")}
                  </button>
                </div>
              </form>
              </div>
            </dialog>
          )}

          <section className="panel-card records-archive">
            <div className="records-ledger-heading">
              <h2>{t("Archive")}</h2>
              <span className="records-count">{t("{count} archived", { count: archivedItems.length })}</span>
            </div>
            {archivedItems.length ? (
              <div className="table-scroll records-table-scroll">
                <table className="farmers-table records-table records-archive-table">
                  <thead>
                    <tr><th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Qty")}</th><th className="records-money-column">{t("Amount")}</th><th>{t("Archived on")}</th>{canEdit && <th>{t("Action")}</th>}</tr>
                  </thead>
                  <tbody>
                    {archivedItems.map((item) => (
                      <tr key={item.id}>
                        <td>{formatRecordDate(item.recorded_on)}</td>
                        <td>{item.record_type === "fertilizer" ? `${n(item.fertilizer_name) || ""} ${item.package_size || ""}`.trim() : item.record_type === "harvesting" ? `${n(item.worker_name) || "-"} · ${item.details || t("Harvesting")}` : item.details || t(recordTypeLabels[item.record_type]) || "-"}</td>
                        <td>{item.record_type === "fertilizer" || item.record_type === "labour" ? Number(item.quantity) : item.record_type === "harvesting" && item.quantity ? formatHours(item.quantity, hourUnits) : "-"}</td>
                        <td className="records-money-column">{numberCurrency(item.amount)}</td>
                        <td>{formatRecordDate(String(item.archived_at || "").slice(0, 10))}</td>
                        {canEdit && (
                          <td>
                            <button type="button" className="records-action" disabled={busy} onClick={() => archiveAction(item.id, true)}>
                              {t("Restore")}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="records-empty">{t("Deleted entries of this section will appear here.")}</div>
            )}
          </section>

          {activeSection.key === "money" && <section className="panel-card records-settlement">
            <div className="records-ledger-heading">
              <div>
                <span className="records-eyebrow">{t("Account overview")}</span>
                <h2>{t("Settlement summary")}</h2>
              </div>
              <span className="records-settlement-date">{t("Interest calculated through {date}", { date: recordData.today })}</span>
            </div>
            <div className="records-settlement-grid">
              <span>{t("Total loan principal")} <strong>{numberCurrency(summary.loan_principal)}</strong></span>
              <span>{t("Interest accrued")} <strong>{numberCurrency(summary.interest)}</strong></span>
              <span>{t("Fertilizer distributed")} <strong>{numberCurrency(summary.fertilizer_cost)}</strong></span>
              <span>{t("Labour cost")} <strong>{numberCurrency(summary.labour_cost)}</strong></span>
              <span>{t("Harvesting cost")} <strong>{numberCurrency(summary.harvesting_cost)}</strong></span>
              <span>{t("Other charges")} <strong>{numberCurrency(summary.misc_cost)}</strong></span>
              <span>{t("Repayments")} <strong className="is-credit">{numberCurrency(summary.repayments)}</strong></span>
              <span>{t("Yield settlement credit")} <strong className="is-credit">{numberCurrency(summary.yield_credit)}</strong></span>
            </div>
            <div className={`records-total-due${summary.remaining_due < 0 ? " is-credit" : ""}`}>
              <strong>{summary.remaining_due < 0 ? t("Farmer credit balance") : t("Remaining amount due")}</strong>
              <b>{numberCurrency(Math.abs(summary.remaining_due))}</b>
            </div>
          </section>}
        </>
      )}
    </section>
  );
}
