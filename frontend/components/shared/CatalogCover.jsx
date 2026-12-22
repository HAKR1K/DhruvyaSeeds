import React, { useState } from "react";
import { paletteVars } from "./companyColors.js";
import "./catalog.css";

// A glass catalogue cover showing only a name. Pointer movement tilts it (mouse only).
// A plain click swings the cover open, then navigates to href.
export function CatalogCover({ label, meta, href, onNavigate, colorKey, index = 0 }) {
  const [opening, setOpening] = useState(false);

  function open(event) {
    // Let modified clicks (new tab, etc.) and repeat clicks through unchanged.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (opening) return;
    setOpening(true);
    window.setTimeout(() => {
      if (onNavigate) onNavigate(href);
      else window.location.assign(href);
    }, 720);
  }

  return (
    <a
      className={`catalog-cover${opening ? " is-opening" : ""}`}
      href={href}
      onClick={open}
      style={{ ...paletteVars(colorKey || label), "--i": index }}
      aria-busy={opening || undefined}
    >
      <span className="catalog-cover-name">{label}</span>
      {meta && <span className="catalog-cover-meta">{meta}</span>}
    </a>
  );
}
