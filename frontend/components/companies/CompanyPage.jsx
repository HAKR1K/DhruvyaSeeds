import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTable, SkeletonTitle } from "../shared/Skeleton.jsx";
import { readCachedResponse, requestJson, writeCachedResponse } from "../shared/api.js";
import { CatalogCover } from "../shared/CatalogCover.jsx";
import { PageLink } from "../shared/components.jsx";
import { companySlug, paletteVars } from "../shared/companyColors.js";
import { useLanguage } from "../shared/i18n.jsx";
import { CompanyBook, CompanyTabs } from "./CompanyBooks.jsx";
import "./companies.css";
import "../shared/book.css";

const VARIETIES_URL = "/api/paddy-varieties";
const PLANTINGS_URL = "/api/farmers/plantings";

// /companies/<company>            -> the company's varieties, as folders
// /companies/<company>/<variety>  -> the farmers planting that variety
export function CompanyPage({ path, token, onSignOut, onNavigate }) {
  const { t, lang, n } = useLanguage();
  const parts = path.split("/");
  const key = decodeURIComponent(parts[2] || "");
  const varietyKey = parts[3] ? decodeURIComponent(parts[3]).toLowerCase() : null;
  const formatAcres = (value) =>
    Number(value).toLocaleString(lang === "te" ? "te-IN" : undefined, { maximumFractionDigits: 2 });
  const [varieties, setVarieties] = useState(
    () => readCachedResponse(VARIETIES_URL)?.varieties || null,
  );
  const [plantings, setPlantings] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    requestJson(PLANTINGS_URL, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => {
        if (active) setPlantings(result.plantings);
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

  useEffect(() => {
    let active = true;
    requestJson(VARIETIES_URL, { headers: { Authorization: `Bearer ${token}` } })
      .then((result) => {
        writeCachedResponse(VARIETIES_URL, result);
        if (active) setVarieties(result.varieties);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) {
          onSignOut();
          return;
        }
        setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const matches = (varieties || []).filter(
    (item) => item.company_name.trim().toLowerCase() === key,
  );
  const companyName = matches[0]?.company_name.trim() || key;
  const names = matches
    .map((item) => item.variety.trim())
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const companyRows = (plantings || [])
    .filter((row) => row.company_name.trim().toLowerCase() === key)
    .sort(
      (a, b) =>
        a.variety.localeCompare(b.variety, undefined, { numeric: true }) ||
        a.farmer_name.localeCompare(b.farmer_name),
    );
  const totalAcres = companyRows.reduce((sum, row) => sum + Number(row.acres), 0);
  const farmerCount = new Set(companyRows.map((row) => row.farmer_uuid)).size;
  // Per-variety totals, shown on each variety's folder cover.
  const varietyTotals = new Map();
  for (const row of companyRows) {
    const variety = row.variety.trim().toLowerCase();
    const entry = varietyTotals.get(variety) || { acres: 0, farmers: new Set() };
    entry.acres += Number(row.acres);
    entry.farmers.add(row.farmer_uuid);
    varietyTotals.set(variety, entry);
  }
  function coverMeta(name) {
    const entry = varietyTotals.get(name.toLowerCase());
    if (!entry) return t("No farmers yet");
    const farmers = entry.farmers.size;
    return `${farmers} ${farmers === 1 ? t("farmer") : t("farmers")} · ${formatAcres(entry.acres)} ${t("acres")}`;
  }

  const companyHref = `/companies/${companySlug(companyName)}`;

  // ----- A company book: its farmers, fertilizer, labour, harvesting or yield book -----
  // A company opens straight on its Farmers book; the old per-variety covers are no longer linked.
  const bookKind = !parts[3] || parts[3] === "book" ? "farmers" : null;
  if (bookKind) {
    return (
      <CompanyBook
        companyKey={key}
        kind={bookKind}
        token={token}
        onSignOut={onSignOut}
        onNavigate={onNavigate}
      />
    );
  }

  // ----- Variety folder: the farmers planting this variety -----
  if (varietyKey !== null) {
    const varietyName = names.find((name) => name.toLowerCase() === varietyKey) || varietyKey;
    const rows = companyRows
      .filter((row) => row.variety.trim().toLowerCase() === varietyKey)
      .sort((a, b) => a.farmer_name.localeCompare(b.farmer_name));
    const varietyAcres = rows.reduce((sum, row) => sum + Number(row.acres), 0);
    const varietyFarmers = new Set(rows.map((row) => row.farmer_uuid)).size;

    return (
      <section className="catalogue-page book-view" style={paletteVars(companyName)}>
        <PageLink className="catalogue-back" href={companyHref} onNavigate={onNavigate}>
          <span aria-hidden="true">←</span> {n(companyName)}
        </PageLink>

        {error && <p className="catalogue-message" role="alert">{error}</p>}
        {!error && (!varieties || !plantings) && <SkeletonTitle />}
        {!error && (!varieties || !plantings) && (
          <SkeletonTable rows={6} columns={4} label={t("Loading planting records…")} />
        )}

        {varieties && plantings && (
          // An open book: the left page names the variety, the right page lists its farmers.
          <div className="book-spread">
            <header className="book-page book-page-left">
              <span className="catalogue-kicker">
                {n(companyName)} · {t("Variety")}
              </span>
              <h1>{n(varietyName)}</h1>
              <dl className="book-stats">
                <div>
                  <dt>{t("farmers")}</dt>
                  <dd>{varietyFarmers}</dd>
                </div>
                <div>
                  <dt>{t("acres")}</dt>
                  <dd>{formatAcres(varietyAcres)}</dd>
                </div>
              </dl>
            </header>

            <section className="book-page book-page-right" aria-labelledby="variety-farmers-heading">
              <h2 id="variety-farmers-heading">
                {t("Farmers planting {variety}", { variety: n(varietyName) })}
              </h2>
              {rows.length ? (
                <div className="catalogue-table-wrap">
                  <table className="catalogue-table">
                    <thead>
                      <tr>
                        <th scope="col">{t("Farmer")}</th>
                        <th scope="col">{t("Village")}</th>
                        <th scope="col" className="num">{t("Acres")}</th>
                        <th scope="col" className="num">{t("Records")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.farmer_uuid}>
                          <td>
                            {n(row.farmer_name)} <span className="catalogue-muted">{row.farmer_id}</span>
                          </td>
                          <td>{n(row.village)}</td>
                          <td className="num">{formatAcres(row.acres)}</td>
                          <td className="num">
                            <PageLink
                              className="catalogue-records-link"
                              href={`/farmers/${encodeURIComponent(row.farmer_uuid)}/records`}
                              onNavigate={onNavigate}
                            >
                              {t("All records")} <span aria-hidden="true">→</span>
                            </PageLink>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={2}>{t("Total")}</th>
                        <th scope="row" className="num">{formatAcres(varietyAcres)}</th>
                        <th scope="row" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="catalogue-muted">
                  {t("No farmers have planted {variety} yet.", { variety: n(varietyName) })}
                </p>
              )}
            </section>
          </div>
        )}
      </section>
    );
  }

  // ----- Company: its varieties as folders -----
  return (
    <section className="catalogue-page" style={paletteVars(companyName)}>
      <PageLink className="catalogue-back" href="/dashboard" onNavigate={onNavigate}>
        <span aria-hidden="true">←</span> {t("Dashboard")}
      </PageLink>

      {error && <p className="catalogue-message" role="alert">{error}</p>}
      {!error && !varieties && <SkeletonCards count={4} label={t("Loading the catalogue…")} />}

      {varieties && (
        <>
          <header className="catalogue-masthead">
            <div className="catalogue-masthead-text">
              <span className="catalogue-kicker">{t("Seed catalogue")}</span>
              <h1>{n(companyName)}</h1>
              <p>
                {names.length} {names.length === 1 ? t("variety") : t("varieties")}
                {plantings && (
                  <>
                    {" · "}
                    {farmerCount} {farmerCount === 1 ? t("farmer") : t("farmers")}
                    {" · "}
                    {formatAcres(totalAcres)} {t("acres")}
                  </>
                )}
              </p>
            </div>
            <PageLink className="catalogue-manage" href="/paddy-varieties" onNavigate={onNavigate}>
              {t("Manage varieties")} <span aria-hidden="true">→</span>
            </PageLink>
          </header>

          <CompanyTabs companyKey={key} active="varieties" onNavigate={onNavigate} />

          {names.length ? (
            <div className="catalog-shelf" aria-label={t("Varieties from {company}", { company: n(companyName) })}>
              {names.map((name, index) => (
                <CatalogCover
                  key={name}
                  label={n(name)}
                  meta={plantings ? coverMeta(name) : null}
                  href={`${companyHref}/${encodeURIComponent(name.toLowerCase())}`}
                  onNavigate={onNavigate}
                  colorKey={companyName}
                  index={index}
                />
              ))}
            </div>
          ) : (
            <div className="catalogue-empty">
              <strong>{t("No varieties listed for {company} yet.", { company: n(companyName) })}</strong>
              <PageLink className="catalogue-manage" href="/paddy-varieties" onNavigate={onNavigate}>
                {t("Add a variety")} <span aria-hidden="true">→</span>
              </PageLink>
            </div>
          )}

          {error && <p className="catalogue-muted" role="status">{t("Planting records could not be loaded.")}</p>}
          {!error && !plantings && <SkeletonLines lines={2} label={t("Loading planting records…")} />}
        </>
      )}
    </section>
  );
}
