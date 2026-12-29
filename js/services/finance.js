import { setAgreement } from "./receivables.js";
import { applyBenefits } from "./benefits.js";
import { syncAppointment } from "./appointment-link.js";
/**
 * HÔM BEAUTY APP
 * Core Finance Service - V0.3.3
 */

import { guarded, openDB, writeFailure } from "../db.js";
import { operationKey, createId, now } from "../utils.js";

import {
  ValidationError,
  validateDate,
  validateMoney,
  validateMoneyTotal,
  validateQuantity,
  validateId,
  validateOptionalText
} from "../validation.js";

function fail(message) {
  throw new ValidationError(message);
}

/* REVENUE ALLOCATION */

export function allocateRevenue(
  lineTotals, receivedAmount, saved = null
) {
  const received = validateMoney(
    receivedAmount, "Thực thu", true
  );

  const subtotal = validateMoneyTotal(
    lineTotals
  );

  if (subtotal === 0) {
    if (received !== 0) {
      fail("Cần có dịch vụ tính tiền");
    }

    return lineTotals.map(() => 0);
  }

  const denominator = BigInt(subtotal);

  const allocations = lineTotals.map(
    (amount, index) => {
      const numerator =
        BigInt(received) * BigInt(amount);

      return {
        index,
        amount: Number(
          numerator / denominator
        ),
        remainder: numerator % denominator
      };
    }
  );

  const remaining = received -
    allocations.reduce(
      (sum, row) => sum + row.amount, 0
    );

  const ranked = [...allocations].sort(
    (a, b) => {
      if (a.remainder > b.remainder) return -1;
      if (a.remainder < b.remainder) return 1;
      // A prior order may have awarded a tied remainder to another line.
      // Prefer existing winners only within the same remainder class.
      if (saved) return (saved[b.index] - b.amount) - (saved[a.index] - a.amount);
      return a.index - b.index;
    }
  );

  for (let i = 0; i < remaining; i++) {
    ranked[i].amount++;
  }

  return allocations.map(row => row.amount);
}

export function validateRevenue(items, receivedAmount) {
  const saved = items.map(item => validateMoney(item.allocatedRevenue, "Phân bổ", true));
  const expected = allocateRevenue(items.map(item => item.lineTotal), receivedAmount, saved);
  if (saved.some((amount, index) => amount !== expected[index])) {
    fail("Phân bổ doanh thu không hợp lệ");
  }
}

/* LINE TOTAL */

export function calculateLineTotal(
  quantity, unitPrice
) {
  const qty = validateQuantity(quantity);

  const price = validateMoney(
    unitPrice, "Đơn giá", true
  );

  const total = BigInt(qty) * BigInt(price);

  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    fail("Thành tiền vượt giới hạn");
  }

  return Number(total);
}

/* CUSTOMER LINK */

export function validateCustomerLink(
  customerId, records
) {
  const id = validateId(
    customerId, "Khách hàng", true
  );

  if (id === null) return null;

  const customer = records.find(
    row => row.id === id && !row.deletedAt
  );

  if (!customer) {
    fail("Khách hàng không còn khả dụng");
  }

  return id;
}

/* FINANCE SERVICE */

