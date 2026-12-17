import { validateId, validateBoolean, validateMoney, validateQuantity } from "../validation.js";

export const ranks = {
  new: "Mới", potential: "Tiềm năng", returning: "Quay lại", regular: "Quen",
  loyal: "Thân thiết", vip: "Tri kỷ", unranked: "Chưa phân hạng"
};

export const rankKey = "customerRankRules";
export const upperRanks = ["regular", "loyal", "vip"];

export const rankKeys = ["new", "potential", "returning", ...upperRanks];
export const criteriaKeys = ["potential", ...upperRanks];
export const rankColors = {
  blue: "Xanh dương", orange: "Cam", green: "Xanh lá", gold: "Vàng", purple: "Tím", rose: "Đỏ hồng"
};
export const rankIcons = ["", "★", "♥", "✿", "✦", "♛"];
const colors = { new: "blue", potential: "orange", returning: "green", regular: "gold", loyal: "purple", vip: "rose" };

// Recover the original seed slot even after a rename or reorder.
export function defaultRankGroup(group, seed, logs) {
  if (!seed?.value || group.createdAt > seed.updatedAt) return false;
  const original = group.updatedAt === group.createdAt ? group :
    logs?.find(log => log.entityId === group.id && log.entityType === "serviceGroup" &&
      log.action === "create")?.after;
  return [3, 4, 5].includes(original?.sortOrder);
}

export function defaultRules(groupIds = []) {
  const tiers = {};
  for (const key of rankKeys) tiers[key] = { name: ranks[key], color: colors[key], icon: "" };
  for (const key of criteriaKeys) {
    Object.assign(tiers[key], { minimum: key === "potential" ? 1 : 2, mode: "any", groupIds: null });
  }
  Object.assign(tiers.potential, { visits: null, spent: 1000000, groupIds: groupIds.length ? [...groupIds] : null });
  Object.assign(tiers.regular, { visits: 5, spent: 2000000 });
  Object.assign(tiers.loyal, { visits: 10, spent: 3000000 });
  Object.assign(tiers.vip, { visits: 20, spent: 4000000 });
  return { version: 2, tiers };
}

// Do not mutate the stored v1 row or its backup digest on read.
export function currentRules(value) {
  if (value.version === 2) return value;
  const rules = defaultRules(value.groupIds);
  rules.tiers.potential.spent = value.potential;
  for (const key of upperRanks) Object.assign(rules.tiers[key], value[key]);
  return rules;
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
  if (row.key !== rankKey || typeof row.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(row.updatedAt)) || new Date(row.updatedAt).toISOString() !== row.updatedAt) {
    throw Error("Thiết lập phân hạng không hợp lệ.");
  }
  if (rules?.version === 2) validateTiers(rules);
  else validateLegacy(rules);
  return row;
}

function validateGroups(ids) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) throw Error("Nhóm dịch vụ không hợp lệ.");
  for (const id of ids) validateId(id);
}

function validateLegacy(rules) {
  fields(rules, ["version", "potential", "groupIds", ...upperRanks]);
  if (rules.version !== 1) throw Error("Phiên bản phân hạng không hợp lệ.");
  validateGroups(rules.groupIds);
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
}

