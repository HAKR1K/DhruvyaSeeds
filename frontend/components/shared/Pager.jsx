import React from "react";
import { useState } from "react";
import { useLanguage } from "./i18n.jsx";
import "./pager.css";

export const PAGE_SIZE = 50;

// Client-side paging: slices an already-loaded list. The page resets whenever resetKey changes.
export function usePagination(items, resetKey = "") {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const requested = state.key === resetKey ? state.page : 1;
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const page = Math.min(requested, pageCount);
  const start = (page - 1) * PAGE_SIZE;
  return {
    page,
    pageCount,
    total: items.length,
    start,
    pageItems: items.slice(start, start + PAGE_SIZE),
    setPage: (next) =>
      setState({ key: resetKey, page: Math.max(1, Math.min(next, pageCount)) }),
  };
}

// Prev / next controls with "Showing 51–100 of 1,004". Hidden when everything fits on one page.
export function Pager({ page, pageCount, total, onPage }) {
  const { t, lang } = useLanguage();
  if (pageCount <= 1) return null;
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const format = (value) => value.toLocaleString(lang === "te" ? "te-IN" : "en-IN");
  return (
    <nav className="pager" aria-label={t("Pagination")}>
      <span className="pager-info">
        {t("Showing {from}–{to} of {total}", { from: format(from), to: format(to), total: format(total) })}
      </span>
      <div className="pager-controls">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1}>
          ← {t("Previous")}
        </button>
        <span className="pager-page">{t("Page {page} of {pageCount}", { page: format(page), pageCount: format(pageCount) })}</span>
        <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pageCount}>
          {t("Next")} →
        </button>
      </div>
    </nav>
  );
}
