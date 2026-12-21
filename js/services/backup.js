import { benefitKey } from "./benefits.js";
import { personalKey, validatePersonal } from "./personal.js";
import { rankKey, validateRankRow } from "./ranks.js";
import { sharedKey, isPlanKey, validatePlan } from "../plan.js";
import { assistantKey } from "../assistant.js";
import { CONFIG } from "../config.js";
import { openDB } from "../db.js";
import { STORES } from "../migrations.js";

import { checksum, sameJson } from "../utils.js";
import { readBackupFile, checkJson, checkBackupSize } from "./backup-validation.js";
import { backupStores as stores, payloadFor } from "./backup-capacity.js";
export { checksum };

export async function readBackupData(provider = openDB, includeSnapshot = false) {
  const db = await provider();
  return new Promise((resolve, reject) => {
    const names = includeSnapshot ? STORES : stores;
    const tx = db.transaction(names, "readonly");
    const data = {};
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(data);
    for (const name of names) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { data[name] = request.result; };
    }
  });
}

export async function verifiedFile(payload, name) {
  checkJson(payload);
  // A SHA-256 hex digest occupies exactly 64 ASCII bytes. Reject oversize
  // ledgers before allocating the canonical string and WebCrypto buffer.
  const json = JSON.stringify({...payload, checksum:"0".repeat(64)});
  checkBackupSize(new Blob([json]));
  const envelope = JSON.parse(json);
  checkJson(envelope);
  envelope.checksum = await checksum(envelope);
  const file = new File([JSON.stringify(envelope)],name,{type:"application/json"});
  const parsed = await readBackupFile(file);
  if (!sameJson(parsed.envelope.data, payload.data)) {
    throw new Error("Dữ liệu hiện tại không thể chuyển nguyên vẹn sang JSON.");
  }
  return file;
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
  const payload = payloadFor(await readBackupData(),now.toISOString());
  return verifiedFile(payload, backupName(now));
}

export async function createRescue() {
  const now = new Date();
  const db = await openDB();
  const name = backupName(now).replace(CONFIG.BACKUP_PREFIX, "hombeauty-RESCUE-ONLY");
  // Keep one consistent snapshot without a second database-sized JS string.
  const header = {rescueOnly:true, exportedAt:now.toISOString(), appVersion:CONFIG.APP_VERSION};
  const parts = [JSON.stringify(header).slice(0,-1), ',"data":{'];
  await new Promise((resolve,reject) => {
    const tx = db.transaction(stores, "readonly");
    tx.onabort = () => reject(tx.error || Error("Không thể đọc dữ liệu cứu hộ."));
    tx.oncomplete = resolve;
    let index = 0;
    function batch(range) {
      const store = tx.objectStore(stores[index]);
      if (!range) parts.push((index ? "," : "") + JSON.stringify(store.name) + ":[");
      store.getAll(range,128).onsuccess = ({target}) => {
        const rows = target.result;
        if (rows.length) {
          parts.push(new Blob([range ? "," : "",JSON.stringify(rows).slice(1,-1)]));
        }
        if (rows.length === 128) return batch(IDBKeyRange.lowerBound(rows.at(-1)[store.keyPath],true));
        parts.push("]");
        if (++index < stores.length) batch();
      };
    }
    batch();
  });
  return new File([...parts,"}}"], name, {type:"application/json"});
}

// Preserve the exact historic input until a library exists. Preferences and
// the receipt itself remain excluded. Only the saved content affects the hash.
export function businessDigest({settings, ...business}) {
  const gifts = settings?.find(row=>row.key===benefitKey);
  if (gifts) business[benefitKey] = gifts.value;
  const personal = settings?.find(row => row.key === personalKey);
  if (personal) business[personalKey] = validatePersonal(personal);
  const rank = settings?.find(row => row.key === rankKey);
  if (rank) business[rankKey] = validateRankRow(rank).value;
  const library = settings?.find(row => row.key === assistantKey);
  if (library) business[assistantKey] = library.value;
  const shared = settings?.find(row => row.key === sharedKey);
  if (shared) business[sharedKey] = validatePlan(shared).value;
  const plans = settings?.filter(row => row.key !== sharedKey && isPlanKey(row.key)).map(row => validatePlan(row).value);
  if (plans?.length) business.businessPlans = plans.sort((a, b) => a.month < b.month ? -1 : 1);
  return checksum({data:business});
}

export function backupStatus(value, now = Date.now()) {
  if (!value) return "Chưa ghi nhận lần xuất bản sao lưu";
  if (Date.parse(value) > now) return "Thời điểm sao lưu nằm trong tương lai. Hãy kiểm tra đồng hồ.";
  return now - Date.parse(value) > 7 * 86400000
    ? "Đã quá 7 ngày · Nên sao lưu ngay" : "Đã ghi nhận xuất bản sao trong 7 ngày qua";
}
