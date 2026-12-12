import { openDB } from "../db.js";
import { createId, now, today } from "../utils.js";
import {
  ValidationError, validateDate, validateId, validateMoney,
  validateMoneyTotal, validateOptionalText, validateQuantity, validateEnum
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

  async function useCard({
    cardId, businessDate = today(), sessionsUsed = 1, note: rawNote,
    upgrade = null, surcharge = 0, extras = [], receivedAmount
  }) {
    validateId(cardId, "Thẻ");
    validateDate(businessDate);
    validateQuantity(sessionsUsed, "Lượt sử dụng");
    validateMoney(surcharge, "Phụ thu", true);
    const note = validateOptionalText(rawNote, "Ghi chú");
    if (!upgrade && surcharge) throw new ValidationError("Chưa chọn dịch vụ nâng cấp");

    // IndexedDB serializes writers across tabs. Read the balance under the same lock.
    return atomic(
      ["cards", "customers", "transactions", "transactionItems", "cardUsages",
        "services", "serviceGroups", "serviceVariants"], [],
      (tx, data) => {
        const card = data.cards.find(row => row.id === cardId);
        if (!card || card.deletedAt) throw new ValidationError("Không tìm thấy thẻ");
        const { customerId, saleTransactionId } = card;
        validateId(customerId, "Chủ thẻ");
        validateCustomerLink(customerId, data.customers);
        validateId(saleTransactionId, "Giao dịch bán");
        const sale = data.transactions.find(row => row.id === saleTransactionId);
        const lines = data.transactionItems.filter(row => row.transactionId === saleTransactionId && !row.deletedAt);
        const [original] = lines;
        if (!sale || sale.deletedAt || sale.type !== "card_sale" || sale.customerId !== customerId ||
            sale.businessDate !== card.purchaseDate || lines.length !== 1 ||
            original.serviceId !== card.serviceId || original.variantId !== card.variantId ||
            original.groupId !== card.groupId || original.quantity !== 1 ||
            original.lineTotal !== sale.subtotal || original.allocatedRevenue !== sale.receivedAmount ||
            original.serviceNameSnapshot !== card.serviceNameSnapshot ||
            original.variantNameSnapshot !== card.variantNameSnapshot ||
            data.cards.some(row => row.id !== cardId && row.saleTransactionId === saleTransactionId)) {
          throw new ValidationError("Liên kết bán thẻ không hợp lệ");
        }
        validateMoney(sale.subtotal, "Giá bán", true);
        validateMoney(sale.receivedAmount, "Thực thu", true);
        if (businessDate < validateDate(card.purchaseDate)) {
          throw new ValidationError("Ngày sử dụng trước ngày mua");
        }
        const summary = calculateCardSummary(card, data.cardUsages, businessDate);
        if (summary.effectiveStatus !== "active" || sessionsUsed > summary.remainingSessions) {
          throw new ValidationError("Thẻ không còn hiệu lực hoặc không đủ lượt");
        }

        const timestamp = now();
        const transactionId = createId();
        const common = { businessDate, note, createdAt: timestamp, updatedAt: timestamp, deletedAt: null };
        const makeItem = input => buildItem(input, data, transactionId, timestamp);
        // The sale snapshot remains valid even when the catalog entry is hidden.
        const covered = upgrade
          ? makeItem({ ...upgrade, quantity: sessionsUsed, unitPrice: 0 })
          : { ...original, id: createId(), transactionId, quantity: sessionsUsed,
              unitPrice: 0, lineTotal: 0, allocatedRevenue: 0, createdAt: timestamp, updatedAt: timestamp };
        const usage = {
          ...common, id: createId(), transactionId, cardId, sessionsUsed,
          serviceId: covered.serviceId, variantId: covered.variantId,
          serviceNameSnapshot: covered.serviceNameSnapshot, variantNameSnapshot: covered.variantNameSnapshot
        };
        covered.cardUsageId = usage.id;
        covered.position = 0;
        const paid = extras.map(makeItem);
        if (surcharge) {
          paid.unshift({ ...makeItem({ ...upgrade, quantity: 1, unitPrice: surcharge }),
            isUpgradeSurcharge: true });
        }
        const totals = paid.map(item => item.lineTotal);
        const subtotal = validateMoneyTotal(totals);
        const actual = receivedAmount === undefined ? subtotal : receivedAmount;
        const allocations = allocateRevenue(totals, actual);
        paid.forEach((item, index) => {
          item.position = index + 1;
          item.allocatedRevenue = allocations[index];
        });
        const items = [covered, ...paid];
        const transaction = {
          ...common, id: transactionId, customerId, type: "service", isVisit: true,
          subtotal, receivedAmount: actual, appointmentId: null, relatedTransactionId: null,
          cardId, cardUsageId: usage.id
        };
        tx.objectStore("transactions").add(transaction);
        for (const item of items) tx.objectStore("transactionItems").add(item);
        tx.objectStore("cardUsages").add(usage);
        audit(tx, "transaction", transactionId, "create", null, { transaction, items });
        audit(tx, "cardUsage", usage.id, "create", null, usage);
        return { transaction, items, usage };
      }
    );
  }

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
    sellCard, useCard,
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

export function cardMessage(card) {
  const days = new Map();
  for (const row of card.usages) {
    if (row.deletedAt || row.cardId !== card.id) continue;
    try { validateDate(row.businessDate); } catch { continue; }
    days.set(row.businessDate, (days.get(row.businessDate) || 0) + row.sessionsUsed);
  }
  const history = [...days.keys()].sort().map(date => {
    const [, month, day] = date.split("-").map(Number);
    const count = days.get(date);
    return day + "/" + month + (count > 1 ? " (×" + count + ")" : "");
  });
  const clean = value => value.replace(/\s+/g, " ").trim();
  const name = [card.serviceNameSnapshot, card.variantNameSnapshot].filter(Boolean).join(" · ");
  const pack = card.purchasedSessions + (card.bonusSessions ? "+" + card.bonusSessions : "");
  const { usedSessions, remainingSessions, totalSessions } = calculateCardSummary(card, card.usages);
  return [
    "❤️ HÔM BEAUTY",
    "KH: " + clean(card.ownerName) + " – Thẻ " + clean(name) + " " + pack,
    "Đã dùng: " + usedSessions + "/" + totalSessions + " lượt",
    "Còn lại: " + remainingSessions + " lượt",
    "Lịch sử: " + (history.join(", ") || (usedSessions ? "Chưa có ngày sử dụng" : "Chưa sử dụng"))
  ].join("\n");
}
