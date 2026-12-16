import { formatMoney } from "./utils.js";

// Round only the final display value, keeping the sign even below half a đồng.
export function rounded({ numerator, denominator }, scale = 1n) {
  const magnitude = numerator < 0n ? -numerator : numerator;
  return (magnitude * scale + denominator / 2n) / denominator;
}

export function value(n, count = false) {
  if (n == null) return "—";
  if (count) return n + " ngày";
  if (typeof n !== "object") return formatMoney(n);
  return (n.numerator < 0n ? "-" : "") + formatMoney(rounded(n));
}

export function percentage(n) {
  if (!n) return "";
  const scaled = rounded(n, 10n);
  return `${n.numerator < 0n ? "-" : ""}${scaled / 10n},${scaled % 10n}%`;
}
