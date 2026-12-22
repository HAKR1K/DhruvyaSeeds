import React, { useEffect, useRef, useState } from "react";
import { requestJson } from "../shared/api.js";
import { useLanguage } from "../shared/i18n.jsx";

// Readable labels for the field names the backend stores in log details.
const DETAIL_LABELS = {
  actor_name: "changed by",
  actor_role: "role",
  farmer_name: "farmer name",
  farmer_id: "farmer ID",
  father_name: "father name",
  company_name: "company",
  record_type: "record type",
  fertilizer_name: "fertilizer",
  variety_name: "variety",
  variety_count: "varieties",
  interest_rate: "interest rate",
  interest_amount: "interest amount",
  yield_amount: "yield amount",
  organizer_name: "organizer",
  employee_id: "employee ID",
  worker_name: "employee",
  companyKey: "company",
  recordType: "record type",
  recordedOn: "date",
  varietyName: "variety",
  workerName: "worker",
  interestRate: "interest rate",
  interestUntil: "interest until",
  bagWeightKg: "bag weight (kg)",
  ratePerUnit: "rate",
  fertilizerId: "fertilizer",
  hours: "hours",
  minutes: "minutes",
  quantity: "quantity",
  amount: "amount",
  details: "details",
};
import { Message } from "../shared/components.jsx";
import "../records/records.css";

export function LogsPage({ token, onSignOut }) {
  const { t, lang, n } = useLanguage();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  // The sign-out callback changes on every parent render; keep the latest one in a ref
  // so a language change or other re-render does not reload the log.
  const signOutRef = useRef(onSignOut);
  signOutRef.current = onSignOut;

  useEffect(() => {
    let active = true;
    setLoading(true);
    requestJson(`/api/activity?page=${page}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((data) => {
        if (active) {
          setResult(data);
          setMessage(null);
        }
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          signOutRef.current();
          return;
        }
        setMessage({ type: "error", text: error.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, token]);

  const enteredAt = (value) =>
    new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  const detailsText = (details) => {
    if (!details) return "";
    if (details.truncated) return t("Details were too long to show in full.");
    return Object.entries(details)
      .filter(([, value]) => value !== null && value !== "" && typeof value !== "object")
      .map(([key, value]) => `${t(DETAIL_LABELS[key] || key.replace(/_/g, " "))}: ${value}`)
      .join(" · ");
  };

  const pageCount = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return (
    <section className="records-page logs-page">
      <div className="records-page-heading">
        <div>
          <span className="records-eyebrow">{t("Activity")}</span>
          <h1>{t("Logs")}</h1>
          <p>{t("Every entry added, changed, deleted or restored, newest first.")}</p>
        </div>
        {result && (
          <div className="records-directory-total">
            <strong>{result.total}</strong>
            <span>{result.total === 1 ? t("change") : t("changes")}</span>
          </div>
        )}
      </div>
      <Message message={message} />
      {loading && !result ? (
        <p className="records-cost-hint">{t("Loading...")}</p>
      ) : result && result.entries.length === 0 ? (
        <p className="records-cost-hint">{t("No changes recorded yet.")}</p>
      ) : (
        result && (
          <div className="catalogue-table-wrap">
            <table className="catalogue-table money-log-table">
              <thead>
                <tr>
                  <th scope="col">{t("When")}</th>
                  <th scope="col">{t("By")}</th>
                  <th scope="col">{t("Change")}</th>
                  <th scope="col">{t("Area")}</th>
                  <th scope="col">{t("Details")}</th>
                </tr>
              </thead>
              <tbody>
                {result.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{enteredAt(entry.created_at)}</td>
                    <td>
                      <strong>{n(entry.actor_name || t("Unknown"))}</strong>
                      <span className="table-subtext">
                        {" "}
                        {entry.actor_role === "employee" ? t("Employee") : t("Organizer")}
                      </span>
                    </td>
                    <td>{n(entry.summary)}</td>
                    <td>{n(entry.area)}</td>
                    <td className="table-subtext">{detailsText(entry.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      {result && pageCount > 1 && (
        <div className="logs-pager">
          <button type="button" className="directory-toggle" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>
            {t("Newer")}
          </button>
          <span>{t("Page {page} of {total}", { page, total: pageCount })}</span>
          <button type="button" className="directory-toggle" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)}>
            {t("Older")}
          </button>
        </div>
      )}
    </section>
  );
}
