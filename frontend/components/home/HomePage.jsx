import React from "react";
import { BrandMark, PageLink } from "../shared/components.jsx";
import { LanguageToggle, useLanguage } from "../shared/i18n.jsx";
import "./home.css";

// Titles and text are English keys; they are translated when the page renders.
const features = [
  [
    "Five record books",
    "Money, fertilizer, labour, harvesting and yield for each farmer, in one ledger. Loan interest is worked out for you.",
  ],
  [
    "Farmer directory",
    "Farmers grouped by village and searchable by name, farmer ID or phone. Aadhaar and farmer ID stay hidden until you choose to show them.",
  ],
  [
    "Paddy varieties",
    "A seed catalogue organised by company, with the varieties each farmer grows.",
  ],
  [
    "Fertilizer warehouse",
    "Purchases, GST, sales and the stock left for each item.",
  ],
  [
    "Review before it counts",
    "Employees submit new farmers from the field. An organizer approves or rejects each one before it joins the database.",
  ],
];

const steps = [
  [
    "Create an organizer account",
    "Register with a username and phone number. You receive a five-digit Organizer ID.",
  ],
  [
    "Add your team",
    "Create employee logins with the Organizer ID. Assign each seed company to the employee who keeps its books.",
  ],
  [
    "Record the season",
    "Add farmers, record each transaction against its company, and check the company books.",
  ],
];

export function HomePage({ onNavigate }) {
  const { t } = useLanguage();
  const isSignedIn = Boolean(localStorage.getItem("authToken"));
  const primary = isSignedIn
    ? ["/dashboard", "Open dashboard"]
    : ["/register", "Create an organizer account"];

  return (
    <div className="lp">
      <header className="lp-nav">
        <PageLink className="lp-brand" href="/" onNavigate={onNavigate}>
          <BrandMark />
          <span>Dhruvya Seeds</span>
        </PageLink>
        <nav aria-label={t("Primary actions")}>
          <LanguageToggle />
          {!isSignedIn && (
            <PageLink className="lp-link" href="/login" onNavigate={onNavigate}>
              {t("Sign in")}
            </PageLink>
          )}
          <PageLink className="lp-btn small" href={primary[0]} onNavigate={onNavigate}>
            {isSignedIn ? t("Dashboard") : t("Register")}
          </PageLink>
        </nav>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-copy">
            <h1>{t("Farmer ledgers and stock for seed companies")}</h1>
            <p>
              {t("Record each farmer's loans, fertilizer, labour, harvesting and yield for every seed company they grow. Money is kept in one shared ledger.")}
            </p>
            <div className="lp-actions">
              <PageLink className="lp-btn" href={primary[0]} onNavigate={onNavigate}>
                {t(primary[1])}
              </PageLink>
              {!isSignedIn && (
                <PageLink className="lp-btn ghost" href="/login" onNavigate={onNavigate}>
                  {t("I have an account")}
                </PageLink>
              )}
            </div>
          </div>
          <div className="lp-3d" aria-hidden="true">
            <span className="lp-seed lp-seed-1" />
            <span className="lp-seed lp-seed-2" />
            <span className="lp-seed lp-seed-3" />
            <span className="lp-seed lp-seed-4" />
            <span className="lp-seed lp-seed-5" />
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-features">
          <h2 id="lp-features">{t("What the workspace does")}</h2>
          <div className="lp-features">
            {features.map(([title, text]) => (
              <article key={title}>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-steps">
          <h2 id="lp-steps">{t("Set up in three steps")}</h2>
          <ol className="lp-steps">
            {steps.map(([title, text], index) => (
              <li key={title}>
                <span className="lp-step-number">{index + 1}</span>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-cta">
          <h2>{t("Ready to set up your organization?")}</h2>
          <PageLink className="lp-btn" href={primary[0]} onNavigate={onNavigate}>
            {t(primary[1])}
          </PageLink>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© 2026 Dhruvya Seeds</span>
        <nav aria-label={t("Legal")}>
          <PageLink href="/privacy" onNavigate={onNavigate}>{t("Privacy policy")}</PageLink>
          <PageLink href="/terms" onNavigate={onNavigate}>{t("Terms and conditions")}</PageLink>
        </nav>
      </footer>
    </div>
  );
}
