import { validateMonth, validateMoney } from "./validation.js";

const prefix = "businessPlan:";
export const sharedKey = "businessSettings";
export const isPlanKey = key => key === sharedKey || typeof key === "string" && key.startsWith(prefix);

function check(ok) {
  if (!ok) throw Error("Dự toán không hợp lệ. Kiểm tra tên khoản chi, số tiền và tỷ lệ.");
}

export function planKey(month) {
  check(validateMonth(month) <= "9998-12");
  return prefix + month;
}

function fields(value, names) {
  check(value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name)));
}

function uuid(id) {
  check(typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id));
}

export function validatePlan(row) {
  fields(row, ["key", "revision", "updatedAt", "value"]);
  uuid(row.revision);
  check(typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt)) &&
    new Date(row.updatedAt).toISOString() === row.updatedAt);
  if (row.key === sharedKey) {
    if (row.value !== null) {
      check(row.value?.version === 2);
      project(row.value);
    }
    return row;
  }
  check(row.value?.version === 1);
  project(row.value);
  check(row.key === planKey(row.value.month));
  return row;
}

export function parseRate(text) {
  if (!/^\d{1,2}([.,]\d{1,2})?$/.test(text)) throw Error("Nhập từ 0 đến 99,99%, tối đa hai số thập phân.");
  const [whole, fraction = ""] = text.split(/[.,]/);
  return Number(whole + fraction.padEnd(2, "0"));
}

// Basis points and integer đồng. Derived thresholds can exceed MAX_SAFE_INTEGER.
export function project(plan) {
  const names = ["version", "fixed", "rate", "owner", "average"];
  fields(plan, plan?.version === 1 ? [...names, "month"] : names);
  const { version, month, fixed, rate, owner, average } = plan;
  if (version === 1) planKey(month);
  check((version === 1 || version === 2) && Number.isInteger(rate) && rate >= 0 && rate < 10000);
  for (const amount of [owner, average]) if (amount !== null) validateMoney(amount, "Số tiền", true);
  check(Array.isArray(fixed) && fixed.length > 0);
  const ids = new Set();
  let total = 0n, classified = 0n, savings = 0n;
  for (const item of fixed) {
    // Unmarked rows from existing plans remain operating costs.
    const pay = version === 2 && item?.kind === "owner";
    const savingsLine = version === 2 && item?.kind === "savings";
    fields(item, pay || savingsLine ? ["id", "label", "amount", "kind"] : ["id", "label", "amount"]);
    uuid(item.id);
    check(!ids.has(item.id) && typeof item.label === "string" && item.label.length > 0 &&
      item.label === item.label.trim() && item.label.length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(item.label));
    ids.add(item.id);
    const amount = BigInt(validateMoney(item.amount, "Chi cố định", true));
    if (pay) classified += amount;
    else if (savingsLine) savings += amount;
    else total += amount;
  }
  const margin = 10000 - rate;
  const ceil = (n, d) => (n + d - 1n) / d;
  const threshold = amount => ceil(amount * 10000n, BigInt(margin));
  const breakEven = threshold(total);
  // The optional owner goal includes pay already classified on individual lines.
  const ownerGoal = classified > BigInt(owner ?? 0) ? classified : BigInt(owner ?? 0);
  const target = owner === null && !classified ? null : threshold(total + ownerGoal);
  const visits = amount => average && amount !== null ? ceil(amount, BigInt(average)) : null;
  return { total, ownerGoal, savings, margin, breakEven, target, breakVisits: visits(breakEven), targetVisits: visits(target) };
}

// Compare monthly net revenue to the estimate only. No ledger writes.
export function ownerCoverage({ total, ownerGoal, margin }, revenue) {
  const contribution = revenue * BigInt(margin) / 10000n;
  if (contribution <= total) return 0n;
  const surplus = contribution - total;
  return surplus < ownerGoal ? surplus : ownerGoal;
}