function validateTiers(rules) {
  fields(rules, ["version", "tiers"]);
  fields(rules.tiers, rankKeys);
  const names = new Set([ranks.unranked.toLocaleLowerCase("vi")]);
  let lastVisits = 1, lastSpent = 0;
  for (const key of rankKeys) {
    const t = rules.tiers[key];
    const editable = criteriaKeys.includes(key);
    const identity = ["name", "color", "icon"];
    fields(t, editable ? [...identity, "minimum", "mode", "visits", "spent", "groupIds"] : identity);
    if (typeof t.name !== "string" || !t.name.trim() || t.name !== t.name.trim() ||
        t.name.length > 32 || /[\p{Cc}\p{Cs}]/u.test(t.name)) throw Error("Nhập tên hạng từ 1 đến 32 ký tự.");
    const name = t.name.normalize("NFC").toLocaleLowerCase("vi");
    if (names.has(name)) throw Error("Tên phân hạng đã được sử dụng.");
    names.add(name);
    if (typeof t.color !== "string" || !Object.hasOwn(rankColors, t.color) || !rankIcons.includes(t.icon))
      throw Error("Màu hoặc biểu tượng không hợp lệ.");
    if (!editable) continue;
    const first = key === "potential";
    validateQuantity(t.minimum, "Số lượt tối thiểu");
    if (first ? t.minimum !== 1 : t.minimum < 2) throw Error("Số lượt tối thiểu không hợp lệ.");
    if (!["any", "all"].includes(t.mode)) throw Error("Cách kết hợp không hợp lệ.");
    if (t.visits === null && t.spent === null && t.groupIds === null) throw Error("Hãy bật ít nhất một tiêu chí.");
    if (t.visits !== null) {
      validateQuantity(t.visits, "Số lượt");
      if (first ? t.visits !== 1 : t.visits <= lastVisits) throw Error(first ?
        "Hạng này chỉ xét đúng 1 lượt." : "Ngưỡng lượt phải tăng dần và từ 2 lượt trở lên.");
      lastVisits = t.visits;
    }
    if (t.spent !== null) {
      if (validateMoney(t.spent) <= lastSpent) throw Error("Ngưỡng chi tiêu phải tăng dần.");
      lastSpent = t.spent;
    }
    if (t.groupIds !== null) {
      validateGroups(t.groupIds);
      if (!t.groupIds.length) throw Error("Chọn ít nhất một nhóm dịch vụ.");
    }
  }
}

const baseRules = defaultRules();
export function profileRank(count, starred = false, totalSpent = 0n, rules = baseRules, matched) {
  validateQuantity(count, "Số lượt", true);
  validateBoolean(starred);
  if (!count) return null;
  const { tiers } = currentRules(rules);
  function qualifies(key) {
    const tier = tiers[key];
    if (count < tier.minimum) return false;
    const results = [];
    if (tier.visits !== null) results.push(count >= tier.visits);
    if (tier.spent !== null) results.push(totalSpent >= tier.spent);
    if (tier.groupIds !== null) results.push(matched?.has(key) ?? false);
    return results.length > 0 && (tier.mode === "all" ? results.every(Boolean) : results.some(Boolean));
  }
  if (count === 1) return qualifies("potential") ? "potential" : "new";
  return upperRanks.findLast(qualifies) ?? "returning";
}

// Join performed lines by transaction once, then accumulate only when the
// parent is a valid visit. Reports consume the same index in chronological order.
export function serviceMatches(items, rules) {
  const byGroup = new Map();
  const matches = new Map();
  for (const key of criteriaKeys) {
    for (const id of rules.tiers[key].groupIds ?? []) {
      if (!byGroup.has(id)) byGroup.set(id, []);
      byGroup.get(id).push(key);
    }
  }
  if (!byGroup.size) return matches;
  for (const item of items) {
    const keys = byGroup.get(item.groupId);
    if (!keys || item.deletedAt || item.isUpgradeSurcharge) continue;
    if (!matches.has(item.transactionId)) matches.set(item.transactionId, new Set());
    const hit = matches.get(item.transactionId);
    for (const key of keys) hit.add(key);
  }
  return matches;
}

export function includeVisit(matched, matches, id) {
  const hit = matches.get(id);
  if (!hit) return matched;
  matched ??= new Set();
  for (const key of hit) matched.add(key);
  return matched;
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
  info.matched = includeVisit(info.matched, matches, row.id);
  if (!info.firstVisitDate || row.businessDate < info.firstVisitDate) info.firstVisitDate = row.businessDate;
  if (!info.lastVisitDate || row.businessDate > info.lastVisitDate) info.lastVisitDate = row.businessDate;
}

export function customerRanks(transactions, reference, customerIds, items, rules) {
  const matches = serviceMatches(items, rules);
  const stats = new Map();
  for (const row of transactions) {
    if (!customerIds || customerIds.has(row.customerId)) addProfileTransaction(stats, row, reference, matches);
  }
  const result = new Map();
  for (const [id, info] of stats) result.set(id, profileRank(info.visitCount, false, info.totalSpent, rules, info.matched));
  return result;
}
