import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { useLanguage } from "./i18n.jsx";
import "./confirm.css";

// In-app confirmation pop-up, used in place of window.confirm.
// askConfirm({ text, confirmLabel, danger }) resolves to true or false.
// Only the buttons and Escape can close it, so a stray tap outside it never loses a choice.
let current = null;
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return current;
}

function settle(value) {
  const finished = current;
  current = null;
  emit();
  finished?.resolve(value);
}

export function askConfirm({ text, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    current = { text, confirmLabel, danger, resolve };
    emit();
  });
}

export function ConfirmHost() {
  const item = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const { t } = useLanguage();
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!item) return undefined;
    cancelRef.current?.focus();
    function onKey(event) {
      if (event.key === "Escape") settle(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item]);

  if (!item) return null;
  return (
    <div className="confirm-backdrop" role="presentation">
      <section
        className="confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-text"
      >
        <p id="confirm-text" className="confirm-text">{item.text}</p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-secondary" ref={cancelRef} onClick={() => settle(false)}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            className={`btn ${item.danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => settle(true)}
          >
            {item.confirmLabel || t("Confirm")}
          </button>
        </div>
      </section>
    </div>
  );
}
