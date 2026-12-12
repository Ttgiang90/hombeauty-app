import { openDB } from "../db.js";
import { createId, now, today } from "../utils.js";
import {
  ValidationError, validateDate, validateId, validateMoney,
  validateOptionalText, validateQuantity, validateEnum
} from "../validation.js";
import {
  allocateRevenue, createFinanceWriter, validateCustomerLink
} from "./finance.js";

function totalSessions(purchased, bonus) {
  return validateQuantity(
    validateQuantity(purchased, "Lượt mua") +
    validateQuantity(bonus, "Lượt tặng", true),
    "Tổng lượt"
  );
}

export function calculateCardSummary(card, usages, date = today()) {
  validateDate(date);
  validateEnum(card.status, ["active", "cancelled"], "Trạng thái");
  if (card.expiryDate !== null) validateDate(card.expiryDate);

  const total = totalSessions(card.purchasedSessions, card.bonusSessions);
  let used = validateQuantity(card.openingUsedSessions, "Lượt cũ", true);
  for (const usage of usages) {
    if (usage.cardId !== card.id || usage.deletedAt) continue;
    used = validateQuantity(
      used + validateQuantity(usage.sessionsUsed, "Lượt sử dụng"),
      "Đã dùng"
    );
  }
  const remaining = validateQuantity(total - used, "Còn lại", true);
  let effectiveStatus = "active";
  if (card.status === "cancelled") effectiveStatus = "cancelled";
  else if (!remaining) effectiveStatus = "exhausted";
  else if (card.expiryDate && date > card.expiryDate) effectiveStatus = "expired";

  return {
    totalSessions: total, usedSessions: used,
    remainingSessions: remaining, effectiveStatus
  };
}

