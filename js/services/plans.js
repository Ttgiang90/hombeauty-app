import { guarded, openDB, getAll, writeFailure } from "../db.js";
import { createId, now } from "../utils.js";
import { sharedKey, isPlanKey, validatePlan } from "../plan.js";

// Resolve legacy backups on read without changing their rows or backup receipts.
// A saved null prevents deleted settings from resurfacing after restore.
function resolvePlan(settings) {
  const shared = settings.find(row => row.key === sharedKey);
  if (shared) {
    validatePlan(shared);
    return { row: shared.value === null ? null : shared, revision: shared.revision };
  }
  const latest = settings.filter(row => isPlanKey(row.key)).map(validatePlan)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.key.localeCompare(a.key))[0];
  if (!latest) return { row: null, revision: null };
  const { month, ...value } = latest.value;
  const row = { ...latest, key: sharedKey, value: { ...value, version: 2 } };
  return { row, revision: latest.revision };
}

export async function planState() {
  return resolvePlan(await getAll("settings"));
}

export async function savePlan(value, expectedRevision) {
  const row = validatePlan({ key: sharedKey, revision: createId(), updatedAt: now(),
    value: structuredClone(value) });
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, "settings", "readwrite", reject);
    const store = tx.objectStore("settings");
    let failure;
    tx.oncomplete = () => resolve(row);
    tx.onabort = () => reject(failure || tx.error || Error("Không thể lưu dự toán."));
    store.getAll().onsuccess = ({ target }) => {
      try {
        const current = resolvePlan(target.result);
        if (current.revision !== expectedRevision || (!value && !current.row)) {
          throw Error("Thiết lập đã thay đổi. Hãy ghi lại nội dung rồi mở lại thiết lập.");
        }
        store.put(row);
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}
