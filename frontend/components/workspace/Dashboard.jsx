import React, { useEffect, useRef, useState } from "react";
import { SkeletonLines } from "../shared/Skeleton.jsx";
import { recordSections } from "../records/RecordsPage.jsx";
import { CompanyAnalysis } from "./CompanyAnalysis.jsx";
import { readCachedResponse, requestJson, writeCachedResponse } from "../shared/api.js";
import { companySlug } from "../shared/companyColors.js";
import { CatalogCover } from "../shared/CatalogCover.jsx";
import { PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./workspace.css";
import "./workspace-shell.css";

export function ProfileMenu({ user, onSignOut }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const areaRef = useRef(null);
  const displayName = user.username || user.phone_number || t("Account");
  const roleName = user.role === "organizer" ? t("Organizer") : t("Employee");
  const profileId =
    user.role === "organizer"
      ? user.organizer_code
      : user.emp_id || `EMP-${user.id.slice(0, 8).toUpperCase()}`;

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, []);

  // A tap anywhere outside the menu closes it.
  useEffect(() => {
    if (!open) return undefined;
    function closeOnOutside(event) {
      if (!areaRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  return (
    <div className="profile-area" ref={areaRef}>
      <button
        className="profile-trigger"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="profile-avatar" aria-hidden="true">
          {displayName.charAt(0).toUpperCase()}
        </span>
        <span className="profile-trigger-name">{displayName}</span>
        <span className="profile-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <section className="profile-menu" aria-label={t("Profile details")}>
          <div className="profile-summary">
            <strong>{displayName}</strong>
            <span className="role-badge">{roleName}</span>
          </div>
          <dl className="profile-details">
            <div>
              <dt>{t("Profile ID")}</dt>
              <dd>{profileId}</dd>
            </div>
            {user.phone_number && (
              <div>
                <dt>{t("Phone number")}</dt>
                <dd>{user.phone_number}</dd>
              </div>
            )}
            {user.role === "employee" && (
              <div>
                <dt>{t("Organizer ID")}</dt>
                <dd>{user.organizer_id}</dd>
              </div>
            )}
          </dl>
          <button
            className="btn btn-danger-outline"
            type="button"
            onClick={onSignOut}
          >
            {t("Sign out")}
          </button>
        </section>
      )}
    </div>
  );
}

const SUMMARY_URL = "/api/dashboard/summary";

export function DashboardPage({ user, token, onNavigate, onSignOut }) {
  const { t, lang, n } = useLanguage();
  const [summary, setSummary] = useState(() => readCachedResponse(SUMMARY_URL)?.summary || null);
  const [summaryFailed, setSummaryFailed] = useState(false);

  useEffect(() => {
    let active = true;
    requestJson(SUMMARY_URL, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => {
        writeCachedResponse(SUMMARY_URL, result);
        if (active) setSummary(result.summary);
      })
      .catch(() => {
        if (active) setSummaryFailed(true);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const topVillages = (summary?.top_villages || []).map((row) => [row.village, row.count]);
  const stats = [
    [t("Farmers"), summary?.farmers, "/farmers"],
    [t("Villages"), summary?.villages, "/farmers"],
    [t("Paddy varieties"), summary?.varieties, "/paddy-varieties"],
    [t("Fertilizer units in stock"), summary?.fertilizer_units, "/fertilizers"],
  ];

  const companies = summary?.companies || [];

  return (
    <section className="workspace-dashboard" aria-label={t("Dashboard")}>
      <div className="dash-top">
        <div className="dash-hero">
          <span>{new Date().toLocaleDateString(lang === "te" ? "te-IN-u-nu-latn" : "en-IN", { weekday: "long", day: "numeric", month: "long" })}</span>
          <h1>{t("Welcome back, {name}!", { name: n(user.username) || t("there") })}</h1>
          <p>{t("Here is how your season looks today.")}</p>
          <div className="dash-stats">
            {stats.map(([label, value, href]) => (
              <PageLink key={label} href={href} onNavigate={onNavigate}>
                <strong>{value ?? (summaryFailed ? "—" : <span className="skeleton skeleton-stat" aria-hidden="true" />)}</strong>
                <span>{label}</span>
              </PageLink>
            ))}
          </div>
        </div>
        <div className="dash-villages">
          <h2>{t("Farmers by village")}</h2>
          {topVillages.length ? (
            <ul>
              {topVillages.map(([village, count]) => (
                <li key={village}>
                  <span>{n(village)}</span>
                  <strong>{count}</strong>
                  <i style={{ "--w": `${(count / topVillages[0][1]) * 100}%` }} />
                </li>
              ))}
            </ul>
          ) : (
            summary ? <p>{t("No farmers added yet.")}</p>
            : summaryFailed ? <p className="records-cost-hint" role="alert">{t("Could not load the dashboard summary.")}</p>
            : <SkeletonLines lines={4} label={t("Loading…")} />
          )}
        </div>
      </div>
      {companies.length > 0 && (
        <section className="dash-books" aria-labelledby="dash-books-heading">
          <div className="dash-books-heading">
            <div>
              <span className="workspace-eyebrow">{t("Paddy seed companies")}</span>
              <h2 id="dash-books-heading">{t("Company books")}</h2>
            </div>
            <PageLink className="dash-books-all" href="/paddy-varieties" onNavigate={onNavigate}>
              {t("All varieties")} <span aria-hidden="true">→</span>
            </PageLink>
          </div>
          <div className="catalog-shelf">
            {companies.map((company, index) => (
              <CatalogCover
                key={company.company}
                label={n(company.company)}
                href={`/companies/${companySlug(company.company)}`}
                onNavigate={onNavigate}
                index={index}
              />
            ))}
          </div>
        </section>
      )}
      <CompanyAnalysis token={token} onSignOut={onSignOut} onNavigate={onNavigate} />

      <section className="workspace-records" aria-labelledby="workspace-records-heading">
        <div className="workspace-records-heading">
          <div>
            <span className="workspace-eyebrow">{t("Farmer management")}</span>
            <h2 id="workspace-records-heading">{t("Farmer records")}</h2>
            <p>{t("Choose a record book to browse farmers and manage their entries.")}</p>
          </div>
          <span className="workspace-records-count">{t("5 record books")}</span>
        </div>
        <div className="workspace-record-grid">
          {recordSections.map((section, index) => (
            <PageLink
              className={`workspace-record-card record-${section.key}`}
              href={`/records/${section.key}`}
              onNavigate={onNavigate}
              key={section.key}
            >
              <span className="workspace-record-card-top">
                <span className={`workspace-record-icon icon-${section.key}`} aria-hidden="true">
                  <NavIcon type={section.icon} />
                </span>
                <span className="workspace-record-number">{String(index + 1).padStart(2, "0")}</span>
              </span>
              <span className="workspace-record-copy">
                <strong>{t(section.title)}</strong>
                <span>{t(section.description)}</span>
              </span>
              <span className="workspace-record-action">
                <span>{t("Open record book")}</span>
                <span className="workspace-record-arrow" aria-hidden="true">→</span>
              </span>
            </PageLink>
          ))}
        </div>
      </section>
    </section>
  );
}

export function NavIcon({ type }) {
  const paths = {
    dashboard: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    team: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5V20" /></>,
    farmers: <><circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0M18 4a3 3 0 0 1 2.5 4.7" /></>,
    records: <><path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M14 3v5h5M9 13h7M9 17h7" /></>,
    money: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h3" /><circle cx="16" cy="14" r="2" /></>,
    fertilizer: <><path d="M7 3h10v4l2 2v12H5V9l2-2V3Z" /><path d="M7 7h10M9 13h6M9 17h6" /></>,
    labour: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 8h5M18.5 5.5v5" /></>,
    harvesting: <><path d="M12 21v-9" /><path d="M12 12C12 6 16 3 21 3c0 5-3 9-9 9ZM12 15C12 10 8 7 3 7c0 5 3 8 9 8Z" /></>,
    other: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 6-7" /><path d="M16 6h4v4" /></>,
    varieties: <><path d="M12 21v-9" /><path d="M12 12C12 6 16 3 21 3c0 5-3 9-9 9ZM12 15C12 10 8 7 3 7c0 5 3 8 9 8Z" /></>,
    fertilizers: <><path d="M7 3h10v4l2 2v12H5V9l2-2V3Z" /><path d="M7 7h10M9 13h6M9 17h6" /></>,
    logs: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
  };

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[type] || paths.dashboard}
    </svg>
  );
}
