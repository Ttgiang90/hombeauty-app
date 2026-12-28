import { rankStores, requestRankState } from "./rank-settings.js";
/**
 * HÔM BEAUTY APP
 * Customer History - V0.3.4
 */

import { today } from "../utils.js";
import { isProfileVisit, profileAmount, profileRank, serviceMatches, includeVisit } from "./ranks.js";
import { openDB } from "../db.js";

import {
  ValidationError,
  validateId,
  validateDate
} from "../validation.js";

/* CUSTOMER HISTORY SERVICE */

export function createCustomerHistoryService(
  databaseProvider = openDB
) {
  async function getCustomerHistory(id) {
    const customerId = validateId(
      id, "Mã khách hàng"
    );

    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const tx = db.transaction([
        "customers",
        "transactions",
        "transactionItems", ...rankStores
      ], "readonly");

      const readRanks = requestRankState(tx);
      const customerReq = tx
        .objectStore("customers")
        .get(customerId);

      const transactionReq = tx
        .objectStore("transactions")
        .index("customerId")
        .getAll(customerId);

      const itemRequests = new Map();

      let failure;

      tx.onabort = () => reject(
        failure ||
        tx.error ||
        new Error("Không thể đọc lịch sử khách hàng")
      );

      transactionReq.onsuccess = () => {
        try {
          const index = tx
            .objectStore("transactionItems")
            .index("transactionId");

          for (const record of transactionReq.result) {
            if (record.deletedAt) continue;

            itemRequests.set(
              record.id,
              index.getAll(record.id)
            );
          }

        } catch (error) {
          failure = error;
          tx.abort();
        }
      };

      tx.oncomplete = () => {
        try {
          const customer = customerReq.result;

          if (!customer || customer.deletedAt) {
            resolve(null);
            return;
          }

          const transactions =
            transactionReq.result
              .filter(row => !row.deletedAt);

          let totalSpent = 0n;
          const reference = today();
          let visitCount = 0;

          let firstVisitDate = null;
          let lastVisitDate = null;

          const history = [];

          for (const record of transactions) {
            const date = validateDate(
              record.businessDate
            );

            if (![
              "service",
              "card_sale", "collection", "openingDebt",
              "refund"
            ].includes(record.type)) {
              throw new ValidationError(
                "Loại giao dịch chưa được hỗ trợ"
              );
            }

            const netAmount = profileAmount(record);
            if (date <= reference) totalSpent += netAmount;

            const isVisit = isProfileVisit(record, reference);

            if (isVisit) {
              visitCount++;

              if (
                firstVisitDate === null ||
                date < firstVisitDate
              ) {
                firstVisitDate = date;
              }

              if (
                lastVisitDate === null ||
                date > lastVisitDate
              ) {
                lastVisitDate = date;
              }
            }

            const items = (
              itemRequests.get(record.id)
                ?.result || []
            ).filter(row => !row.deletedAt);

            items.sort((a, b) =>
              (a.position ?? 0) -
              (b.position ?? 0) ||
              a.id.localeCompare(b.id)
            );

            history.push({
              transaction: record,
              items,
              netAmount,
              isVisit
            });
          }

          /* NEWEST FIRST */

          history.sort((a, b) =>
            b.transaction.businessDate.localeCompare(
              a.transaction.businessDate
            ) ||

            String(
              b.transaction.createdAt || ""
            ).localeCompare(
              String(a.transaction.createdAt || "")
            ) ||

            a.transaction.id.localeCompare(
              b.transaction.id
            )
          );

          const { rules } = readRanks();
          const matches = serviceMatches(history.flatMap(entry => entry.isVisit ? entry.items : []), rules);
          let matched;
          for (const entry of history) {
            if (entry.isVisit) matched = includeVisit(matched, matches, entry.transaction.id);
          }
          const rank = profileRank(visitCount, customer.isKnownCustomer, totalSpent, rules, matched);
          resolve({
            rank, rankStyle: rules.tiers[rank],
            customer,

            stats: {
              totalSpent,
              visitCount,
              firstVisitDate,
              lastVisitDate,
              transactionCount: history.length
            },

            history
          });

        } catch (error) {
          reject(error);
        }
      };
    });
  }

  return Object.freeze({
    getCustomerHistory
  });
}

export const customerHistory =
  createCustomerHistoryService();

export const getCustomerHistory =
  customerHistory.getCustomerHistory;

/* END CUSTOMER HISTORY */
