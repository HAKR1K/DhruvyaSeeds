// Fixed, deep catalogue colours. A company keeps the same colour on every page
// because the colour is picked from a hash of its name.
export const companyPalettes = [
  { from: "#3b2f8f", to: "#1c1550", accent: "#6a5bd6", ink: "#2a2170", soft: "#eeecfc" }, // indigo
  { from: "#0e6b66", to: "#06403e", accent: "#14a197", ink: "#0a4f4b", soft: "#e2f6f4" }, // teal
  { from: "#8c2d64", to: "#55173b", accent: "#c24d8c", ink: "#6a1f49", soft: "#fbe9f3" }, // rose
  { from: "#a25414", to: "#6a3209", accent: "#dd8232", ink: "#7a3f0e", soft: "#fdf0e1" }, // amber
  { from: "#1d5a94", to: "#103a63", accent: "#3f8fd6", ink: "#17456f", soft: "#e6f1fb" }, // sea blue
  { from: "#2f7a3a", to: "#1a4d22", accent: "#56b05f", ink: "#24602d", soft: "#e8f6ea" }, // leaf green
];

export function paletteFor(name) {
  let hash = 0;
  for (const ch of String(name).toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return companyPalettes[hash % companyPalettes.length];
}

// CSS custom properties for a company's colours, to set on an element's style.
export function paletteVars(name) {
  const p = paletteFor(name);
  return {
    "--c-from": p.from,
    "--c-to": p.to,
    "--c-accent": p.accent,
    "--c-ink": p.ink,
    "--c-soft": p.soft,
  };
}

// Company names in URLs: lower-case, trimmed, percent-encoded.
export function companySlug(name) {
  return encodeURIComponent(String(name).trim().toLowerCase());
}
