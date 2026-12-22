import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { BrandMark, Message } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./paddy-varieties.css";

export function PaddyVarietiesPage({ token, onSignOut }) {
  const { t, lang, n } = useLanguage();
  const [varieties, setVarieties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [search, setSearch] = useState("");

  async function authenticatedRequest(url, options = {}) {
    return requestJson(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
  }

  async function loadVarieties() {
    const result = await authenticatedRequest("/api/paddy-varieties");
    setVarieties(result.varieties);
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const result = await authenticatedRequest("/api/paddy-varieties");
        if (active) setVarieties(result.varieties);
      } catch (error) {
        if (error.status === 401) {
          onSignOut();
          return;
        }
        if (active) {
          setLoadFailed(true);
          setMessage({ type: "error", text: error.message });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    try {
      const result = await authenticatedRequest("/api/paddy-varieties", {
        method: "POST",
        body: JSON.stringify({
          companyName: String(form.get("companyName") || "").trim(),
          variety: String(form.get("variety") || "").trim(),
        }),
      });
      setMessage({ type: "success", text: result.message });
      formElement.reset();
      await loadVarieties();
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

  const query = search.trim().toLocaleLowerCase();
  const filteredVarieties = varieties.filter(
    ({ company_name, variety }) =>
      !query ||
      String(company_name ?? "").toLocaleLowerCase().includes(query) ||
      String(variety ?? "").toLocaleLowerCase().includes(query),
  );
  const groupedVarieties = new Map();
  for (const item of filteredVarieties) {
    const companyKey = String(item.company_name ?? "").toLocaleLowerCase();
    if (!groupedVarieties.has(companyKey)) {
      groupedVarieties.set(companyKey, {
        companyName: item.company_name,
        varieties: [],
      });
    }
    groupedVarieties.get(companyKey).varieties.push(item);
  }
  const companies = Array.from(groupedVarieties.values()).sort((a, b) =>
    a.companyName.localeCompare(b.companyName, undefined, {
      sensitivity: "base",
    }),
  );
  const companyCount = new Set(
    varieties.map((item) => String(item.company_name ?? "").toLocaleLowerCase()),
  ).size;

  return (
    <section className="paddy-varieties-page">
      <div className="page-header variety-page-header">
        <div>
          <span className="variety-kicker">
            <BrandMark />
            <span>{t("Seed catalog")}</span>
          </span>
          <h1>{t("Paddy varieties")}</h1>
          <p className="intro page-intro">
            {t("A clear view of every variety, thoughtfully organized by company.")}
          </p>
        </div>
        <div className="variety-stats" aria-label={t("Paddy variety totals")}>
          <div className="variety-stat">
            <span className="variety-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 21V11m0 0C12 6.5 15.5 3.5 20 3.5c0 4.5-3 7.5-8 7.5Zm0 2c0-4-3.2-6.5-7.5-6.5 0 4 2.8 6.5 7.5 6.5Z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="variety-stat-copy">
              <strong>{varieties.length}</strong>
              <span>{t("Total varieties")}</span>
            </span>
          </div>
          <div className="variety-stat">
            <span className="variety-stat-icon variety-stat-icon-company" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3.5 20.5h17M5.5 20.5v-12l6.5-4 6.5 4v12M9 10h.01M15 10h.01M9 14h.01M15 14h.01M10 20.5v-3h4v3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="variety-stat-copy">
              <strong>{companyCount}</strong>
              <span>{companyCount === 1 ? t("Company") : t("Companies")}</span>
            </span>
          </div>
        </div>
      </div>

      <Message message={message} />

      {loading ? (
        <SkeletonCards count={6} label={t("Preparing your seed catalog…")} />
      ) : (
        <div className="variety-workspace">
          <section className="panel-card variety-form-card" aria-labelledby="add-variety-heading">
            <div className="variety-form-heading">
              <span className="variety-form-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
              </span>
              <div>
                <span className="variety-section-label">{t("Add to catalog")}</span>
                <h2 id="add-variety-heading">{t("New variety")}</h2>
              </div>
            </div>
            <p className="panel-subtitle">
              {t("Enter the company and variety details below.")}
            </p>
            <form onSubmit={handleSubmit}>
              <label>
                <span>{t("Company name")} <span className="variety-required">{t("Required")}</span></span>
                <input
                  name="companyName"
                  required
                  maxLength="100"
                  placeholder={t("e.g. Greenfield Seeds")}
                  autoComplete="organization"
                />
              </label>
              <label>
                <span>{t("Variety name")} <span className="variety-required">{t("Required")}</span></span>
                <input
                  name="variety"
                  required
                  maxLength="100"
                  placeholder={t("e.g. Sona Masuri")}
                />
              </label>
              <button className="btn btn-primary variety-submit" type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <span className="variety-button-spinner" aria-hidden="true" />
                    {t("Adding to catalog…")}
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                    </svg>
                    {t("Add variety")}
                  </>
                )}
              </button>
            </form>
            <p className="variety-form-footnote">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M10 2.5 4 5v4.4c0 3.8 2.6 6.5 6 8.1 3.4-1.6 6-4.3 6-8.1V5l-6-2.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                <path d="m7.5 10 1.7 1.7 3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {t("Saved securely to your organization")}
            </p>
          </section>

          <section
            className="panel-card variety-directory"
            aria-labelledby="variety-directory-heading"
          >
            <div className="directory-header">
              <div className="variety-directory-title">
                <span className="variety-section-label">{t("Browse collection")}</span>
                <h2 id="variety-directory-heading">{t("Your varieties")}</h2>
                <p className="panel-subtitle directory-subtitle">
                  {t("Organized alphabetically by company.")}
                </p>
              </div>
              {varieties.length > 0 && (
                <label className="variety-search">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="8.8" cy="8.8" r="5.8" stroke="currentColor" strokeWidth="1.6" />
                    <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                  <input
                    type="search"
                    aria-label={t("Search companies and varieties")}
                    placeholder={t("Search varieties…")}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
              )}
            </div>

            {companies.length ? (
              <div className="variety-company-groups">
                {companies.map((company) => (
                  <section
                    className="variety-company-group"
                    key={company.companyName.toLocaleLowerCase()}
                    aria-label={t("{company} varieties", { company: n(company.companyName) })}
                  >
                    <div className="variety-company-heading">
                      <span className="variety-company-monogram" aria-hidden="true">
                        {n(company.companyName).trim().charAt(0).toLocaleUpperCase()}
                      </span>
                      <div className="variety-company-name">
                        <h3>{n(company.companyName)}</h3>
                        <span>{t("Seed varieties")}</span>
                      </div>
                      <span className="variety-count">
                        {company.varieties.length}{" "}
                        {company.varieties.length === 1 ? t("variety") : t("varieties")}
                      </span>
                    </div>
                    <div className="table-scroll">
                      <table className="farmers-table varieties-table">
                        <thead>
                          <tr>
                            <th>{t("Variety")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {company.varieties
                            .slice()
                            .sort((a, b) =>
                              a.variety.localeCompare(b.variety, undefined, {
                                sensitivity: "base",
                              }),
                            )
                            .map((item) => (
                              <tr key={item.id}>
                                <td>
                                  <span className="variety-name-chip">
                                    <span className="variety-name-dot" aria-hidden="true" />
                                    {n(item.variety)}
                                  </span>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ))}
              </div>
            ) : varieties.length ? (
              <p className="directory-empty">
                {t("No companies or varieties match “{search}”.", { search: search.trim() })}
              </p>
            ) : loadFailed ? (
              <p className="records-cost-hint" role="alert">{t("Could not load your varieties. Refresh the page to try again.")}</p>
            ) : (
              <div className="variety-empty-state">
                <span className="variety-empty-art" aria-hidden="true">
                  <svg viewBox="0 0 64 64" fill="none">
                    <path d="M32 52V29" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    <path d="M32 34c-12 0-19-7-19-18 12 0 19 6 19 18Z" fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                    <path d="M32 28c0-12 7-19 19-19 0 12-7 19-19 19Z" fill="currentColor" fillOpacity=".2" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                    <path d="M23 52h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
                <strong>{t("Your catalog is ready to grow")}</strong>
                <span>{t("Add the first paddy variety using the form.")}</span>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
