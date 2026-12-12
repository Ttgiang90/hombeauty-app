import { sameJson } from "../utils.js";
import { CONFIG } from "../config.js";
import { openDB } from "../db.js";
import { STORES } from "../migrations.js";
import { backupName, checksum, readBackupData } from "./backup.js";
import { readBackupFile, checkJson, checkBackupSize } from "./backup-validation.js";

const stores = STORES.filter(name => name !== "restoreSnapshots");
const snapshotId = "latest";
const keyOf = (name,row) => name === "settings" ? row.key : row.id;
const ordered = (name,rows) => [...rows].sort((a,b) => indexedDB.cmp(keyOf(name,a),keyOf(name,b)));
const counts = data => Object.fromEntries(stores.map(n => [n,data[n].length]));

function atomicReplace(db, incoming, snapshot) {
  const expected = snapshot.payload.data;
  return new Promise((resolve,reject) => {
    // All business stores and the recovery snapshot share the same write lock.
    const tx = db.transaction(STORES, "readwrite", {durability:"strict"});
    let failure, verified = false, result;
    tx.onabort = () => reject(failure || new Error("Khôi phục thất bại. Dữ liệu trước đó được giữ nguyên."));
    tx.oncomplete = () => {
      if (verified) resolve(result);
      else reject(new Error("Không thể xác nhận kết quả khôi phục."));
    };
    function stop(error) {
      failure = error;
      tx.abort();
    }
    // Never await promises or WebCrypto inside an active IDB transaction.
    function collect(callback) {
      let left = stores.length;
      const data = {};
      for (const name of stores) {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => {
          try {
            data[name] = request.result;
            if (--left === 0) callback(data);
          } catch (error) { stop(error); }
        };
      }
    }
    try {
      collect(before => {
        // Detect any intervening write between preview and confirmation.
        if (!stores.every(n => sameJson(before[n], expected[n]))) {
          throw new Error("Dữ liệu đã thay đổi sau khi xem trước. Vui lòng chọn và kiểm tra lại file.");
        }
        const recovery = tx.objectStore("restoreSnapshots");
        recovery.clear();
        recovery.add(snapshot);
        for (const name of stores) {
          const store = tx.objectStore(name);
          store.clear();
          for (const row of incoming[name]) store.add(row);
        }
        // Verify exact records, not only counts, while rollback is still possible.
        collect(after => {
          if (!stores.every(n => sameJson(after[n], ordered(n,incoming[n])))) {
            throw new Error("Dữ liệu kiểm tra sau ghi không khớp. Đã hủy khôi phục.");
          }
          const check = recovery.getAll();
          check.onsuccess = () => {
            try {
              if (check.result.length !== 1 || !sameJson(check.result[0],snapshot)) {
                throw new Error("Không xác nhận được bản dự phòng. Đã hủy khôi phục.");
              }
              verified = true;
              result = { restoredAt:new Date().toISOString(), counts:counts(after) };
            } catch (error) { stop(error); }
          };
        });
      });
    } catch (error) { stop(error); }
  });
}

// Produce exactly the file the recovery button will offer, then run the
// official importer, including its UTF-8 byte limit, digest and business rules.
async function recoveryFile(row) {
  // A SHA-256 hex digest occupies exactly 64 ASCII bytes. Reject oversize
  // ledgers before allocating the canonical string and WebCrypto buffer.
  const json = JSON.stringify({...row.payload, checksum:"0".repeat(64)});
  checkBackupSize(new Blob([json]));
  const envelope = JSON.parse(json);
  checkJson(envelope);
  envelope.checksum = await checksum(envelope);
  const name = backupName(new Date(row.createdAt)).replace(CONFIG.BACKUP_PREFIX,"hombeauty-before-restore");
  const file = new File([JSON.stringify(envelope)],name,{type:"application/json"});
  const parsed = await readBackupFile(file);
  if (!sameJson(parsed.envelope.data, row.payload.data)) {
    throw new Error("Dữ liệu hiện tại không thể chuyển nguyên vẹn sang JSON.");
  }
  return file;
}

export class RecoveryError extends Error {}

// Only validated file contents in a private closure can reach the writer.
// Preparing a preview never writes. Each confirmation is single-use.
export async function prepareRestore(file, provider = openDB) {
  const { envelope, info } = await readBackupFile(file);
  const db = await provider();
  const expected = await readBackupData(() => db);
  // Keep the validated payload private and unchanged until the writer has
  // compared it with the live stores under the lock. Never hash inside IDB.
  const createdAt = new Date().toISOString();
  const snapshot = { id:snapshotId, createdAt, reason:"before_restore", payload:{
    appId:"hombeauty", backupVersion:CONFIG.BACKUP_VERSION, dbVersion:CONFIG.DB_VERSION,
    appVersion:CONFIG.APP_VERSION, exportedAt:createdAt, data:expected
  }};
  try {
    await recoveryFile(snapshot);
  } catch (error) {
    throw new RecoveryError("Không thể nhập lại bản dự phòng của dữ liệu hiện tại. " +
      error.message + ". Đã dừng khôi phục. Dữ liệu chưa thay đổi.");
  }
  let used = false;
  return {
    info, currentCounts:counts(expected),
    async apply() {
      if (used) throw new Error("Vui lòng chọn và kiểm tra lại file.");
      used = true;
      return atomicReplace(db,envelope.data,snapshot);
    }
  };
}

async function readSnapshot(provider) {
  const db = await provider();
  return new Promise((resolve,reject) => {
    const tx = db.transaction("restoreSnapshots","readonly");
    const request = tx.objectStore("restoreSnapshots").get(snapshotId);
    tx.oncomplete = () => resolve(request.result ?? null);
    tx.onabort = () => reject(tx.error || new Error("Không đọc được bản dự phòng."));
  });
}

export async function recoveryStatus(provider = openDB) {
  const row = await readSnapshot(provider);
  return row ? {createdAt:row.createdAt} : null;
}

// Export a standalone JSON, never mark this as a backup of the current ledger.
export async function createRecoveryBackup(provider = openDB) {
  const row = await readSnapshot(provider);
  if (!row) throw new Error("Chưa có bản dự phòng.");
  return recoveryFile(row);
}
