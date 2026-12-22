import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { translations } from "./translations.js";
import { backendMessagesTe, backendMessagePatterns } from "./backendMessages.js";
import { transliterateToTelugu } from "./transliterate.js";

// English text is the lookup key. Telugu is used only when the user picks it.
const STORAGE_KEY = "appLanguage";
const LanguageContext = createContext(null);

function readStoredLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "te" ? "te" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readStoredLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle("lang-te", lang === "te");
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private windows may block storage; the choice still applies for this visit.
    }
  }, []);

  const value = useMemo(() => {
    const table = lang === "te" ? { ...translations.te, ...backendMessagesTe } : {};
    // Backend messages with a name or id are matched by pattern and keep the captured text as entered.
    const translateText = (text) => {
      if (lang !== "te" || typeof text !== "string") return text;
      if (table[text] !== undefined) return table[text];
      for (const [pattern, replacement] of backendMessagePatterns) {
        if (pattern.test(text)) return text.replace(pattern, replacement);
      }
      return text;
    };
    // t("Hello {name}", { name }) fills placeholders; unknown keys fall back to English.
    const t = (text, vars) => {
      const base = translateText(text);
      if (!vars) return base;
      return base.replace(/\{(\w+)\}/g, (match, name) =>
        vars[name] !== undefined ? String(vars[name]) : match,
      );
    };
    // n(name): a name typed by a user. Shown in Telugu script in Telugu mode; the stored value is unchanged.
    const n = (name) => (lang === "te" ? transliterateToTelugu(name) : name);
    return { lang, setLang, t, n };
  }, [lang, setLang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context) return context;
  // Used outside the provider (should not happen): plain English.
  return { lang: "en", setLang: () => {}, t: (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, n) => (vars[n] ?? m)) : text), n: (name) => name };
}

export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const next = lang === "te" ? "en" : "te";
  return (
    <button
      type="button"
      className="language-toggle"
      onClick={() => setLang(next)}
      aria-label={next === "te" ? "Switch to Telugu" : "Switch to English"}
      title={next === "te" ? "Switch to Telugu" : "Switch to English"}
    >
      {next === "te" ? "తెలుగు" : t("English")}
    </button>
  );
}
