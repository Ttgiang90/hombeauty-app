import { CONFIG } from "./config.js";

const STORES = [
  "customers",
  "serviceGroups",
  "services",
  "serviceVariants",
  "transactions",
  "transactionItems",
  "expenseCategories",
  "expenses",
  "cards",
  "cardUsages",
  "appointments",
  "monthlyGoals",
  "settings",
  "auditLogs",
  "restoreSnapshots"
];

let databasePromise = null;

export function openDB() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(
      CONFIG.DB_NAME,
      CONFIG.DB_VERSION
    );

    request.onupgradeneeded = () => {
      const db = request.result;

      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, {
            keyPath: "id"
          });
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };

      resolve(db);
    };

    request.onerror = () => {
      reject(request.error);
    };

    request.onblocked = () => {
      console.warn("Database upgrade blocked");
    };
  }).catch(error => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

async function execute(storeName, mode, action) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      storeName,
      mode
    );

    const store = transaction.objectStore(storeName);
    const request = action(store);

    transaction.oncomplete = () => {
      resolve(request.result);
    };

    transaction.onerror = () => {
      reject(transaction.error);
    };

    transaction.onabort = () => {
      reject(transaction.error || new Error(
        "Transaction aborted"
      ));
    };
  });
}

export function getAll(storeName) {
  return execute(
    storeName,
    "readonly",
    store => store.getAll()
  );
}

export function getById(storeName, id) {
  return execute(
    storeName,
    "readonly",
    store => store.get(id)
  );
}

export function addRecord(storeName, record) {
  return execute(
    storeName,
    "readwrite",
    store => store.add(record)
  );
}

export function updateRecord(storeName, record) {
  return execute(
    storeName,
    "readwrite",
    store => store.put(record)
  );
}

export function deleteRecord(storeName, id) {
  return execute(
    storeName,
    "readwrite",
    store => store.delete(id)
  );
}

export function getStoreNames() {
  return [...STORES];
}
