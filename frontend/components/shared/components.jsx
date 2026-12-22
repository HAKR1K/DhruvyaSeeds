import React from "react";
import { useLanguage } from "./i18n.jsx";

export function PageLink({ href, children, className = "", onNavigate, ...rest }) {
  function handleClick(event) {
    if (
      !onNavigate ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  }

  return (
    <a className={className} href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 21V11m0 0C12 6.5 15.5 3.5 20 3.5c0 4.5-3 7.5-8 7.5Zm0 2c0-4-3.2-6.5-7.5-6.5 0 4 2.8 6.5 7.5 6.5Z"
        />
      </svg>
    </span>
  );
}

export function Brand() {
  return <p className="brand-eyebrow">Dhruvya Seeds</p>;
}

export function Message({ message, onClose }) {
  const { t } = useLanguage();
  if (!message) return null;
  return (
    <p
      className={`message ${message.type}${onClose ? " has-close" : ""}`}
      role={message.type === "error" ? "alert" : "status"}
      aria-live={message.type === "error" ? "assertive" : "polite"}
    >
      <span>{t(message.text)}</span>
      {onClose && (
        <button type="button" className="message-ok" onClick={onClose}>{t("OK")}</button>
      )}
    </p>
  );
}