export function createFinanceWriter(
  databaseProvider = openDB
) {
  async function atomic(
    readStores, writeStores, action
  ) {
    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const stores = [...new Set([
        ...readStores,
        ...writeStores,
        "auditLogs"
      ])];

      const tx = guarded(db, stores, "readwrite", reject);

      const data = {};
      let remaining = readStores.length;
      let result;
      let failure;

      tx.oncomplete = () => {
        resolve(result);
        if (stores.includes("cards") || stores.includes("transactions"))
          globalThis.dispatchEvent?.(new Event("benefits-changed"));
      };

      tx.onabort = () => reject(
        failure ||
        tx.error ||
        new Error("Giao dịch bị hủy")
      );

      function execute() {
        try {
          result = action(tx, data);
        } catch (error) {
          failure = writeFailure(error);
          tx.abort();
        }
      }

      if (!remaining) {
        execute();
        return;
      }

      for (const name of readStores) {
        const request = tx
          .objectStore(name)
          .getAll();

        request.onsuccess = () => {
          data[name] = request.result;

          if (--remaining === 0) {
            execute();
          }
        };
      }
    });
  }

  function audit(
    tx, entityType, entityId,
    action, before, after
  ) {
    tx.objectStore("auditLogs").add({
      id: createId(),
      entityType,
      entityId,
      action,
      before: before ?? null,
      after: after ?? null,
      createdAt: now()
    });
  }

  /* SERVICE ITEM */

  function serviceSnapshot(input, catalog) {
    const serviceId = validateId(
      input.serviceId, "Dịch vụ"
    );

    const service = catalog.services.find(
      row => row.id === serviceId
    );

    if (!service?.isActive || service.deletedAt) {
      fail("Dịch vụ không khả dụng");
    }

    const group = catalog.serviceGroups.find(
      row => row.id === service.groupId
    );

    if (!group?.isActive || group.deletedAt) {
      fail("Nhóm dịch vụ không khả dụng");
    }

    const variantId = validateId(
      input.variantId, "Biến thể", true
    );

    let variant = null;

    if (variantId) {
      variant = catalog.serviceVariants.find(
        row =>
          row.id === variantId &&
          row.serviceId === service.id &&
          !row.deletedAt && row.isActive
      );

      if (!variant) {
        fail("Biến thể không khả dụng");
      }
    }

    return { service, variant, snapshot: {
      groupId: group.id,
      serviceId: service.id,
      variantId: variant?.id ?? null,

      groupNameSnapshot: group.name,
      serviceNameSnapshot: service.name,
      variantNameSnapshot: variant?.name ?? null
    } };
  }

  function buildItem(
    input, catalog,
    transactionId, timestamp
  ) {
    const { service, variant, snapshot } = serviceSnapshot(input, catalog);
    const quantity = validateQuantity(
      input.quantity ?? 1
    );

    const unitPrice = validateMoney(
      input.unitPrice ??
      variant?.defaultPrice ??
      service.defaultPrice,
      "Đơn giá", true
    );

    return {
      id: createId(),
      transactionId,

      ...snapshot,
      quantity,
      unitPrice,

      lineTotal: calculateLineTotal(
        quantity, unitPrice
      ),

      allocatedRevenue: 0,
      cardUsageId: null,

      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null
    };
  }

  return { atomic, audit, buildItem, serviceSnapshot };
}

// A supplement is attached to a performed service, never a second sale of it.
// Keep its own description and entitlement ID on the immutable invoice line.
export function appendGiftLines(items, gifts, record, catalog, buildItem) {
  const base = items.find(i=>i.cardUsageId || i.allocatedRevenue>0);
  for (const gift of gifts ?? []) {
    const quantity = gift.id===record.giftId ? (record.giftSessions ?? 1) : gift.immediate;
    let line;
    if (gift.extra) {
      if (!base) fail("Chọn dịch vụ có phí hoặc gói đã trả trước.");
      line = { id:createId(), transactionId:record.id, groupId:base.groupId,
        groupNameSnapshot:base.groupNameSnapshot, serviceId:base.serviceId,
        serviceNameSnapshot:gift.serviceNameSnapshot, variantId:null, variantNameSnapshot:null,
        quantity, unitPrice:0, lineTotal:0, allocatedRevenue:0, cardUsageId:null,
        createdAt:record.updatedAt, updatedAt:record.updatedAt, deletedAt:null, giftSupplement:true };
    } else {
      line = buildItem({serviceId:gift.serviceId,quantity,unitPrice:0},catalog,record.id,record.updatedAt);
    }
    items.push({...line, giftSession:true, giftId:gift.id, position:items.length});
  }
}

