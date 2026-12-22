// On phones, data tables become a stack of cards. Each cell needs its column name
// to show as a label, so this copies the header text onto the cells (data-label).
// It only sets attributes; it never changes table content.
import "./responsive-tables.css";

function labelTable(table) {
  const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
  if (heads.length === 0) return;
  table.querySelectorAll("tbody tr").forEach((row) => {
    [...row.children].forEach((cell, index) => {
      if (cell.tagName !== "TD" || cell.hasAttribute("colspan")) return;
      const label = heads[index] || "";
      if (cell.dataset.label !== label) cell.dataset.label = label;
    });
  });
}

export function startResponsiveTables() {
  const run = () => document.querySelectorAll("table").forEach(labelTable);
  run();
  // Watch for new rows (search, paging, live updates). Only child-list changes are watched,
  // and this function only changes attributes, so it cannot loop on itself.
  const observer = new MutationObserver(run);
  observer.observe(document.body, { childList: true, subtree: true });
}
