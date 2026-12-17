import { rankKey } from "./services/ranks.js";
import { isPlanKey } from "./plan.js";
import { assistantKey } from "./assistant.js";
/**
 * HÔM BEAUTY APP
 * Database Controller
 * Version 0.1
 */

import { CONFIG } from "./config.js";

import {
  STORES,
  runMigrations
} from "./migrations.js";

import { backupStores, capacityKey, measuredWriter } from "./services/backup-capacity.js";

let databasePromise = null;

// Pinned before the screen is mounted. Reopening a connection cannot renew it.
const sessions = new Map();
// Device-only links must not cross a restore, even for identical Admin IDs.
export const deviceSession = () => sessions.get(CONFIG.DB_NAME);
const expired = "Phiên dữ liệu đã hết hiệu lực. Hãy sao chép nội dung chưa lưu và tải lại ứng dụng.";

export function pinSession(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("localState");
    const request = tx.objectStore("localState").get("session");
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      if (!request.result) return reject(new Error(expired));
      if (!sessions.has(db.name)) sessions.set(db.name, request.result);
      resolve(db);
    };
  });
}

export function writeFailure(error) {
  return error?.name === "QuotaExceededError"
    ? new Error("Không đủ dung lượng lưu trữ. Đã hủy ghi. Hãy giải phóng dung lượng và thử lại.")
    : error;
}

// The first request runs before any queued writes. Abort also rolls back
// requests queued synchronously by callers, including adds without a lookup.
export function guarded(db, names, mode, reject) {
  if (mode !== "readwrite") return db.transaction(names, mode);
  return sessionWriter(db, reject, false);
}

export function restoreWriter(db, reject) {
  return sessionWriter(db, reject, true);
}

function sessionWriter(db, reject, restoring) {
  const expected = sessions.get(db.name);
  if (!expected) throw new Error(expired);
  const scope = restoring ? STORES : backupStores;
  const tx = db.transaction([...scope,"localState"], "readwrite", restoring ? {durability:"strict"} : {});
  const warn = detail => globalThis.dispatchEvent?.(new CustomEvent("data-warning", {detail}));
  let capacityError;
  const read = tx.objectStore("localState").get("session");
  let stale = false;
  read.onsuccess = () => {
    if (read.result !== expected) {
      stale = true;
      tx.abort();
    }
  };
  tx.addEventListener("abort", () => {
    const message = stale ? expired : tx.error?.name === "QuotaExceededError"
      ? writeFailure(tx.error).message
      : capacityError;
    if (message) {
      reject(new Error(message));
      warn(message);
    }
  });
  if (restoring) return tx;
  return measuredWriter(tx, error => {
    capacityError = "Đã hủy ghi để bảo đảm có thể sao lưu và khôi phục. " +
      writeFailure(error).message + " Hãy mở Sao lưu dữ liệu và giữ nguyên lịch sử.";
    tx.abort();
  }, warn);
}

// Array keys keep per-month revisions separate from the string session key.
export const goalRevisionKey = month => ["goalRevision", month];

export function rotateSession(tx) {
  // Notify device-only preferences only after replacement and readback commit.
  tx.addEventListener("complete", () => globalThis.dispatchEvent?.(new Event("data-replaced")));
  const local = tx.objectStore("localState");
  local.put(crypto.randomUUID(), "session");
  local.delete(capacityKey);
  // A changed restore starts a new revision history. Clear per-month clocks.
  local.delete(IDBKeyRange.bound(["planRevision", ""], ["planRevision", "\uffff"]));
  local.delete(IDBKeyRange.bound(goalRevisionKey(""), goalRevisionKey("\uffff")));
}

/* OPEN DATABASE */

