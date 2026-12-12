import { syncAppointment } from "./appointment-link.js";
/**
 * HÔM BEAUTY APP
 * Finance Maintenance - V0.3.3
 */

import { openDB } from "../db.js";
import { createId, now } from "../utils.js";

import {
  allocateRevenue,
  calculateLineTotal,
  validateCustomerLink
} from "./finance.js";

import {
  ValidationError,
  validateId,
  validateDate,
  validateMoney,
  validateMoneyTotal,
  validateQuantity,
  validateOptionalText
} from "../validation.js";

const STORES = [
  "transactions",
  "transactionItems",
  "expenses",
  "expenseCategories",
  "serviceGroups",
  "services",
  "serviceVariants",
  "cards",
  "cardUsages",
  "appointments",
  "customers"
];

function fail(message) {
  throw new ValidationError(message);
}

export function createMaintenanceService(
  databaseProvider = openDB
) {
  /* ATOMIC OPERATIONS */

  async function run(mode, action) {
    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const names = [...STORES];

      if (mode === "readwrite") {
        names.push("auditLogs");
      }

      const tx = db.transaction(names, mode);
      const data = {};

      let remaining = STORES.length;
      let result;
      let failure;

      tx.oncomplete = () => resolve(result);

      tx.onabort = () => reject(
        failure ||
        tx.error ||
        new Error("Thao tác bị hủy")
      );

      for (const name of STORES) {
        const req = tx.objectStore(name).getAll();

        req.onsuccess = () => {
          data[name] = req.result;

          if (--remaining !== 0) return;

          try {
            result = action(tx, data);
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      }
    });
  }

  /* AUDIT */

  function audit(
    tx, type, id, action, before, after
  ) {
    tx.objectStore("auditLogs").add({
      id: createId(),
      entityType: type,
      entityId: id,
      action,
      before,
      after,
      createdAt: now()
    });
  }

  /* FIND RECORD */

  function storeName(kind) {
    if (kind === "income") {
      return "transactions";
    }

    if (kind === "expense") {
      return "expenses";
    }

    fail("Loại giao dịch không hợp lệ");
  }

  function find(data, kind, id) {
    const record = data[storeName(kind)].find(
      row => row.id === validateId(id)
    );

    if (!record) {
      fail("Không tìm thấy giao dịch");
    }

    return record;
  }

  function getItems(data, id) {
    return data.transactionItems.filter(
      row =>
        row.transactionId === id &&
        !row.deletedAt
    );
  }

  function snapshot(data, kind, record) {
    return kind === "income"
      ? {
          transaction: record,
          items: getItems(data, record.id)
        }
      : record;
  }

  /* CONCURRENCY */

  function checkVersion(record, expected) {
    if (
      expected != null &&
      record.updatedAt !== expected
    ) {
      fail(
        "Giao dịch đã thay đổi. " +
        "Vui lòng tải lại."
      );
    }
  }

  /* PROTECT LINKED TRANSACTIONS */

  function checkIncome(data, record) {
    if (
      record.type !== "service" ||
      record.cardId || record.cardUsageId ||
      record.relatedTransactionId ||

      data.transactions.some(
        row =>
          row.relatedTransactionId === record.id
      ) ||

      data.cards.some(
        row =>
          row.saleTransactionId === record.id
      ) ||

      data.cardUsages.some(
        row =>
          row.transactionId === record.id
      ) ||

      data.transactionItems.some(
        row =>
          row.transactionId === record.id &&
          row.cardUsageId
      )
    ) {
      fail(
        "Giao dịch có liên kết đặc biệt. " +
        "Chưa hỗ trợ chỉnh sửa ở phiên bản này."
      );
    }
  }

  /* READ RECORD */

  function getRecord(kind, id) {
    return run("readonly", (_, data) =>
      snapshot(
        data, kind,
        find(data, kind, id)
      )
    );
  }

  /* READ TRASH */

  function listTrash() {
    return run("readonly", (_, data) => {
      const rows = [
        ...data.transactions
          .filter(row => row.deletedAt)
          .map(row => ({
            kind: "income",
            record: row,
            items: getItems(data, row.id)
          })),

        ...data.expenses
          .filter(row => row.deletedAt)
          .map(row => ({
            kind: "expense",
            record: row,
            items: []
          }))
      ];

      return rows.sort((a, b) =>
        b.record.deletedAt.localeCompare(
          a.record.deletedAt
        )
      );
    });
  }

  /* NEW SERVICE LINE */

  function newItem(input, data, id, timestamp) {
    const service = data.services.find(
      row =>
        row.id === validateId(input.serviceId) &&
        row.isActive
    );

    const group = data.serviceGroups.find(
      row =>
        row.id === service?.groupId &&
        row.isActive
    );

    if (!service || !group) {
      fail("Dịch vụ không khả dụng");
    }

    const variantId = validateId(
      input.variantId, "Biến thể", true
    );

    const variant = variantId
      ? data.serviceVariants.find(
          row =>
            row.id === variantId &&
            row.serviceId === service.id &&
            row.isActive
        )
      : null;

    if (variantId && !variant) {
      fail("Biến thể không khả dụng");
    }

    return {
      id: createId(),
      transactionId: id,

      groupId: group.id,
      serviceId: service.id,
      variantId: variant?.id ?? null,

      groupNameSnapshot: group.name,
      serviceNameSnapshot: service.name,
      variantNameSnapshot: variant?.name ?? null,

      quantity: 1,

      unitPrice:
        variant?.defaultPrice ??
        service.defaultPrice,

      cardUsageId: null,

      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null
    };
  }

  /* EDIT INCOME */

  function editIncome(id, input) {
    return run("readwrite", (tx, data) => {
      const record = find(data, "income", id);

      if (record.deletedAt) {
        fail("Cần khôi phục giao dịch trước");
      }

      checkVersion(record, input.expectedUpdatedAt);
      checkIncome(data, record);
      syncAppointment(tx, data, audit, "edit", record);

      const customerId = validateCustomerLink(
        input.customerId === undefined
          ? record.customerId
          : input.customerId,
        data.customers
      );

      const timestamp = new Date(Math.max(Date.now(), (Date.parse(record.updatedAt) || 0) + 1)).toISOString();
      const original = getItems(data, id);

      const before = {
        transaction: record,
        items: original
      };

      if (
        !Array.isArray(input.items) ||
        !input.items.length
      ) {
        fail("Cần ít nhất một dịch vụ");
      }

      const seen = new Set();

      const items = input.items.map(
        (line, position) => {
          let item;

          if (line.id != null) {
            const old = original.find(
              row => row.id === line.id
            );

            if (!old || seen.has(old.id)) {
              fail("Chi tiết dịch vụ không hợp lệ");
            }

            seen.add(old.id);
            item = { ...old };

          } else {
            item = newItem(
              line, data, id, timestamp
            );
          }

          const quantity = validateQuantity(
            line.quantity ?? item.quantity
          );

          const unitPrice = validateMoney(
            line.unitPrice ?? item.unitPrice,
            "Đơn giá", true
          );

          return {
            ...item,
            quantity,
            unitPrice,

            lineTotal: calculateLineTotal(
              quantity, unitPrice
            ),

            position,
            updatedAt: timestamp,
            deletedAt: null
          };
        }
      );

      const totals = items.map(
        row => row.lineTotal
      );

      const subtotal =
        validateMoneyTotal(totals);

      const receivedAmount = validateMoney(
        input.receivedAmount,
        "Thực thu", true
      );

      const allocation = allocateRevenue(
        totals, receivedAmount
      );

      const unchanged =
        original.length === items.length &&
        receivedAmount === record.receivedAmount &&
        items.every(item =>
          original.some(old =>
            old.id === item.id &&
            old.lineTotal === item.lineTotal
          )
        );

      items.forEach((item, index) => {
        item.allocatedRevenue = unchanged
          ? original.find(
              old => old.id === item.id
            ).allocatedRevenue
          : allocation[index];
      });

      const updated = {
        ...record,
        customerId,

        businessDate: validateDate(
          input.businessDate
        ),

        subtotal,
        receivedAmount,

        note: validateOptionalText(
          input.note, "Ghi chú"
        ),

        updatedAt: timestamp
      };

      const itemStore =
        tx.objectStore("transactionItems");

      const retained = new Set(
        items.map(row => row.id)
      );

      for (const old of original) {
        if (!retained.has(old.id)) {
          itemStore.put({
            ...old,
            deletedAt: timestamp,
            updatedAt: timestamp
          });
        }
      }

      items.forEach(
        item => itemStore.put(item)
      );

      tx.objectStore("transactions")
        .put(updated);

      const after = {
        transaction: updated,
        items
      };

      audit(
        tx, "transaction", id,
        "update", before, after
      );

      return after;
    });
  }

  /* EDIT EXPENSE */

  function editExpense(id, input) {
    return run("readwrite", (tx, data) => {
      const record = find(
        data, "expense", id
      );

      if (record.deletedAt) {
        fail("Cần khôi phục khoản chi trước");
      }

      checkVersion(
        record, input.expectedUpdatedAt
      );

      const categoryId = validateId(
        input.categoryId ??
        record.categoryId
      );

      let categoryName =
        record.categoryNameSnapshot;

      if (categoryId !== record.categoryId) {
        const category =
          data.expenseCategories.find(
            row =>
              row.id === categoryId &&
              row.isActive
          );

        if (!category) {
          fail("Danh mục không khả dụng");
        }

        categoryName = category.name;
      }

      const updated = {
        ...record,

        businessDate: validateDate(
          input.businessDate
        ),

        categoryId,

        categoryNameSnapshot: categoryName,

        amount: validateMoney(input.amount),

        note: validateOptionalText(
          input.note, "Ghi chú"
        ),

        updatedAt: now()
      };

      tx.objectStore("expenses").put(updated);

      audit(
        tx, "expense", id,
        "update", record, updated
      );

      return updated;
    });
  }

  /* DELETE AND RESTORE */

  function setDeleted(
    kind, id, deleted, expectedUpdatedAt
  ) {
    return run("readwrite", (tx, data) => {
      const record = find(data, kind, id);

      checkVersion(
        record, expectedUpdatedAt
      );

      if (kind === "income") {
        checkIncome(data, record);

        if (!deleted) {
          validateCustomerLink(
            record.customerId,
            data.customers
          );
        }
      }

      if (
        Boolean(record.deletedAt) === deleted
      ) {
        return record;
      }

      const timestamp = new Date(Math.max(Date.now(), (Date.parse(record.updatedAt) || 0) + 1)).toISOString();

      const updated = {
        ...record,

        deletedAt:
          deleted ? timestamp : null,

        updatedAt: timestamp
      };

      if (kind === "income") {
        syncAppointment(tx, data, audit, deleted ? "delete" : "restore", updated);
      }
      tx.objectStore(storeName(kind)).put(updated);

      audit(
        tx,
        kind === "income"
          ? "transaction"
          : "expense",
        id,
        deleted ? "delete" : "restore",
        snapshot(data, kind, record),
        snapshot(data, kind, updated)
      );

      return updated;
    });
  }

  return Object.freeze({
    getRecord,
    listTrash,
    editIncome,
    editExpense,

    deleteRecord(kind, id, expected) {
      return setDeleted(
        kind, id, true, expected
      );
    },

    restoreRecord(kind, id, expected) {
      return setDeleted(
        kind, id, false, expected
      );
    }
  });
}

export const maintenance =
  createMaintenanceService();

/* END FINANCE MAINTENANCE */
