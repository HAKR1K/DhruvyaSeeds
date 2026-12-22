import React, { useEffect, useRef, useState } from "react";
import "./RecordBookButton.css";

// Book button. A click flips the book open in 3D, then calls onOpen.
// compact: an icon button whose label appears on hover or keyboard focus.
export function RecordBookButton({ label, onOpen, compact = false }) {
  const [opening, setOpening] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  function handleClick() {
    if (opening) return;
    setOpening(true);
    timer.current = setTimeout(onOpen, 480);
  }

  const className = `record-book-button${compact ? " is-compact" : ""}${opening ? " is-opening" : ""}`;
  return (
    <button type="button" className={className} onClick={handleClick} disabled={opening} aria-label={compact ? label : undefined}>
      <span className="record-book-mark" aria-hidden="true">
        <svg className="record-book-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 5.5C5.5 4.3 8.5 4.3 12 6.2c3.5-1.9 6.5-1.9 9-.7v13c-2.5-1.2-5.5-1.2-9 .7-3.5-1.9-6.5-1.9-9-.7z" />
          <path d="M12 6.2v13" />
        </svg>
      </span>
      <span className="record-book-label">{label}</span>
    </button>
  );
}
