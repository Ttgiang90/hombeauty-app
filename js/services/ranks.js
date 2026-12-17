import { validateId, validateBoolean, validateMoney, validateQuantity } from "../validation.js";

export const ranks = {
  new: "Mới", potential: "Tiềm năng", returning: "Quay lại", regular: "Quen",
  loyal: "Thân thiết", vip: "VIP", unranked: "Chưa phân hạng"
};

export const rankKey = "customerRankRules";
export const upperRanks = ["regular", "loyal", "vip"];

export function defaultRules(groupIds = []) {
  return { version: 1, groupIds, potential: 1000000,
    regular: { visits: 5, spent: 2000000 },
    loyal: { visits: 10, spent: 3000000 },
    vip: { visits: 20, spent: 4000000 } };
}

function fields(obj, keys) {
  if (!obj || Object.getPrototypeOf(obj) !== Object.prototype ||
      Object.keys(obj).length !== keys.length || keys.some(key => !Object.hasOwn(obj, key))) {
    throw Error("Thiết lập phân hạng không hợp lệ.");
  }
}

export function validateRankRow(row) {
  fields(row, ["key", "updatedAt", "value"]);
  const rules = row.value;
  fields(rules, ["version", "potential", "groupIds", ...upperRanks]);
  if (row.key !== rankKey || rules.version !== 1 || typeof row.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(row.updatedAt)) || new Date(row.updatedAt).toISOString() !== row.updatedAt ||
      !Array.isArray(rules.groupIds) || new Set(rules.groupIds).size !== rules.groupIds.length) {
    throw Error("Thiết lập phân hạng không hợp lệ.");
  }
  for (const id of rules.groupIds) validateId(id);
  let spent = validateMoney(rules.potential, "Chi tiêu Tiềm năng");
  let visits = 1;
  for (const key of upperRanks) {
    const tier = rules[key];
    fields(tier, ["visits", "spent"]);
    if (validateQuantity(tier.visits, "Số lượt " + ranks[key]) <= visits)
      throw Error("Số lượt " + ranks[key] + " phải lớn hơn " + visits + ".");
    if (validateMoney(tier.spent, "Chi tiêu " + ranks[key]) <= spent)
      throw Error("Chi tiêu " + ranks[key] + " phải cao hơn hạng trước.");
    ({ visits, spent } = tier);
  }
  return row;
}

const baseRules = defaultRules();
export function profileRank(count, starred = false, totalSpent = 0n, rules = baseRules, matched = false) {
  validateQuantity(count, "Số lượt", true);
  validateBoolean(starred);
  if (!count) return null;
  if (count === 1) return matched || totalSpent >= rules.potential ? "potential" : "new";
  for (let i = upperRanks.length - 1; i >= 0; i--) {
    const key = upperRanks[i];
    if (count >= rules[key].visits || totalSpent >= rules[key].spent) return key;
  }
  return "returning";
}

// Only a performed service line can qualify a visit. An upgrade surcharge
// is a price adjustment, not an additional performed service.
export function potentialVisits(items, rules) {
  const groups = new Set(rules.groupIds);
  const matches = new Set();
  if (groups.size) for (const item of items) {
    if (!item.deletedAt && !item.isUpgradeSurcharge && groups.has(item.groupId)) matches.add(item.transactionId);
  }
  return matches;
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
export function addProfileTransaction(stats, row, reference, matches) {
  if (!row.customerId || row.deletedAt || row.businessDate > reference) return;
  let info = stats.get(row.customerId);
  if (!info) {
    info = { visitCount: 0, totalSpent: 0n, firstVisitDate: null, lastVisitDate: null };
    stats.set(row.customerId, info);
  }
  info.totalSpent += profileAmount(row);
  if (!isProfileVisit(row, reference)) return;
  info.visitCount++;
  if (matches.has(row.id)) info.matched = true;
  if (!info.firstVisitDate || row.businessDate < info.firstVisitDate) info.firstVisitDate = row.businessDate;
  if (!info.lastVisitDate || row.businessDate > info.lastVisitDate) info.lastVisitDate = row.businessDate;
}

export function customerRanks(transactions, reference, customerIds, items, rules) {
  const matches = potentialVisits(items, rules);
  const stats = new Map();
  for (const row of transactions) {
    if (!customerIds || customerIds.has(row.customerId)) addProfileTransaction(stats, row, reference, matches);
  }
  const result = new Map();
  for (const [id, info] of stats) result.set(id, profileRank(info.visitCount, false, info.totalSpent, rules, info.matched));
  return result;
}
