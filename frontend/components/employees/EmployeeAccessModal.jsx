import React, { useEffect, useState } from "react";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Message } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./employee-access.css";

const LEVELS = [
  { value: "none", label: "No access" },
  { value: "view", label: "View" },
  { value: "edit", label: "Add entries" },
];

// Organizer-only panel: decides which companies an employee can see (view) or add data for (edit).
export function EmployeeAccessModal({ employee, token, onClose, onSaved, onSignOut }) {
  const { t, n } = useLanguage();
  const [companies, setCompanies] = useState([]);
  const [levels, setLevels] = useState({});
  const [initialLevels, setInitialLevels] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);

  async function authed(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [companyResult, employeeResult] = await Promise.all([
          authed("/api/access/companies"),
          authed("/api/access/employees"),
        ]);
        if (!active) return;
        const mine = employeeResult.employees.find((item) => item.id === employee.id);
        const current = {};
        for (const grant of mine?.grants || []) current[grant.companyKey] = grant.access;
        setCompanies(companyResult.companies);
        setLevels(current);
        setInitialLevels(current);
      } catch (error) {
        if (error.status === 401) return onSignOut();
        if (active) {
          setLoadFailed(true);
          setMessage({ type: "error", text: error.message });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [employee.id, token]);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [busy, onClose]);

  const changed = companies.some(
    (company) => (levels[company.company_key] || "none") !== (initialLevels[company.company_key] || "none"),
  );
  const editCount = Object.values(levels).filter((value) => value === "edit").length;

  async function handleSave() {
    setBusy(true);
    setMessage(null);
    const grants = companies
      .filter((company) => levels[company.company_key] === "view" || levels[company.company_key] === "edit")
      .map((company) => ({ companyKey: company.company_key, access: levels[company.company_key] }));
    try {
      await authed(`/api/access/employees/${encodeURIComponent(employee.id)}`, {
        method: "PUT",
        body: JSON.stringify({ grants }),
      });
      onSaved(t("Access updated for {username}.", { username: n(employee.username) }));
    } catch (error) {
      if (error.status === 401) return onSignOut();
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function setLevel(companyKey, value) {
    setLevels((current) => ({ ...current, [companyKey]: value }));
  }

  // A radio group: arrow keys move between the choices, as in a native radio group.
  function handleSegmentKey(event, companyKey, current) {
    const steps = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const step = steps[event.key];
    if (!step || busy) return;
    event.preventDefault();
    const index = LEVELS.findIndex((option) => option.value === current);
    const nextIndex = (index + step + LEVELS.length) % LEVELS.length;
    setLevel(companyKey, LEVELS[nextIndex].value);
    event.currentTarget.querySelectorAll('[role="radio"]')[nextIndex]?.focus();
  }

  return (
    <div className="employees-modal-backdrop" role="presentation">
      <section
        className="employees-modal access-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-access-heading"
      >
        <div className="employees-modal-heading">
          <div>
            <span className="employees-section-kicker">{t("Company access")}</span>
            <h2 id="employee-access-heading">{n(employee.username)}</h2>
            <p>
              {t("Choose which company books this employee can view, and where they can add entries. Changes apply on the next page load.")}
            </p>
          </div>
        </div>

        <Message message={message} onClose={() => setMessage(null)} />

        {loading ? (
          <SkeletonLines lines={4} label={t("Loading companies")} />
        ) : companies.length ? (
          <ul className="access-list" aria-label={t("Companies")}>
            {companies.map((company) => {
              const level = levels[company.company_key] || "none";
              return (
                <li key={company.company_key} className={`access-row level-${level}`}>
                  <div className="access-company">
                    <strong>{n(company.company_name)}</strong>
                    <span>
                      {t("{count} varieties", { count: company.variety_count })}
                    </span>
                  </div>
                  <div
                    className="access-segments"
                    role="radiogroup"
                    aria-label={n(company.company_name)}
                    onKeyDown={(event) => handleSegmentKey(event, company.company_key, level)}
                  >
                    {LEVELS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        tabIndex={level === option.value ? 0 : -1}
                        aria-checked={level === option.value}
                        className={`access-segment${level === option.value ? " active" : ""}`}
                        onClick={() => setLevel(company.company_key, option.value)}
                        disabled={busy}
                      >
                        {t(option.label)}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : loadFailed ? (
          <p className="records-cost-hint" role="alert">{t("Could not load the companies. Close this and try again.")}</p>
        ) : (
          <p className="access-empty">{t("Add a seed variety to a company first. Companies appear here once a variety exists.")}</p>
        )}

        {!loading && editCount > 1 && (
          <p className="access-hint">
            {t("This employee can add entries for more than one company, so they must pick the company on each entry.")}
          </p>
        )}

        <div className="employees-modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </button>
          <button type="button" onClick={handleSave} disabled={busy || loading || !changed}>
            {busy ? t("Saving…") : t("Save access")}
          </button>
        </div>
      </section>
    </div>
  );
}
