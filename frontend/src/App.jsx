import React, { useEffect, useState } from "react";
import { HomePage } from "../components/home/HomePage.jsx";
import { LoginPage, RegistrationPage } from "../components/auth/AuthPages.jsx";
import { AuthenticatedApp } from "../components/workspace/AuthenticatedApp.jsx";
import { LegalPage } from "../components/legal/LegalPage.jsx";

function normalizePath(pathname) {
  const rawPath = pathname.replace(/\/+$/, "") || "/";
  return rawPath.endsWith(".html")
    ? rawPath.slice(0, -".html".length) || "/"
    : rawPath;
}

export default function App() {
  const [path, setPath] = useState(() => normalizePath(window.location.pathname));

  useEffect(() => {
    function handlePopState() {
      setPath(normalizePath(window.location.pathname));
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(target) {
    const url = new URL(target, window.location.origin);
    window.history.pushState({}, "", `${url.pathname}${url.search}`);
    setPath(normalizePath(url.pathname));
    window.scrollTo(0, 0);
  }

  const isFarmerRecords = /^\/farmers\/[^/]+\/records$/.test(path);
  const isFullShell =
    isFarmerRecords ||
    path === "/" ||
    path === "/dashboard" ||
    path === "/employees" ||
    path.startsWith("/employees/") ||
    path === "/farmers" ||
    path === "/farmers/commits" ||
    path === "/records" ||
    path.startsWith("/records/") ||
    path === "/paddy-varieties" ||
    path.startsWith("/companies/") ||
    path === "/fertilizers" ||
    path === "/logs";

  useEffect(() => {
    document.body.className = isFullShell ? "app-body" : "auth-body";
  }, [isFullShell]);

  const isPublicPath = ["/", "/login", "/register", "/privacy", "/terms"].includes(path);
  const signedIn = Boolean(localStorage.getItem("authToken"));
  useEffect(() => {
    if (!isPublicPath && !isFullShell && signedIn) navigate("/dashboard");
  }, [path]);
  if (!isPublicPath && !isFullShell && signedIn) return null;

  if (path === "/") return <HomePage onNavigate={navigate} />;
  if (path === "/register") return <RegistrationPage onNavigate={navigate} />;
  if (path === "/privacy") return <LegalPage page="privacy" onNavigate={navigate} />;
  if (path === "/terms") return <LegalPage page="terms" onNavigate={navigate} />;
  if (
    isFarmerRecords ||
    path === "/dashboard" ||
    path === "/employees" ||
    path.startsWith("/employees/") ||
    path === "/farmers" ||
    path === "/farmers/commits" ||
    path === "/records" ||
    path.startsWith("/records/") ||
    path === "/paddy-varieties" ||
    path.startsWith("/companies/") ||
    path === "/fertilizers" ||
    path === "/logs"
  ) {
    return <AuthenticatedApp path={path} onNavigate={navigate} />;
  }
  return <LoginPage onNavigate={navigate} />;
}
