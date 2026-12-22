import React, { useEffect, useState } from "react";
import { requestJson } from "../shared/api.js";
import { formatCurrency, formatRecordDate } from "../shared/formatters.js";
import { PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";

export function SectionLog({ sectionKey, token, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || entries) return undefined;
    let active = true;
    requestJson(`/api/books/logs/${encodeURIComponent(sectionKey)}`, { headers: { Authorization: "Bearer " + token } })
      .then((result) => {
        if (active) setEntries(result.entries);
      })
      .catch(() => {
        if (active) setError(t("Could not load the logs."));
      });
    return () => {
      active = false;
    };
  }, [open, entries, sectionKey, token, t]);

  const money = (value) => formatCurrency(value, lang);
  const formatNumber = (value) =>
    Number(value || 0).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });
  const enteredAt = (value) =>
    new Date(value).toLocaleString(lang === "te" ? "te-IN" : undefined, { dateStyle: "medium", timeStyle: "short" });

  const itemOf = (entry) => {
    if (entry.fertilizer_name) return `${entry.fertilizer_name}${entry.package_size ? ` ${entry.package_size}` : ""}`;
    return entry.variety_name || entry.worker_name || entry.details || "";
  };

  const groups = [];
  for (const entry of entries || []) {
    const last = groups[groups.length - 1];
    if (last && last.date === entry.recorded_on) {
      last.entries.push(entry);
    } else {
      groups.push({ date: entry.recorded_on, entries: [entry] });
    }
  }

  return (
    <section className="section-log">
      <div className="money-toggle-row">
        <button type="button" className="directory-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? t("Hide logs") : t("Show logs")}
        </button>
      </div>
      {open && (
        <>
          <div className="money-log-heading">
            <h3>{t("Logs")}</h3>
            <p>{t("Grouped by the date of each entry. Entered on is when the entry was saved.")}</p>
          </div>
          {error && <p className="records-cost-hint">{error}</p>}
          {!error && !entries && <p className="records-cost-hint">{t("Loading...")}</p>}
          {entries && groups.length === 0 && <p className="records-cost-hint">{t("No entries yet.")}</p>}
          {groups.map((group) => (
            <section className="money-log-group" key={group.date}>
              <div className="money-log-group-head">
                <strong>{formatRecordDate(group.date)}</strong>
                <span>
                  {group.entries.length} {group.entries.length === 1 ? t("entry") : t("entries")}
                </span>
              </div>
              <div className="catalogue-table-wrap">
                <table className="catalogue-table money-log-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("Entered on")}</th>
                      <th scope="col">{t("Farmer")}</th>
                      <th scope="col">{t("Village")}</th>
                      <th scope="col">{t("Company")}</th>
                      <th scope="col">{t("Item")}</th>
                      <th scope="col" className="num">{t("Quantity")}</th>
                      <th scope="col" className="num">{t("Amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{enteredAt(entry.created_at)}</td>
                        <td>
                          <PageLink href={`/records/${encodeURIComponent(sectionKey)}/${encodeURIComponent(entry.farmer_uuid)}`} onNavigate={onNavigate}>
                            <strong>{n(entry.farmer_name)}</strong>
                          </PageLink>
                          <span className="table-subtext"> {entry.farmer_id}</span>
                        </td>
                        <td>{n(entry.village)}</td>
                        <td>{n(entry.company_name)}</td>
                        <td>{n(itemOf(entry))}</td>
                        <td className="num">{entry.quantity ? formatNumber(entry.quantity) : ""}</td>
                        <td className="num">{money(entry.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="section-analysis-total">
                      <th scope="row">{t("Total")}</th>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td className="num" />
                      <td className="num">{money(group.entries.reduce((sum, entry) => sum + entry.amount, 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
