import React, { useState } from "react";
import { requestJson } from "../shared/api.js";
import { Brand, BrandMark, Message, PageLink } from "../shared/components.jsx";
import { LanguageToggle, useLanguage } from "../shared/i18n.jsx";
import "./auth.css";

export function AuthLayout({ children, onNavigate }) {
  const { t } = useLanguage();
  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <PageLink className="brand-link" href="/" onNavigate={onNavigate}>
          <BrandMark />
          <span>Dhruvya Seeds</span>
        </PageLink>
        <div className="app-nav-tools">
          <LanguageToggle />
          <PageLink className="nav-link" href="/" onNavigate={onNavigate}>
            {t("Home")}
          </PageLink>
        </div>
      </header>
      <div className="auth-center">{children}</div>
    </div>
  );
}

export function RegistrationPage({ onNavigate }) {
  const { t } = useLanguage();
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    try {
      await requestJson("/api/auth/register/organizer", {
        method: "POST",
        body: JSON.stringify({
          username: form.get("username").trim(),
          phoneNumber: form.get("phoneNumber").trim(),
          password: form.get("password"),
        }),
      });
      onNavigate("/login?registered=1");
      return;
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout onNavigate={onNavigate}>
      <main className="surface-card auth-card">
        <Brand />
        <h1>{t("Register as an Organizer")}</h1>
        <p className="intro">
          {t("Enter a username and phone number. Your five-digit Organizer ID is generated and saved automatically.")}
        </p>
        <form onSubmit={handleSubmit}>
          <label>
            {t("Username")}
            <input
              name="username"
              autoComplete="username"
              required
              minLength="3"
              maxLength="50"
            />
          </label>
          <label>
            {t("Phone number")}
            <input
              name="phoneNumber"
              type="tel"
              autoComplete="tel"
              required
              minLength="5"
              maxLength="30"
            />
          </label>
          <label>
            {t("Password")}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength="8"
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? t("Creating account…") : t("Create Organizer account")}
          </button>
        </form>
        <Message message={message} />
        <p className="switch">
          {t("Already registered?")}{" "}
          <PageLink href="/login" onNavigate={onNavigate}>
            {t("Sign in")}
          </PageLink>
        </p>
      </main>
    </AuthLayout>
  );
}

export function LoginPage({ onNavigate }) {
  const { t } = useLanguage();
  const [role, setRole] = useState("organizer");
  const [message, setMessage] = useState(() =>
    new URLSearchParams(window.location.search).get("registered") === "1"
      ? {
          type: "success",
          text: t("Organizer account created. Sign in to continue."),
        }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const isEmployee = role === "employee";

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const identifier = form.get("identifier").trim();
    const payload = { identifier, password: form.get("password") };

    if (isEmployee) {
      payload.username = identifier;
      payload.organizerId = form.get("organizerId").trim();
    }

    try {
      const result = await requestJson("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      localStorage.setItem("authToken", result.token);
      onNavigate("/dashboard");
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout onNavigate={onNavigate}>
      <main className="surface-card auth-card">
        <Brand />
        <h1>{t("Welcome back")}</h1>
        <p className="intro">
          {t("Organizers use a username or phone number. Employees also need their Organizer ID.")}
        </p>
        <form onSubmit={handleSubmit}>
          <label>
            {t("Account type")}
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="organizer">{t("Organizer")}</option>
              <option value="employee">{t("Employee")}</option>
            </select>
          </label>
          {isEmployee && (
            <label>
              {t("Organizer ID")}
              <input name="organizerId" autoComplete="off" required />
            </label>
          )}
          <label>
            {isEmployee ? t("Employee username") : t("Username or phone number")}
            <input
              name="identifier"
              autoComplete="username"
              placeholder={
                isEmployee ? t("Employee username") : t("Username or phone number")
              }
              required
            />
          </label>
          <label>
            {t("Password")}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? t("Signing in…") : t("Sign in")}
          </button>
        </form>
        <Message message={message} />
        <p className="switch">
          {t("Need an Organizer account?")}{" "}
          <PageLink href="/register" onNavigate={onNavigate}>
            {t("Register here")}
          </PageLink>
        </p>
      </main>
    </AuthLayout>
  );
}
