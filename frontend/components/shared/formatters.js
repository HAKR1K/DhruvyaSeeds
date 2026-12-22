export function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export function formatRecordDate(value) {
  const datePart = typeof value === "string" ? value.slice(0, 10) : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) return "-";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

// Quantity is stored in hours (e.g. 2.5); this shows it as "2 h 30 m".
export function formatHours(hours, units = { hour: "h", minute: "m" }) {
  let whole = Math.floor(Number(hours) || 0);
  let minutes = Math.round(((Number(hours) || 0) - whole) * 60);
  if (minutes === 60) {
    whole += 1;
    minutes = 0;
  }
  return `${whole} ${units.hour} ${minutes} ${units.minute}`;
}
