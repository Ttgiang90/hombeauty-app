/**
 * HÔM BEAUTY APP
 * Shared Utilities
 * Version 0.1.0
 */

import { validateId } from "./validation.js";
import { CONFIG } from "./config.js";

export function formatMoney(amount = 0) {
  return new Intl.NumberFormat(CONFIG.LOCALE, {
    style: "currency",
    currency: CONFIG.CURRENCY,
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatNumber(value = 0) {
  return new Intl.NumberFormat(CONFIG.LOCALE)
    .format(value);
}

export function dateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CONFIG.TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const get = type =>
    parts.find(part => part.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function today() {
  return dateKey();
}

export function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(CONFIG.LOCALE, {
    timeZone: CONFIG.TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

export function createId() {
  return crypto.randomUUID();
}

// Reuse the primary key for retries of one form. IDB add() rejects duplicates.
export function operationKey(input) {
  return input.operationId == null ? createId() : validateId(input.operationId);
}

export function nextRevision(previous) {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString();
}

export function now() {
  return new Date().toISOString();
}

export function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function isValidMoney(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function sum(values = []) {
  return values.reduce((total, value) => {
    return total + value;
  }, 0);
}

// JSON object order is immaterial. Optional undefined properties are omitted,
// but explicit nulls and array positions carry information.
export function sameJson(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!sameJson(a[i] ?? null, b[i] ?? null)) return false;
    }
    return true;
  }
  if (Object.getPrototypeOf(a) !== Object.prototype ||
      Object.getPrototypeOf(b) !== Object.prototype) return false;
  const keys = obj => Object.keys(obj).filter(k => obj[k] !== undefined);
  const left = keys(a);
  return left.length === keys(b).length &&
    left.every(k => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
}

// Write keys directly so numeric-looking keys also follow UTF-16 order.
// Match JSON for optional fields in live IndexedDB rows (including audit
// images). These cases cannot occur in parsed v1 files.
function canonical(value) {
  if (Array.isArray(value)) return "[" + Array.from(value, item => canonical(item ?? null)).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key =>
      JSON.stringify(key) + ":" + canonical(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

export async function checksum({ checksum: ignored, ...payload }) {
  const bytes = new TextEncoder().encode(canonical(payload));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
