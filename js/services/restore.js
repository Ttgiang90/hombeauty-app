import { benefitKey } from "./benefits.js";
import { personalKey } from "./personal.js";
import { sameJson } from "../utils.js";
import { CONFIG } from "../config.js";
import { restoreWriter, openDB, rotateSession, writeFailure } from "../db.js";
import { backupName, verifiedFile, readBackupData } from "./backup.js";
import { readBackupFile } from "./backup-validation.js";
import { backupStores as stores, payloadFor, capacityOf, checkCapacity } from "./backup-capacity.js";

const snapshotId = "latest";
const keyOf = (name,row) => name === "settings" ? row.key : row.id;
const ordered = (name,rows) => [...rows].sort((a,b) => indexedDB.cmp(keyOf(name,a),keyOf(name,b)));
// Only the decision to replace data ignores the export receipt. The
// under-lock comparison with the preview and the readback remain exact.
const comparable = (name,rows) => name === "settings"
  ? rows.filter(row => row.key !== "lastBackupAt") : rows;
const matches = (live, data) => stores.every(n =>
  sameJson(comparable(n,live[n]), ordered(n,comparable(n,data[n]))));
const counts = data => Object.fromEntries(stores.map(n => [n,data[n].length]));

function atomicReplace(db, incoming, snapshot, previous) {
  const expected = snapshot.payload.data;
  return new Promise((resolve,reject) => {
    // All business stores and the recovery snapshot share the same write lock.
    const tx = restoreWriter(db, reject);
    let failure, verified = false, result;
    tx.onabort = () => reject(failure || new Error("Khôi phục thất bại. Dữ liệu trước đó được giữ nguyên."));
    tx.oncomplete = () => {
      if (verified) resolve(result);
      else reject(new Error("Không thể xác nhận kết quả khôi phục."));
    };
    function stop(error) {
      failure = writeFailure(error);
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
      const prior = tx.objectStore("restoreSnapshots").getAll();
      collect(before => {
        // Detect any intervening write between preview and confirmation.
        if (!stores.every(n => sameJson(before[n], expected[n]))) {
          throw new Error("Dữ liệu đã thay đổi sau khi xem trước. Vui lòng chọn và kiểm tra lại file.");
        }
        if (!sameJson(prior.result, previous)) {
          throw new Error("Bản dự phòng đã thay đổi. Hãy kiểm tra lại file.");
        }
        if (matches(before, incoming)) {
          verified = true;
          result = { changed:false };
          return;
        }
        rotateSession(tx);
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
              result = { changed:true, restoredAt:new Date().toISOString(), counts:counts(after) };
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
  const name = backupName(new Date(row.createdAt)).replace(CONFIG.BACKUP_PREFIX,"hombeauty-before-restore");
  return verifiedFile(row.payload, name);
}

export class RecoveryError extends Error {}

// Only validated file contents in a private closure can reach the writer.
// Preparing a preview never writes. Each confirmation is single-use.
export async function prepareRestore(file, provider = openDB) {
  const { envelope, info } = await readBackupFile(file);
  const db = await provider();
  const {restoreSnapshots:previous, ...expected} = await readBackupData(() => db, true);
  const changed = !matches(expected, envelope.data);
  if (expected.settings.some(row => row.key === benefitKey) &&
      !envelope.data.settings.some(row => row.key === benefitKey)) {
    info.warnings.push("File không có dữ liệu quà tặng. Khôi phục sẽ xóa quà và lịch sử nhắc hiện tại.");
  }
  if (expected.settings.some(row => row.key === personalKey) &&
      !envelope.data.settings.some(row => row.key === personalKey)) {
    info.warnings.push("File không có sổ cá nhân. Khôi phục sẽ xóa sổ cá nhân hiện tại.");
  }
  // Keep the validated payload private and unchanged until the writer has
  // compared it with the live stores under the lock. Never hash inside IDB.
  const createdAt = new Date().toISOString();
  const snapshot = { id:snapshotId, revision:crypto.randomUUID(), createdAt, reason:"before_restore",
    payload:payloadFor(expected,createdAt) };
  // A valid older file may grow when exported with today's version or number formatting.
  if (changed) {
    try {
      const warning = checkCapacity(capacityOf(envelope.data));
      if (warning) info.warnings.push(warning);
    } catch (error) {
      throw new RecoveryError("Không thể sao lưu lại dữ liệu sau khôi phục. " + error.message);
    }
  }
  try {
    if (changed) await recoveryFile(snapshot);
  } catch (error) {
    throw new RecoveryError("Không thể nhập lại bản dự phòng của dữ liệu hiện tại. " +
      error.message + ". Đã dừng khôi phục. Dữ liệu chưa thay đổi.");
  }
  let used = false;
  return {
    info, changed, replacesSnapshot:changed && previous.length > 0, currentCounts:counts(expected),
    async apply() {
      if (used) throw new Error("Vui lòng chọn và kiểm tra lại file.");
      used = true;
      return atomicReplace(db,envelope.data,snapshot,previous);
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
