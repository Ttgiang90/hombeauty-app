import { guarded, openDB, writeFailure } from "../db.js";
import { nextRevision } from "../utils.js";
import { initCatalog } from "./catalog.js";
import { rankKey, criteriaKeys, currentRules, defaultRules, validateRankRow } from "./ranks.js";

export const rankStores = ["settings", "serviceGroups", "auditLogs"];

// Old installations generated different UUIDs for the seeded groups. Resolve
// original catalog entries, never historical or current service display labels.
export function requestRankState(tx, editor = false) {
  const saved = tx.objectStore("settings").get(rankKey);
  const origins = new Map();
  let catalog, seed;
  saved.onsuccess = () => {
    if (saved.result && !editor) return;
    seed = tx.objectStore("settings").get("catalogSeedV1");
    catalog = tx.objectStore("serviceGroups").getAll();
    catalog.onsuccess = () => {
      const audit = tx.objectStore("auditLogs").index("entityId");
      for (const group of catalog.result) {
        if (group.createdAt <= seed.result?.updatedAt && group.updatedAt !== group.createdAt) {
          origins.set(group.id, audit.getAll(group.id));
        }
      }
    };
  };
  return () => {
    const groups = (catalog?.result ?? []).sort((a, b) => a.sortOrder - b.sortOrder);
    const ids = groups.filter(group => {
      // catalogSeedV1 assigned slots 3, 4, 5 to Uốn, Duỗi and Nhuộm.
      // Use the original slot only to recover the UUID on legacy installs.
      if (!seed.result?.value || group.createdAt > seed.result.updatedAt) return false;
      const original = group.updatedAt === group.createdAt ? group :
        origins.get(group.id)?.result.find(log => log.entityType === "serviceGroup" &&
          log.action === "create")?.after;
      return [3, 4, 5].includes(original?.sortOrder);
    }).map(group => group.id);
    const defaults = defaultRules(ids);
    const row = saved.result && validateRankRow(saved.result);
    return { groups, defaults, rules: row ? currentRules(row.value) : defaults, revision: row?.updatedAt ?? null };
  };
}

export async function loadRankSettings() {
  await initCatalog();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(rankStores);
    const read = requestRankState(tx, true);
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      try { resolve(read()); } catch (error) { reject(error); }
    };
  });
}

export async function saveRankSettings(value, revision) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, rankStores, "readwrite", reject);
    const store = tx.objectStore("settings");
    const groups = tx.objectStore("serviceGroups").getAll();
    let failure, revisionSaved;
    tx.oncomplete = () => resolve(revisionSaved);
    tx.onabort = () => reject(failure || tx.error || Error("Không thể lưu phân hạng."));
    store.get(rankKey).onsuccess = ({ target }) => {
      try {
        const current = target.result;
        if ((current?.updatedAt ?? null) !== revision) throw Error("Thiết lập đã thay đổi. Hãy mở lại.");
        const row = validateRankRow({ key: rankKey, updatedAt: nextRevision(current), value });
        const available = new Set(groups.result.map(group => group.id));
        for (const key of criteriaKeys) {
          if (value.tiers[key].groupIds?.some(id => !available.has(id))) throw Error("Danh mục đã thay đổi. Hãy mở lại.");
        }
        revisionSaved = row.updatedAt;
        store.put(row);
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}
