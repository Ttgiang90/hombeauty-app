import { nonSale, receivables, setAgreement } from "./receivables.js";
import { applyBenefits, validateBenefits } from "./benefits.js";
import { requestRankState } from "./rank-settings.js";
import { validateRefundUsage, coverVisit, issuePackage } from "./cards.js";
import { syncAppointment } from "./appointment-link.js";
/**
 * HÔM BEAUTY APP
 * Finance Maintenance - V0.3.3
 */

import { guarded, openDB, writeFailure } from "../db.js";
import { nextRevision, operationKey, createId, now, today, sameJson } from "../utils.js";

import {
  appendGiftLines, createFinanceWriter, allocateRevenue, validateRevenue,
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

// Ignore maintenance timestamps and notes. Keep the identity, economics
// and historical names of each line independent of the current catalog.
export function refundBasis(source, items) {
  const { id, customerId, businessDate, receivedAmount, cardId,
    cardUsageId, appointmentId } = source;
  return { id, customerId, businessDate, receivedAmount, cardId,
    cardUsageId, appointmentId,
    items: items.map(({ updatedAt, deletedAt, ...line }) => line) };
}

export function validateRefundDate(value, sourceDate, limit = today()) {
  const date = validateDate(value);
  if (date < validateDate(sourceDate) || date > limit) {
    fail("Ngày hoàn phải từ ngày giao dịch đến hôm nay");
  }
  return date;
}

export function validateRefundAllocations(row, items, soleRefund) {
  const amount = validateMoney(row.receivedAmount, "Tiền hoàn");
  const parts = row.allocations;
  if (!Array.isArray(parts) || parts.length !== items.length ||
      validateMoneyTotal(parts.map(part => part?.amount)) !== amount) {
    fail("Tổng phân bổ hoàn tiền không hợp lệ");
  }
  // Soft deletion retains every sibling. Only a sole refund is certain to
  // have had the full balance on every amount change, regardless of dates.
  const expected = soleRefund && allocateRevenue(items.map(item => item.allocatedRevenue), amount);
  parts.forEach((part, i) => {
    if (part.itemId !== items[i].id || part.amount > items[i].allocatedRevenue ||
        (expected && part.amount !== expected[i])) {
      fail("Phân bổ hoàn tiền không hợp lệ");
    }
  });
}

export function createMaintenanceService(
  databaseProvider = openDB
) {
  /* ATOMIC OPERATIONS */

  async function run(mode, action, project) {
    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const names = [...STORES];
      if (project) names.push("settings", "auditLogs");

      if (mode === "readwrite") {
        names.push("auditLogs");
      }

      const tx = guarded(db, names, mode, reject);
      const data = {};
      const readRanks = project && requestRankState(tx);

      const reads = mode === "readwrite" ? [...STORES,"settings"] : STORES;
      let remaining = reads.length;
      let result;
      let failure;

      tx.oncomplete = () => {
        try { resolve(project ? project(result, { ...data, rules: readRanks().rules }) : result); }
        catch (error) { reject(error); }
      };

      tx.onabort = () => reject(
        failure ||
        tx.error ||
        new Error("Thao tác bị hủy")
      );

      for (const name of reads) {
        const req = tx.objectStore(name).getAll();

        req.onsuccess = () => {
          data[name] = req.result;

          if (--remaining !== 0) return;

          try {
            result = action(tx, data);
          } catch (error) {
            failure = writeFailure(error);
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
    if (!expected || record.updatedAt !== expected) {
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
          row.relatedTransactionId === record.id && !(row.type === "refund" && row.deletedAt)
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
    validateRevenue(getItems(data, record.id), record.receivedAmount);
  }

  // Include deleted refunds so even a create/delete cycle invalidates stale forms.
  function refundState(data, record) {
    const source = record.type === "refund"
      ? find(data, "income", record.relatedTransactionId) : record;
    const history = data.transactions.filter(row =>
      row.type === "refund" && row.relatedTransactionId === source.id);
    const version = JSON.stringify([source.id, source.updatedAt,
      history.map(row => [row.id, row.updatedAt])]);
    const items = getItems(data, source.id).sort((a, b) =>
      a.position - b.position || a.id.localeCompare(b.id));
    const refunded = history.reduce((sum, row) =>
      row.deletedAt ? sum : sum + row.receivedAmount, 0);
    return { source, items, history, version, refunded };
  }

  function writeRefund(tx, data, action, record, input) {
    const creating = action === "create";
    const old = creating ? null : record;
    if (!creating && (old.type !== "refund" ||
        Boolean(old.deletedAt) !== (action === "restore"))) {
      fail("Khoản hoàn đã thay đổi. Vui lòng tải lại.");
    }
    if (old) checkVersion(old, input.expectedUpdatedAt);
    const { source, items, history, version } = refundState(data, record);
    if ((creating && source !== record) || source.deletedAt ||
        source.type !== "service" || source.isVisit !== true || source.relatedTransactionId ||
        (input.relatedTransactionId !== undefined && input.relatedTransactionId !== source.id)) {
      fail("Giao dịch gốc không hợp lệ");
    }
    if ((creating || action === "update") && input.version !== version) {
      fail("Giao dịch đã thay đổi. Vui lòng tải lại.");
    }
    validateCustomerLink(source.customerId, data.customers);
    // Validate the original links without treating its own refunds as
    // external dependencies. The edit path only checks appointment links.
    const linked = { ...data, transactions: data.transactions.filter(row =>
      row.type !== "refund" || row.relatedTransactionId !== source.id) };
    if (source.cardUsageId) validateRefundUsage(linked, source);
    else checkIncome(linked, source);
    syncAppointment(tx, data, audit, "edit", source);
    const basis = refundBasis(source, items);
    const incompatible = () => fail("Giao dịch gốc không còn tương thích");
    const remaining = items.map(item => validateMoney(item.allocatedRevenue, "Doanh thu", true));
    if (validateMoneyTotal(remaining) !== validateMoney(source.receivedAmount)) incompatible();

    const limit = today();
    for (const row of history) {
      if (row.deletedAt && row !== old) continue;
      if (!sameJson(row.refundBasis, basis) || row.customerId !== source.customerId) incompatible();
      validateRefundDate(row.businessDate, source.businessDate, limit);
      validateRefundAllocations(row, items, history.length === 1);
      if (row === old) continue;
      row.allocations.forEach(({ amount }, index) => { remaining[index] -= amount; });
    }
    if (remaining.some((balance, i) => balance < (old?.allocations[i].amount ?? 0))) {
      fail("Dòng dịch vụ không còn đủ số tiền để hoàn");
    }

    const fields = creating || action === "update" ? input : old;
    const receivedAmount = validateMoney(fields.receivedAmount, "Tiền hoàn");
    const businessDate = validateRefundDate(fields.businessDate ?? limit, source.businessDate, limit);
    if (receivedAmount > validateMoneyTotal(remaining)) fail("Vượt số tiền còn được hoàn");
    // Restore the historical split only if every original line still covers it.
    let allocations = old?.allocations;
    if (creating || (action === "update" && old.receivedAmount !== receivedAmount)) {
      const amounts = allocateRevenue(remaining, receivedAmount);
      allocations = items.map((line, i) => ({ itemId: line.id, amount: amounts[i] }));
    }
    const timestamp = old
      ? new Date(Math.max(Date.now(), Date.parse(old.updatedAt) + 1)).toISOString() : now();
    const transaction = {
      id: old?.id ?? operationKey(input), type: "refund", isVisit: false,
      customerId: source.customerId, relatedTransactionId: source.id,
      businessDate, receivedAmount, note: validateOptionalText(fields.note, "Ghi chú"),
      allocations, refundBasis: basis, createdAt: old?.createdAt ?? timestamp,
      updatedAt: timestamp, deletedAt: action === "delete" ? timestamp : null
    };
    if (source.issuedGiftId) validateBenefits({...data,
      transactions:data.transactions.filter(t=>t.id!==transaction.id).concat(transaction)});
    tx.objectStore("transactions")[creating ? "add" : "put"](transaction);
    audit(tx, "transaction", transaction.id, action,
      old && snapshot(data, "income", old), snapshot(data, "income", transaction));
    return transaction;
  }

  function saveRefund(id, input) {
    return run("readwrite", (tx, data) => {
      const record = find(data, "income", id);
      return writeRefund(tx, data, "create", record, input);
    });
  }

  function editRefund(id, input) {
    return run("readwrite", (tx, data) =>
      writeRefund(tx, data, "update", find(data, "income", id), input));
  }

  function getRecord(kind, id, project) {
    return run("readonly", (_, data) => {
      const record = find(data, kind, id);
      const result = snapshot(data, kind, record);
      if (kind === "income") result.refunds = refundState(data, record);
      // Detail permissions must describe the same snapshot as the displayed amounts.
      return result;
    }, project);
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

  function saveDebt(input) {
    return run("readwrite", (tx,data)=>{
      const old=input.id ? find(data,"income",input.id) : null;
      if (old) {
        if (!nonSale(old) || old.deletedAt) fail("Khoản nợ không khả dụng");
        checkVersion(old,input.expectedUpdatedAt);
      }
      const type=old?.type ?? (input.debtId ? "collection" : "openingDebt");
      const customerId=validateCustomerLink(old?.customerId ?? input.customerId,data.customers);
      const businessDate=validateDate(input.businessDate);
      if (businessDate>today()) fail("Không thể ghi trước ngày thực tế");
      if (input.expectedSourceUpdatedAt)
        checkVersion(find(data,"income",old?.debtId ?? input.debtId),input.expectedSourceUpdatedAt);
      const stamp=nextRevision(old);
      const record={
        id:old?.id ?? operationKey(input), type, customerId, businessDate,
        createdAt:old?.createdAt ?? stamp, updatedAt:stamp, deletedAt:null,
        isVisit:false, subtotal:0, note:validateOptionalText(input.note,"Ghi chú"),
        ...(type==="collection" ? {debtId:old?.debtId ?? input.debtId,receivedAmount:input.amount}
          : {openingAmount:input.amount,receivedAmount:0})
      };
      const rows=old ? data.transactions.filter(t=>t.id!==old.id) : data.transactions;
      receivables([...rows,record]);
      tx.objectStore("transactions")[old?"put":"add"](record);
      audit(tx,"transaction",record.id,old?"update":"create",
        old && snapshot(data,"income",old),snapshot(data,"income",record));
      return record;
    });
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
        (!input.items.length && !input.cardId && !input.giftId && !input.grant?.immediate)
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

      for (const gift of original.filter(row => row.giftSession)) {
        const current = items.find(row => row.id === gift.id);
        if (!current || current.quantity !== gift.quantity || current.unitPrice !== 0)
          fail("Giữ nguyên lượt quà 0 đ. Thêm dịch vụ riêng nếu cần thu tiền.");
      }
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

      setAgreement(updated, input.agreedAmount === undefined ? record.agreedAmount : input.agreedAmount);
      if (record.agreedAmount || updated.agreedAmount)
        receivables(data.transactions.map(t=>t.id===id ? updated : t));
      const {buildItem}=createFinanceWriter();
      if (input.sale || input.cardId) {
        if (!customerId || (record.customerId && customerId!==record.customerId) ||
            updated.businessDate!==record.businessDate)
          fail("Chuyển gói cần giữ nguyên ngày và hồ sơ khách.");
        if (data.transactions.some(t=>t.debtId===id || t.relatedTransactionId===id))
          fail("Không thể chuyển loại khi có lịch sử thu nợ hoặc hoàn tiền.");
      }
      if (input.sale) {
        if (record.appointmentId || record.giftId || record.issuedGiftId || input.cardId || input.giftId)
          fail("Không thể chuyển sang bán gói khi đã liên kết lịch hẹn hoặc quyền lợi.");
        if (items.length!==1) fail("Chọn một dòng dịch vụ cho gói.");
        // A sale has one price line. Keep the original quantity in the audit
        // snapshot and use the validated line total, independently of cash paid.
        items[0].quantity=1;
        items[0].unitPrice=items[0].lineTotal;
        updated.type="card_sale";
        updated.isVisit=false;
        issuePackage(tx,data,updated,items[0],{...input.sale,grant:input.grant},audit,buildItem);
      } else {
        if (input.cardId) coverVisit(tx,data,updated,items,input,audit);
        const gifts = applyBenefits(tx,data,updated,input,record);
        if (gifts?.length) appendGiftLines(items,gifts,updated,data,buildItem);
      }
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

        updatedAt: nextRevision(record)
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
        if (record.type === "refund") {
          return writeRefund(tx, data, deleted ? "delete" : "restore", record, { expectedUpdatedAt });
        }
        if (!nonSale(record)) checkIncome(data, record);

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

      if (kind === "income" && (record.agreedAmount || nonSale(record)))
        receivables(data.transactions.map(t=>t.id===id ? updated : t));
      if (kind === "income" && !nonSale(record)) {
        applyBenefits(tx,data,updated,{},record);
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
    saveDebt,
    saveRefund,
    editRefund,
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
