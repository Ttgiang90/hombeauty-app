import { validateBoolean, validateMoney, validateQuantity } from "../validation.js";

export const ranks = {
  new: "Mới", potential: "Tiềm năng", returning: "Quay lại", regular: "Quen",
  loyal: "Thân thiết", vip: "VIP", unranked: "Chưa phân hạng"
};

export function profileRank(count, starred = false, totalSpent = 0n) {
  validateQuantity(count, "Số lượt", true);
  validateBoolean(starred); // Kept for legacy callers. It cannot promote a customer.
  if (!count) return null;
  if (count === 1) return totalSpent >= 1000000n ? "potential" : "new";
  if (count >= 20 || totalSpent >= 4000000n) return "vip";
  if (count >= 10 || totalSpent >= 3000000n) return "loyal";
  if (count >= 5 || totalSpent >= 2000000n) return "regular";
  return "returning";
}

export function isProfileVisit(row, reference) {
  return !row.deletedAt && row.type === "service" && row.isVisit === true &&
    row.businessDate <= reference;
}

export function profileAmount(row) {
  const paid = BigInt(validateMoney(row.receivedAmount, "Thực thu", true));
  return row.type === "refund" ? -paid : paid;
}

// Accumulate once per snapshot. Sales count towards spending, never visits.
export function addProfileTransaction(stats, row, reference) {
  if (!row.customerId || row.deletedAt || row.businessDate > reference) return;
  let info = stats.get(row.customerId);
  if (!info) {
    info = { visitCount: 0, totalSpent: 0n, firstVisitDate: null, lastVisitDate: null };
    stats.set(row.customerId, info);
  }
  info.totalSpent += profileAmount(row);
  if (!isProfileVisit(row, reference)) return;
  info.visitCount++;
  if (!info.firstVisitDate || row.businessDate < info.firstVisitDate) info.firstVisitDate = row.businessDate;
  if (!info.lastVisitDate || row.businessDate > info.lastVisitDate) info.lastVisitDate = row.businessDate;
}

export function customerRanks(transactions, reference, customerIds) {
  const stats = new Map();
  for (const row of transactions) {
    if (!customerIds || customerIds.has(row.customerId)) addProfileTransaction(stats, row, reference);
  }
  const result = new Map();
  for (const [id, info] of stats) result.set(id, profileRank(info.visitCount, false, info.totalSpent));
  return result;
}
