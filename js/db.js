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

let databasePromise = null;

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

      resolve(db);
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
  if (!STORES.includes(storeName)) {
    throw new Error(
      "Nhóm dữ liệu không hợp lệ: " + storeName
    );
  }

  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      storeName,
      mode
    );

    const store = transaction.objectStore(
      storeName
    );

    let request;
    let operationError = null;

    transaction.oncomplete = () => {
      resolve(request?.result);
    };

    transaction.onerror = () => {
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
      operationError = error;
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