export function createFinanceService(
  databaseProvider = openDB
) {
  const { atomic, audit, buildItem } =
    createFinanceWriter(databaseProvider);

  /* CREATE INCOME */

  async function createIncome(input) {
    const businessDate = validateDate(
      input.businessDate
    );

    const note = validateOptionalText(
      input.note, "Ghi chú"
    );

    if (
      !Array.isArray(input.items) ||
      (!input.items.length && !input.giftId && !input.grant?.immediate)
    ) {
      fail("Vui lòng chọn dịch vụ");
    }

    return atomic(
      [
        "serviceGroups",
        "services",
        "serviceVariants",
        "customers",
        ...(input.appointmentId == null ? [] : ["appointments"]),
        ...(input.appointmentId || input.giftId || input.grant ? ["transactions"] : []),
        ...(input.giftId || input.grant ? ["settings","cards"] : [])
      ],
      [
        "transactions",
        "transactionItems"
      ],
      (tx, catalog) => {
        const customerId =
          validateCustomerLink(
            input.customerId,
            catalog.customers
          );

        const timestamp = now();
        const transactionId = operationKey(input);

        const items = input.items.map(
          (item, position) => ({
            ...buildItem(
              item, catalog,
              transactionId, timestamp
            ),
            position
          })
        );

        const totals = items.map(
          item => item.lineTotal
        );

        const subtotal =
          validateMoneyTotal(totals);

        const receivedAmount = validateMoney(
          input.receivedAmount ?? subtotal,
          "Thực thu", true
        );

        const allocations = allocateRevenue(
          totals, receivedAmount
        );

        items.forEach((item, index) => {
          item.allocatedRevenue =
            allocations[index];
        });

        const transaction = {
          id: transactionId,
          customerId,
          businessDate,

          type: "service",
          isVisit: true,

          subtotal,
          receivedAmount,
          note,

          appointmentId: null,
          relatedTransactionId: null,

          createdAt: timestamp,
          updatedAt: timestamp,
          deletedAt: null
        };

        setAgreement(transaction,input.agreedAmount);
        const gifts = applyBenefits(tx,catalog,transaction,input);
        appendGiftLines(items,gifts,transaction,catalog,buildItem);
        syncAppointment(tx, catalog, audit, "create", transaction, input);
        tx.objectStore("transactions")
          .add(transaction);

        for (const item of items) {
          tx.objectStore("transactionItems")
            .add(item);
        }

        audit(
          tx, "transaction",
          transactionId, "create",
          null, { transaction, items }
        );

        return { transaction, items };
      }
    );
  }

  /* CREATE EXPENSE */

  async function createExpense(input) {
    const businessDate = validateDate(
      input.businessDate
    );

    const categoryId = validateId(
      input.categoryId, "Danh mục chi phí"
    );

    const amount = validateMoney(
      input.amount, "Số tiền chi"
    );

    const note = validateOptionalText(
      input.note, "Ghi chú"
    );

    return atomic(
      ["expenseCategories"],
      ["expenses"],
      (tx, data) => {
        const category =
          data.expenseCategories.find(
            row => row.id === categoryId
          );

        if (!category?.isActive) {
          fail("Danh mục chi phí không khả dụng");
        }

        const timestamp = now();

        const expense = {
          id: operationKey(input),
          businessDate,
          categoryId,

          categoryNameSnapshot:
            category.name,

          amount,
          note,

          createdAt: timestamp,
          updatedAt: timestamp,
          deletedAt: null
        };

        tx.objectStore("expenses")
          .add(expense);

        audit(
          tx, "expense", expense.id,
          "create", null, expense
        );

        return expense;
      }
    );
  }

  return Object.freeze({
    createIncome,
    createExpense
  });
}

export const finance = createFinanceService();

export const createIncome =
  finance.createIncome;

export const createExpense =
  finance.createExpense;

/* END CORE FINANCE SERVICE */
