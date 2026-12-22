import React, { useSyncExternalStore } from "react";
import { useLanguage } from "./i18n.jsx";

// Small alert stack shown in the corner. Any module can call notify(); no provider is needed.
// Text is translated when it is drawn, so an alert follows the language the user chose.
const MAX_VISIBLE = 4;
let items = [];
let nextId = 1;
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return items;
}

export function dismissToast(id) {
  items = items.filter((item) => item.id !== id);
  emit();
}

// type: "success" | "error" | "info". duration 0 keeps the alert until dismissed or replaced by the same id.
export function notify({ type = "info", text, duration = 5000, id }) {
  if (!text) return;
  const key = id || `toast-${nextId++}`;
  const item = { id: key, type, text };
  const existing = items.findIndex((entry) => entry.id === key);
  if (existing >= 0) {
    items = items.map((entry, index) => (index === existing ? item : entry));
  } else {
    items = [...items, item].slice(-MAX_VISIBLE);
  }
  emit();
  if (duration > 0) {
    setTimeout(() => dismissToast(key), duration);
  }
}

export function ToastHost() {
  const list = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const { t } = useLanguage();
  if (list.length === 0) return null;
  return (
    <div className="toast-host" aria-live="polite" role="region" aria-label={t("Alerts")}>
      {list.map((item) => (
        <div key={item.id} className={`toast toast-${item.type}`} role={item.type === "error" ? "alert" : "status"}>
          <span className="toast-text">{t(item.text)}</span>
          <button type="button" className="toast-close" onClick={() => dismissToast(item.id)} aria-label={t("Dismiss")}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
