/**
 * HÔM BEAUTY APP
 * Shared Utilities
 * Version 0.1.0
 */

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
