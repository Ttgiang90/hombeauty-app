/**
 * HÔM BEAUTY APP
 * Database Migrations
 */

export const STORES = Object.freeze([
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
]);

function ensureStores(db) {
  for (const name of STORES) {
    if (!db.objectStoreNames.contains(name)) {
      db.createObjectStore(name, {
        keyPath: name === "settings"
          ? "key"
          : "id"
      });
    }
  }
}

function ensureIndex(
  transaction,
  storeName,
  indexName,
  keyPath,
  unique = false
) {
  const store = transaction.objectStore(
    storeName
  );

  if (!store.indexNames.contains(indexName)) {
    store.createIndex(
      indexName,
      keyPath,
      { unique }
    );
  }
}

function ensureIndexes(transaction) {
  const definitions = [
    ["customers", "name"],
    ["customers", "phone"],

    ["services", "groupId"],
    ["serviceVariants", "serviceId"],

    ["transactions", "businessDate"],
    ["transactions", "customerId"],
    ["transactions", "type"],
    ["transactions", "appointmentId"],
    ["transactions", "relatedTransactionId"],

    ["transactionItems", "transactionId"],
    ["transactionItems", "groupId"],
    ["transactionItems", "serviceId"],
    ["transactionItems", "variantId"],

    ["expenses", "businessDate"],
    ["expenses", "categoryId"],

    ["cards", "customerId"],
    ["cards", "serviceId"],
    ["cards", "saleTransactionId"],

    ["cardUsages", "cardId"],
    ["cardUsages", "transactionId"],
    ["cardUsages", "businessDate"],

    ["appointments", "businessDate"],
    ["appointments", "customerId"],
    ["appointments", "status"],

    ["auditLogs", "entityId"],
    ["auditLogs", "createdAt"],

    ["restoreSnapshots", "createdAt"]
  ];

  for (const [store, field] of definitions) {
    ensureIndex(
      transaction,
      store,
      field,
      field
    );
  }

  ensureIndex(
    transaction,
    "monthlyGoals",
    "month",
    "month",
    true
  );
}

/* SETTINGS MIGRATION */

function migrateSettings(db, transaction) {
  const store = transaction.objectStore(
    "settings"
  );

  if (store.keyPath === "key") {
    return;
  }

  if (store.keyPath !== "id") {
    throw new Error(
      "Unexpected settings keyPath"
    );
  }

  const request = store.getAll();

  request.onsuccess = () => {
    try {
      const records = request.result;
      const usedKeys = new Set();

      const migrated = records.map(record => {
        const key = record.key ?? record.id;

        if (
          typeof key !== "string" ||
          !key.trim() ||
          usedKeys.has(key)
        ) {
          throw new Error(
            "Invalid or duplicate settings key"
          );
        }

        if (
          record.key != null &&
          record.id !== record.key
        ) {
          throw new Error(
            "Conflicting settings identifiers"
          );
        }

        usedKeys.add(key);

        return {
          ...record,
          key
        };
      });

      db.deleteObjectStore("settings");

      const newStore = db.createObjectStore(
        "settings",
        { keyPath: "key" }
      );

      for (const record of migrated) {
        newStore.add(record);
      }

    } catch (error) {
      console.error(
        "Settings migration failed",
        error
      );

      transaction.abort();
    }
  };
}

/* SCHEMA MIGRATIONS */

export function runMigrations(
  db,
  transaction,
  oldVersion,
  newVersion
) {
  if (oldVersion < 1 && newVersion >= 1) {
    ensureStores(db);
  }

  if (oldVersion < 2 && newVersion >= 2) {
    ensureStores(db);
    ensureIndexes(transaction);
    migrateSettings(db, transaction);
  }
  // Local only. Never part of STORES, the portable backup schema.
  if (oldVersion < 3 && newVersion >= 3) {
    db.createObjectStore("localState").add(crypto.randomUUID(), "session");
  }
}

/* END DATABASE MIGRATIONS */
