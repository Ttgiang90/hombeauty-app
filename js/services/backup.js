import { CONFIG } from "../config.js";
import { openDB } from "../db.js";
import { STORES } from "../migrations.js";

const stores = STORES.filter(name => name !== "restoreSnapshots");

export async function readBackupData(provider = openDB) {
  const db = await provider();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readonly");
    const data = {};
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(data);
    for (const name of stores) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { data[name] = request.result; };
    }
  });
}

// Write keys directly so numeric-looking keys also follow UTF-16 order.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key =>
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

export function backupName(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CONFIG.TIMEZONE, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${CONFIG.BACKUP_PREFIX}-${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}.json`;
}

export async function createBackup() {
  const now = new Date();
  const payload = {
    appId: "hombeauty",
    backupVersion: CONFIG.BACKUP_VERSION,
    dbVersion: CONFIG.DB_VERSION,
    appVersion: CONFIG.APP_VERSION,
    exportedAt: now.toISOString(),
    data: await readBackupData()
  };
  // Normalize stored values using the same JSON semantics as the file.
  const envelope = JSON.parse(JSON.stringify(payload));
  envelope.checksum = await checksum(envelope);
  return new File([JSON.stringify(envelope)], backupName(now), { type: "application/json" });
}

export function backupStatus(value, now = Date.now()) {
  if (!value) return "Chưa từng sao lưu";
  return now - Date.parse(value) > 7 * 86400000
    ? "Đã quá 7 ngày · Nên sao lưu ngay" : "Đã sao lưu trong 7 ngày qua";
}
