import React, { useEffect, useState } from "react";
import { SkeletonLines, SkeletonCards, SkeletonTitle } from "../shared/Skeleton.jsx";
import { requestJson } from "../shared/api.js";
import { Brand, BrandMark, PageLink } from "../shared/components.jsx";
import { EmployeesPage } from "../employees/EmployeesPage.jsx";
import { EmployeeFarmersPage } from "../employees/EmployeeFarmersPage.jsx";
import { FarmersPage } from "../farmers/FarmersPage.jsx";
import { FarmerRecordsOverview } from "../records/FarmerRecordsOverview.jsx";
import { PaddyVarietiesPage } from "../paddy-varieties/PaddyVarietiesPage.jsx";
import { FertilizersPage } from "../fertilizers/FertilizersPage.jsx";
import { LogsPage } from "../logs/LogsPage.jsx";
import { CompanyPage } from "../companies/CompanyPage.jsx";
import { RecordsPage } from "../records/RecordsPage.jsx";
import { DashboardPage, NavIcon, ProfileMenu } from "./Dashboard.jsx";
import { LanguageToggle, useLanguage } from "../shared/i18n.jsx";

export function AuthenticatedApp({ path, onNavigate }) {
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const token = localStorage.getItem("authToken");

  function signOut() {
    localStorage.removeItem("authToken");
    onNavigate("/login");
  }

  useEffect(() => {
    if (!token) {
      onNavigate("/login");
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError(null);
    async function loadUser() {
      try {
        const result = await requestJson("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active) setUser(result.user);
      } catch (error) {
        if (!active) return;
        if (error.status === 401 || error.status === 404) {
          signOut();
          return;
        }
        setLoadError(
          error.message || t("Unable to connect to the backend server."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    loadUser();
    return () => {
      active = false;
    };
  }, [token, retryCount]);

  if (loading) {
    return (
      <div className="app-shell app-shell-state">
        <main className="surface-card dashboard-content">
          <div className="skeleton-page" aria-label={t("Loading workspace…")}>
            <SkeletonTitle />
            <SkeletonLines lines={3} />
            <SkeletonCards count={6} />
          </div>
        </main>
      </div>
    );
  }

  if (loadError || !user) {
    return (
      <div className="app-shell app-shell-state">
        <main className="surface-card dashboard-content">
          <Brand />
          <h1>{t("Connection error")}</h1>
          <p className="intro">
            {t(loadError || "Unable to load your account right now.")}
          </p>
          <div className="home-cta-group">
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              {t("Retry")}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={signOut}
            >
              {t("Sign out")}
            </button>
          </div>
        </main>
      </div>
    );
  }

  const isOrganizer = user.role === "organizer";
  const navigation = [
    { href: "/dashboard", title: t("Dashboard"), icon: "dashboard" },
    ...(isOrganizer ? [{ href: "/employees", title: t("Employees"), icon: "team" }] : []),
    { href: "/farmers", title: t("Farmers"), icon: "farmers" },
    { href: "/paddy-varieties", title: t("Paddy varieties"), icon: "varieties" },
    { href: "/fertilizers", title: t("Fertilizer warehouse"), icon: "fertilizers" },
    ...(isOrganizer ? [{ href: "/logs", title: t("Logs"), icon: "logs" }] : []),
  ];
  return (
    <div className="app-shell">
      <header className="app-nav">
        <PageLink className="brand-link app-brand" href="/dashboard" onNavigate={onNavigate}>
          <BrandMark />
          <span>Dhruvya Seeds</span>
        </PageLink>
        <nav className="app-links" aria-label={t("Main navigation")}>
          {navigation.map((item) => {
            const isActive =
              path === item.href ||
              (path === "/farmers/commits" && item.href === "/farmers") ||
              (path.startsWith("/employees/") && item.href === "/employees") ||
              (/^\/farmers\/[^/]+\/records$/.test(path) && item.href === "/farmers") ||
              ((path === "/records" || path.startsWith("/records/") || path.startsWith("/companies/")) &&
                item.href === "/dashboard");
            return (
              <PageLink
                className={`app-link${isActive ? " active" : ""}`}
                href={item.href}
                onNavigate={onNavigate}
                key={item.href}
                aria-current={isActive ? "page" : undefined}
              >
                <NavIcon type={item.icon} />
                <span>{item.title}</span>
              </PageLink>
            );
          })}
        </nav>
        <div className="app-nav-tools">
          <LanguageToggle />
          <ProfileMenu user={user} onSignOut={signOut} />
        </div>
      </header>

      <div className="app-main">
        <main className="dashboard-content">
          {path === "/fertilizers" && (
            <div className="app-title">
              <h1>{t("Fertilizer warehouse")}</h1>
              <p>{t("Track purchases, sales, profit and remaining stock.")}</p>
            </div>
          )}
          <div
            key={path === "/records" || path.startsWith("/records/") ? "/records" : path}
            className={
              path === "/records" || path.startsWith("/records/")
                ? "records-page-turn"
                : undefined
            }
          >
            {/^\/companies\/[^/]+\/farmers\/[^/]+$/.test(path) ? (
              <FarmerRecordsOverview
                token={token}
                farmerId={decodeURIComponent(path.split("/")[4] || "")}
                companyKey={decodeURIComponent(path.split("/")[2] || "").trim().toLowerCase()}
                onSignOut={signOut}
                onNavigate={onNavigate}
              />
            ) : /^\/farmers\/[^/]+\/records$/.test(path) ? (
              <FarmerRecordsOverview
                token={token}
                farmerId={decodeURIComponent(path.split("/")[2] || "")}
                onSignOut={signOut}
                onNavigate={onNavigate}
              />
            ) : path.startsWith("/employees/") ? (
              <EmployeeFarmersPage
                token={token}
                employeeId={decodeURIComponent(path.split("/")[2] || "")}
                onSignOut={signOut}
                onNavigate={onNavigate}
              />
            ) : path === "/employees" ? (
              <EmployeesPage
                user={user}
                token={token}
                onSignOut={signOut}
                onNavigate={onNavigate}
              />
            ) : path === "/farmers" || path === "/farmers/commits" ? (
              <FarmersPage
                user={user}
                token={token}
                onSignOut={signOut}
                onNavigate={onNavigate}
                showCommits={path === "/farmers/commits"}
              />
            ) : path.startsWith("/companies/") ? (
              <CompanyPage token={token} path={path} onSignOut={signOut} onNavigate={onNavigate} />
            ) : path === "/paddy-varieties" ? (
              <PaddyVarietiesPage token={token} onSignOut={signOut} />
            ) : path === "/logs" ? (
              <LogsPage token={token} onSignOut={signOut} />
            ) : path === "/fertilizers" ? (
              <FertilizersPage user={user} token={token} onSignOut={signOut} />
            ) : path === "/records" || path.startsWith("/records/") ? (
              <RecordsPage
                user={user}
                path={path}
                token={token}
                onSignOut={signOut}
                onNavigate={onNavigate}
              />
            ) : (
              <DashboardPage user={user} token={token} onNavigate={onNavigate} onSignOut={signOut} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
