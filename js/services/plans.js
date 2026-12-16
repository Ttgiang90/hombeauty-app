import { guarded, openDB, getById, getAll, writeFailure } from "../db.js";
import { createId, now } from "../utils.js";
import { planKey, isPlanKey, validatePlan } from "../plan.js";

// As for KPI, an empty form opened before a create/delete must go stale.
const clockKey = month => ["planRevision", month];

export async function planState(month) {
  const key = planKey(month);
  const db = await openDB();
  const { row, clock } = await new Promise((resolve, reject) => {
    const tx = db.transaction(["settings", "localState"]);
    const row = tx.objectStore("settings").get(key);
    const clock = tx.objectStore("localState").get(clockKey(month));
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve({ row: row.result, clock: clock.result });
  });
  if (row) validatePlan(row);
  return { row, revision: row?.revision ?? clock ?? null };
}

export async function readPlan(month) {
  const row = await getById("settings", planKey(month));
  return row ? validatePlan(row) : null;
}

export async function earlierPlan(month) {
  const key = planKey(month);
  const row = (await getAll("settings")).filter(row => isPlanKey(row.key) && row.key < key)
    .sort((a, b) => a.key < b.key ? -1 : 1).at(-1);
  return row ? validatePlan(row).value : null;
}

export async function savePlan(month, value, expectedRevision) {
  const key = planKey(month);
  const row = value === null ? null : validatePlan({ key, revision: createId(), updatedAt: now(),
    value: structuredClone(value) });
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, "settings", "readwrite", reject);
    const store = tx.objectStore("settings");
    const local = tx.objectStore("localState");
    const clock = local.get(clockKey(month));
    let failure;
    tx.oncomplete = () => resolve(row);
    tx.onabort = () => reject(failure || tx.error || Error("Không thể lưu dự toán."));
    store.get(key).onsuccess = ({ target }) => {
      try {
        const revision = target.result ? validatePlan(target.result).revision : clock.result ?? null;
        if (revision !== expectedRevision || (!row && !target.result)) {
          throw Error("Dự toán đã thay đổi. Hãy ghi lại nội dung rồi mở lại tháng này.");
        }
        if (row) store.put(row);
        else {
          store.delete(key);
          local.put(createId(), clockKey(month));
        }
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}