export function createCardService(databaseProvider = openDB) {
  const { atomic, audit, buildItem } = createFinanceWriter(databaseProvider);

  async function sellCard(input) {
    const {
      customerId, serviceId, variantId, purchasedSessions,
      bonusSessions = 0, openingUsedSessions = 0,
      expiryDate = null, businessDate, salePrice, receivedAmount = salePrice
    } = input;
    validateId(customerId, "Khách hàng");
    validateDate(businessDate);
    if (expiryDate !== null && validateDate(expiryDate) < businessDate) {
      throw new ValidationError("Ngày hết hạn trước ngày bán");
    }
    totalSessions(purchasedSessions, bonusSessions);
    if (openingUsedSessions !== 0) {
      throw new ValidationError("Thẻ bán mới chưa sử dụng lượt");
    }
    const note = validateOptionalText(input.note, "Ghi chú");
    validateMoney(salePrice, "Giá bán", true);
    const [allocatedRevenue] = allocateRevenue([salePrice], receivedAmount);

    return atomic(
      ["customers", "serviceGroups", "services", "serviceVariants"],
      ["cards", "transactions", "transactionItems"],
      (tx, catalog) => {
        validateCustomerLink(customerId, catalog.customers);
        const timestamp = now();
        const transactionId = createId();
        const item = buildItem(
          { serviceId, variantId, unitPrice: salePrice },
          catalog, transactionId, timestamp
        );
        item.position = 0;
        item.allocatedRevenue = allocatedRevenue;

        const common = { customerId, note, createdAt: timestamp, updatedAt: timestamp };
        const transaction = {
          ...common, id: transactionId, type: "card_sale", isVisit: false,
          businessDate, subtotal: salePrice, receivedAmount,
          appointmentId: null, relatedTransactionId: null, deletedAt: null
        };
        const card = {
          ...common, id: createId(), saleTransactionId: transactionId,
          groupId: item.groupId, serviceId: item.serviceId, variantId: item.variantId,
          serviceNameSnapshot: item.serviceNameSnapshot,
          variantNameSnapshot: item.variantNameSnapshot,
          purchasedSessions, bonusSessions, openingUsedSessions,
          purchaseDate: businessDate, expiryDate, isTransferred: false, status: "active"
        };

        tx.objectStore("cards").add(card);
        tx.objectStore("transactions").add(transaction);
        tx.objectStore("transactionItems").add(item);
        const sale = { transaction, items: [item] };
        audit(tx, "transaction", transactionId, "create", null, sale);
        audit(tx, "card", card.id, "create", null, card);
        return { card, ...sale };
      }
    );
  }

  // Read cards and usages in the same snapshot. Use the cardId index
  // for targeted queries and a single scan for the entire list.
  async function readCards(filter, date = today()) {
    validateDate(date);
    const db = await databaseProvider();
    return new Promise((resolve, reject) => {
      const detail = filter.id || filter.saleId;
      const stores = ["cards", "cardUsages"];
      if (detail) stores.push("transactions", "customers");
      const tx = db.transaction(stores);
      let owner, sale;
      const cards = tx.objectStore("cards");
      const usages = tx.objectStore("cardUsages");
      const request = filter.saleId
        ? cards.index("saleTransactionId").getAll(filter.saleId)
        : filter.customerId
        ? cards.index("customerId").getAll(filter.customerId)
        : cards.getAll(filter.id);
      const byCard = new Map();
      request.onsuccess = () => {
        if (detail && request.result.length === 1) {
          const [card] = request.result;
          if (card.customerId) owner = tx.objectStore("customers").get(card.customerId);
          if (card.saleTransactionId) sale = tx.objectStore("transactions").get(card.saleTransactionId);
        }
        if (detail || filter.customerId) {
          for (const card of request.result) {
            const rows = usages.index("cardId").getAll(card.id);
            rows.onsuccess = () => byCard.set(card.id, rows.result);
          }
        } else {
          const rows = usages.getAll();
          rows.onsuccess = () => {
            for (const row of rows.result) {
              if (!byCard.has(row.cardId)) byCard.set(row.cardId, []);
              byCard.get(row.cardId).push(row);
            }
          };
        }
      };
      tx.onabort = () => reject(tx.error || new Error("Không đọc được thẻ"));
      tx.oncomplete = () => {
        try {
          const result = request.result.map(card => ({
            ...card, ...calculateCardSummary(card, byCard.get(card.id) || [], date)
          }));
          if (detail && result.length) {
            const [card] = result;
            const transaction = sale?.result;
            if (result.length !== 1 || !owner?.result || owner.result.deletedAt ||
                !transaction || transaction.deletedAt || transaction.type !== "card_sale" ||
                transaction.customerId !== card.customerId || transaction.businessDate !== card.purchaseDate) {
              throw new ValidationError("Liên kết thẻ không hợp lệ");
            }
            card.ownerName = owner.result.name;
            card.salePrice = validateMoney(transaction.subtotal, "Giá bán", true);
            card.receivedAmount = validateMoney(transaction.receivedAmount, "Thực thu", true);
            card.usages = (byCard.get(card.id) || []).filter(row => !row.deletedAt);
          }
          resolve(result.sort((a, b) =>
            Number(a.effectiveStatus !== "active") - Number(b.effectiveStatus !== "active") ||
            Number(!a.remainingSessions) - Number(!b.remainingSessions) ||
            String(a.purchaseDate || "").localeCompare(b.purchaseDate || "") ||
            String(a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id)
          ));
        } catch (error) {
          reject(error);
        }
      };
    });
  }

  return Object.freeze({
    sellCard,
    listCards: date => readCards({}, date),
    async listCustomerCards(customerId, date) {
      return readCards({ customerId: validateId(customerId, "Khách hàng") }, date);
    },
    async getCardBySale(saleId, date) {
      const rows = await readCards({ saleId: validateId(saleId, "Giao dịch") }, date);
      return rows[0] ?? null;
    },
    async getCard(id, date) {
      const rows = await readCards({ id: validateId(id, "Thẻ") }, date);
      return rows[0] ?? null;
    }
  });
}

export const cards = createCardService();