export function openDB() {
  if (databasePromise) {
    return databasePromise;
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(
      CONFIG.DB_NAME,
      CONFIG.DB_VERSION
    );

    let blocked = false;
    let migrationError = null;

    request.onupgradeneeded = event => {
      const transaction = request.transaction;

      try {
        if (blocked) {
          transaction.abort();
          return;
        }

        runMigrations(
          request.result,
          transaction,
          event.oldVersion,
          event.newVersion
        );

      } catch (error) {
        migrationError = error;
        transaction.abort();
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      if (blocked) {
        db.close();
        return;
      }

      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };

      db.onclose = () => {
        databasePromise = null;
      };

      pinSession(db).then(resolve, error => { db.close(); reject(error); });
    };

    request.onerror = () => {
      reject(
        migrationError ||
        request.error ||
        new Error("Không thể mở cơ sở dữ liệu")
      );
    };

    request.onblocked = () => {
      blocked = true;

      reject(new Error(
        "Cơ sở dữ liệu đang được sử dụng. " +
        "Vui lòng đóng các cửa sổ ứng dụng khác."
      ));
    };

  }).catch(error => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

/* DATABASE OPERATIONS */

async function execute(
  storeName,
  mode,
  action
) {
  if (!STORES.includes(storeName) || (mode === "readwrite" && storeName === "restoreSnapshots")) {
    throw new Error(
      "Nhóm dữ liệu không hợp lệ: " + storeName
    );
  }

  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = guarded(db, storeName, mode, reject);

    const store = transaction.objectStore(
      storeName
    );

    let request;
    let operationError = null;

    transaction.oncomplete = () => {
      resolve(request?.result);
    };

    transaction.onerror = () => {
      if (mode === "readwrite") return;
      reject(
        operationError ||
        transaction.error ||
        request?.error ||
        new Error("Lỗi xử lý dữ liệu")
      );
    };

    transaction.onabort = () => {
      reject(
        operationError ||
        transaction.error ||
        new Error("Giao dịch đã bị hủy")
      );
    };

    try {
      request = action(store);

    } catch (error) {
      operationError = writeFailure(error);
      transaction.abort();
    }
  });
}

/* READ ALL RECORDS */

export function getAll(storeName) {
  return execute(
    storeName,
    "readonly",
    store => store.getAll()
  );
}

/* READ ONE RECORD */

export function getById(storeName, id) {
  return execute(
    storeName,
    "readonly",
    store => store.get(id)
  );
}

/* ADD RECORD */

export function addRecord(
  storeName,
  record
) {
  if (storeName === "settings" && isPlanKey(record?.key)) throw Error("Hãy dùng chức năng lưu dự toán.");
  if (storeName === "settings" && record?.key === rankKey) throw Error("Hãy dùng thiết lập phân hạng.");
  if (storeName === "settings" && record?.key === assistantKey) throw Error("Hãy dùng chức năng lưu Trợ lý.");
  return execute(
    storeName,
    "readwrite",
    store => store.add(record)
  );
}

/* UPDATE RECORD */

export function updateRecord(
  storeName,
  record
) {
  if (storeName === "settings" && isPlanKey(record?.key)) throw Error("Hãy dùng chức năng lưu dự toán.");
  if (storeName === "settings" && record?.key === rankKey) throw Error("Hãy dùng thiết lập phân hạng.");
  if (storeName === "settings" && record?.key === assistantKey) throw Error("Hãy dùng chức năng lưu Trợ lý.");
  if (storeName !== "settings") throw new Error("Hãy dùng chức năng sửa có kiểm tra phiên bản.");
  return execute(
    storeName,
    "readwrite",
    store => store.put(record)
  );
}

/* DELETE RECORD */

export function deleteRecord(
  storeName,
  id
) {
  if (storeName === "settings" && isPlanKey(id)) throw Error("Hãy dùng chức năng lưu dự toán.");
  if (storeName === "settings" && id === rankKey) throw Error("Hãy dùng thiết lập phân hạng.");
  if (storeName === "settings" && id === assistantKey) throw Error("Hãy dùng chức năng lưu Trợ lý.");
  if (storeName !== "settings") throw new Error("Không thể xóa trực tiếp.");
  return execute(
    storeName,
    "readwrite",
    store => store.delete(id)
  );
}

/* STORE INFORMATION */

export function getStoreNames() {
  return [...STORES];
}

/* END DATABASE CONTROLLER */
