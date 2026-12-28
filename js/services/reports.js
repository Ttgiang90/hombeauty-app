import { debtTotals } from "./receivables.js";
import { rankStores, requestRankState } from "./rank-settings.js";
import { isProfileVisit, profileRank, serviceMatches, includeVisit, defaultRules, currentRules } from "./ranks.js";
export { isProfileVisit, profileRank, profileAmount } from "./ranks.js";
import { goalRevisionKey, guarded, openDB, writeFailure } from "../db.js";
import { validateMonth, validateDate, validateId, validateMoney, validateQuantity, ValidationError } from "../validation.js";
import { validateRevenue } from "./finance.js";
import { refundBasis } from "./finance-maintenance.js";
import { reportPeriod, shiftDay } from "./report-period.js";
import { nextRevision, createId, today, sameJson } from "../utils.js";

// Existing DB2/DB3 goals and restored files have no local history yet.
// A deleted goal retains its month clock, so an old empty form cannot match.
function goalRevision(goal, lastChange) {
  const stamp = lastChange ?? goal?.updatedAt;
  return stamp ? JSON.stringify([goal?.id ?? null, stamp]) : null;
}

export async function saveMonthlyGoal(month, targetAmount, expectedRevision = null, provider = openDB) {
  validateMonth(month);
  if (targetAmount !== null) validateMoney(targetAmount, "Mục tiêu");
  const db = await provider();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, ["monthlyGoals", "auditLogs"], "readwrite", reject);
    const goals = tx.objectStore("monthlyGoals");
    const local = tx.objectStore("localState");
    const key = goalRevisionKey(month);
    const clock = local.get(key);
    const lookup = goals.index("month").get(month);
    tx.oncomplete = () => resolve();
    let failure;
    tx.onabort = () => reject(failure || tx.error || new Error("Không lưu được mục tiêu"));
    lookup.onsuccess = () => {
      try {
        const before = lookup.result ?? null;
        if (goalRevision(before, clock.result) !== expectedRevision) {
          throw new Error("Mục tiêu đã thay đổi. Hãy sao chép nội dung và tải lại.");
        }
        if ((before?.targetAmount ?? null) === targetAmount) return;
        const id = before?.id ?? createId();
        const updatedAt = nextRevision(clock.result ? {updatedAt:clock.result} : before);
        local.put(updatedAt, key);
        const after = targetAmount === null ? null : {
          id, month, targetAmount, createdAt: before?.createdAt ?? updatedAt, updatedAt
        };
        if (after) goals.put(after);
        else goals.delete(id);
        tx.objectStore("auditLogs").add({
          id: createId(), entityType: "monthlyGoal", entityId: id,
          action: !after ? "delete" : before ? "update" : "create",
          before, after, createdAt: updatedAt
        });
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}

const stores = ["transactions", "transactionItems", "expenses", "customers"];

export async function readReport(options = {}, provider = openDB) {
  const reference = options.reference ?? today();
  const kpiDate = options.kpiDate ?? reference;
  const db = await provider();
  const snapshot = await new Promise((resolve, reject) => {
    const month = kpiDate.slice(0, 7);
    const tx = db.transaction([...stores, "monthlyGoals", "localState", ...rankStores], "readonly");
    const readRanks = requestRankState(tx);
    const requests = stores.map(name => [name, tx.objectStore(name).getAll()]);
    requests.push(["goal", tx.objectStore("monthlyGoals").index("month").get(month)]);
    requests.push(["lastChange", tx.objectStore("localState").get(goalRevisionKey(month))]);
    tx.onabort = () => reject(tx.error || new Error("Không đọc được dữ liệu báo cáo"));
    tx.oncomplete = () => resolve({ readRanks, ...Object.fromEntries(requests.map(([k, r]) => [k, r.result])) });
  });
  if (snapshot.goal) validateMoney(snapshot.goal.targetAmount, "Mục tiêu");
  snapshot.rules = snapshot.readRanks().rules;
  const report = buildReport(snapshot, { ...options, reference, kpiDate, target: options.target ?? snapshot.goal?.targetAmount });
  return { ...report, goalRevision: goalRevision(snapshot.goal, snapshot.lastChange) };
}

function check(ok, id) {
  if (!ok) throw new ValidationError("Dữ liệu báo cáo không nhất quán tại " + id);
}

const money = value => BigInt(validateMoney(value, "Doanh thu", true));
const ratio = (amount, count) => count ? { numerator: amount, denominator: BigInt(count) } : null;
const percent = (value, total) => total > 0n ? ratio(value * 100n, total) : null;

function metricFraction(value) {
  if (typeof value === "bigint" || Number.isSafeInteger(value)) {
    return { numerator: BigInt(value), denominator: 1n };
  }
  if (typeof value?.numerator !== "bigint" ||
      typeof value.denominator !== "bigint" || value.denominator <= 0n) {
    throw new ValidationError("Chỉ số so sánh không hợp lệ");
  }
  return value;
}

export function compareMetric(current, previous) {
  if (current === null || previous === null) return null;
  const { numerator: a, denominator: b } = metricFraction(current);
  const { numerator: c, denominator: d } = metricFraction(previous);
  const delta = a * d - c * b;
  const fractional = typeof current === "object" || typeof previous === "object";
  // (delta / (b*d)) / (c/d) = delta / (b*c). No intermediate division.
  return {
    difference: fractional ? ratio(delta, b * d) : delta,
    growth: percent(delta, b * c)
  };
}

function active(row) {
  if (row.deletedAt == null) return true;
  check(typeof row.deletedAt === "string" && Number.isFinite(Date.parse(row.deletedAt)), row.id);
  return false;
}

function index(rows) {
  const map = new Map();
  for (const row of rows) {
    check(!map.has(validateId(row.id)), row.id);
    map.set(row.id, row);
  }
  return map;
}

const order = (a, b) => a === b ? 0 : a < b ? -1 : 1;
const chronological = (a, b) => order(a.businessDate, b.businessDate) ||
  order(a.createdAt, b.createdAt) || order(a.id, b.id);

// Keep derived fields on local events, never on IndexedDB records.
function history(data, reference) {
  const rules = data.rules ? currentRules(data.rules) : defaultRules();
  const matches = serviceMatches(data.transactionItems, rules);
  const profiles = new Map();
  for (const c of index(data.customers).values()) {
    if (!active(c)) continue;
    check(typeof c.isKnownCustomer === "boolean", c.id);
    profiles.set(c.id, { count: 0, totalSpent: 0n, rank: null });
  }
  const transactions = index(data.transactions);
  const lines = new Map();
  for (const item of index(data.transactionItems).values()) {
    if (!active(item)) continue;
    const parent = transactions.get(item.transactionId);
    check(parent && parent.type !== "refund", item.id);
    if (!lines.has(parent.id)) lines.set(parent.id, []);
    lines.get(parent.id).push(item);
  }

  const events = [];
  const sources = new Map();
  const rows = [...transactions.values()].filter(row => active(row) &&
    validateDate(row.businessDate) <= reference).sort(chronological);
  for (const row of rows) {
    const { id, type, customerId, receivedAmount } = row;
    if (type==="openingDebt") continue;
    if (type==="collection") {
      const revenue=money(receivedAmount);
      const receipt={row,items:[],amounts:[],revenue,visitNet:revenue};
      sources.set(id,receipt);
      events.push(receipt);
      continue;
    }
    check(["service", "refund", "card_sale"].includes(type) && row.isVisit === (type === "service")
      && typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt)), id);
    if (type === "refund") continue;
    const profile = profiles.get(customerId);
    check((profile || customerId === null) && !row.relatedTransactionId, id);
    const items = lines.get(id);
    check(items?.length && (type !== "card_sale" || (profile && items.length === 1)), id);
    if (row.cardUsageId) check(profile && row.isVisit, id);
    items.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const amounts = items.map((item, position) => {
      check(item.position === position, item.id);
      validateQuantity(item.quantity);
      for (const field of ["group", "service", "variant"]) {
        const name = item[field + "NameSnapshot"];
        const key = item[field + "Id"];
        if (field === "variant" && key == null && name == null) continue;
        validateId(key);
        check(typeof name === "string" && name.trim(), item.id);
      }
      check(!item.cardUsageId || (item.cardUsageId === row.cardUsageId && item.allocatedRevenue === 0), item.id);
      check(item.isUpgradeSurcharge === undefined || item.isUpgradeSurcharge === false ||
        (item.isUpgradeSurcharge === true && row.cardUsageId && !item.cardUsageId && item.quantity === 1), item.id);
      return money(item.allocatedRevenue);
    });
    check(items.filter(i => i.cardUsageId).length === (row.cardUsageId ? 1 : 0), id);
    // Some older report projections only contain the saved amounts.
    if (items.some(item => item.lineTotal !== undefined)) validateRevenue(items, receivedAmount);
    const revenue = money(receivedAmount);
    check(amounts.reduce((a, b) => a + b, 0n) === revenue, id);
    const event = { row, items, revenue, amounts, remaining: [...amounts], visitNet: revenue };
    sources.set(id, event);
    events.push(event);
  }

  // Resolve after all sources, even for same-day records with tied timestamps.
  for (const row of rows) {
    if (row.type !== "refund") continue;
    const source = sources.get(row.relatedTransactionId);
    check(source?.row.isVisit && source.row.customerId === row.customerId &&
      source.row.businessDate <= row.businessDate &&
      sameJson(row.refundBasis, refundBasis(source.row, source.items)) &&
      Array.isArray(row.allocations) && row.allocations.length === source.items.length, row.id);
    const amounts = source.items.map((item, i) => {
      const part = row.allocations[i];
      check(part?.itemId === item.id, row.id);
      const amount = money(part.amount);
      source.remaining[i] -= amount;
      check(source.remaining[i] >= 0n, row.id);
      return -amount;
    });
    const revenue = -BigInt(validateMoney(row.receivedAmount));
    check(amounts.reduce((a, b) => a + b, 0n) === revenue, row.id);
    source.visitNet += revenue;
    events.push({ row, items: source.items, revenue, amounts });
  }
  // Each visit keeps its historical category. Attribute refunds to the source
  // visit as in perVisit. Package usage contributes only actual extra receipts.
  const served = new Map();
  for (const event of sources.values()) {
    const profile = profiles.get(event.row.customerId);
    const visit = isProfileVisit(event.row, reference);
    if (profile) {
      profile.totalSpent += event.visitNet;
      if (visit) {
        profile.count++;
        served.set(profile, includeVisit(served.get(profile), matches, event.row.id));
      }
      profile.rank = profileRank(profile.count, false, profile.totalSpent, rules, served.get(profile));
    }
    if (visit) event.category = profile?.rank ?? "walkIn";
  }
  const expenses = [];
  for (const row of index(data.expenses).values()) {
    if (!active(row) || validateDate(row.businessDate) > reference) continue;
    expenses.push({ businessDate: row.businessDate, amount: BigInt(validateMoney(row.amount)) });
  }
  return { events, profiles, expenses, tiers: rules.tiers };
}

function addLine(groups, item, amount, performed) {
  let level = groups;
  for (const field of ["group", "service", "variant"]) {
    const id = item[field + "Id"] ?? null;
    if (!level.has(id)) level.set(id, { id, name: id === null ? "Không phân loại" : item[field + "NameSnapshot"],
      revenue: 0n, performed: 0n, children: new Map() });
    const node = level.get(id);
    node.revenue += amount;
    node.performed += performed;
    level = node.children;
  }
}

function breakdown(level, total, sort) {
  return [...level.values()].sort((a, b) => order(b[sort], a[sort]) || order(a.id ?? "", b.id ?? ""))
    .map(node => ({ ...node, share: percent(node.revenue, total),
      children: breakdown(node.children, total, sort) }));
}

function summarize({ events, expenses }, range, sort) {
  const daily = new Map();
  for (let i = 0; i < (range?.days ?? 0); i++) daily.set(shiftDay(range.start, i), 0n);
  const groups = new Map();
  const categories = { new: 0, potential: 0, returning: 0, regular: 0, loyal: 0, vip: 0, walkIn: 0 };
  let hasData = false;
  let collections = 0n;
  let visits = 0, receipts = 0n, costs = 0n, performed = 0n;
  for (const e of expenses) {
    if (daily.has(e.businessDate)) {
      hasData = true;
      costs += e.amount;
    }
  }
  for (const event of events) {
    const { row, revenue, items, amounts, category } = event;
    const date = row.businessDate;
    if (!daily.has(date)) continue;
    hasData = true;
    daily.set(date, daily.get(date) + revenue);
    if (row.type==="collection") collections+=revenue;
    if (category) {
      visits++;
      categories[category]++;
      receipts += event.visitNet;
    }
    items.forEach((item, i) => {
      if (row.type === "refund" && amounts[i] === 0n) return;
      if (item.giftSupplement) return;
      const count = row.isVisit && !item.isUpgradeSurcharge ? BigInt(item.quantity) : 0n;
      performed += count;
      addLine(groups, item, amounts[i], count);
    });
  }
  let revenue = 0n, positive = 0n, positiveDays = 0, zeroDays = 0;
  let highest = null, lowest = null;
  const days = [];
  for (const [date, amount] of daily) {
    const day = { date, revenue: amount };
    days.push(day);
    revenue += amount;
    if (amount > 0n) {
      positive += amount;
      positiveDays++;
    }
    if (!amount) zeroDays++;
    if (!highest || highest.revenue < amount) highest = day;
    if (!lowest || lowest.revenue > amount) lowest = day;
  }
  const services = breakdown(groups, revenue-collections, sort);
  check(services.reduce((sum, g) => sum + g.revenue, 0n) === revenue-collections &&
    Object.values(categories).reduce((a, b) => a + b) === visits, "tổng kỳ");
  return {
    range,
    finance: { hasData, revenue, expenses: costs, balance: revenue - costs, days, highest, lowest,
      zeroDays, calendarAverage: ratio(revenue, days.length), positiveAverage: ratio(positive, positiveDays) },
    services: { groups: services, performed },
    customers: { visits, categories, receipts, perDay: ratio(BigInt(visits), days.length),
      perVisit: ratio(receipts, visits) }
  };
}

export function monthlyKpi(events, date, reference, target, { kpiMode = "month", kpiRange }) {
  const { selected, actual } = reportPeriod({ date, reference });
  const sumRange = range => events.reduce((sum, e) => e.row.businessDate >= range.start &&
    e.row.businessDate <= range.end ? sum + e.revenue : sum, 0n);
  const revenue = actual ? sumRange(actual) : 0n;
  const elapsedBeforeToday = actual ? actual.days - 1 : 0;
  const remainingDays = reference > selected.end ? 0 : selected.days - elapsedBeforeToday;
  const goal = target == null ? null : BigInt(validateMoney(target, "Mục tiêu"));
  const shortfall = goal === null ? null : goal > revenue ? goal - revenue : 0n;
  const days = BigInt(selected.days);
  const allocate = count => goal === null ? null : ratio(goal * BigInt(count), days);
  const tracking = goal !== null && actual && remainingDays > 0;
  const expected = tracking ? allocate(actual.days) : null;
  const delta = expected ? ratio(revenue * days - expected.numerator, days) : null;
  const status = !delta ? null : delta.numerator > 0n ? "Vượt tiến độ" :
    delta.numerator < 0n ? "Chậm tiến độ" : "Đúng tiến độ";

  check(["month", "week", "ten", "custom"].includes(kpiMode), "chế độ KPI");
  const custom = kpiMode === "custom";
  const range = custom && kpiRange ? kpiRange : selected;
  check(range.start >= selected.start && range.end <= selected.end, "tháng KPI");
  // Differences of rounded cumulative bounds telescope to exactly the monthly goal.
  const boundary = count => (goal * BigInt(count) + days / 2n) / days;
  const stages = [];
  let offset = 0;
  let start = range.start;
  while (true) {
    let end = range.end;
    if (kpiMode === "week") {
      const sunday = reportPeriod({ type: "week", date: start, reference }).selected.end;
      if (sunday < end) end = sunday;
    } else if (kpiMode === "ten" && offset < 20) end = shiftDay(start, 9);
    const stage = reportPeriod({ type: "custom", start, end, reference });
    const count = stage.selected.days;
    const amount = stage.actual ? sumRange(stage.actual) : null;
    const target = allocate(count);
    stages.push({
      selected: stage.selected, actual: stage.actual, revenue: amount, target,
      displayTarget: !target ? null : custom ? target : boundary(offset + count) - boundary(offset),
      completion: target && stage.actual ? percent(amount * days, target.numerator) : null,
      expected: stage.actual && stage.actual.days < count ? allocate(stage.actual.days) : null
    });
    offset += count;
    if (end === range.end) break;
    start = shiftDay(end, 1);
  }
  return { month: date.slice(0, 7), revenue, remainingDays, goal, shortfall,
    selected, actual, stages, mode: kpiMode, expected, delta, status, dailyTarget: allocate(1),
    expectedPercent: tracking ? percent(BigInt(actual.days), days) : null,
    completion: goal === null ? null : percent(revenue, goal),
    requiredPerDay: goal === null ? null : ratio(shortfall, remainingDays) };
}

// Only drill into a service if at least one displayed period has a real variant.
function alignVariants(current, previous) {
  const byGroup = new Map();
  for (const period of [current, previous]) {
    for (const group of period?.services.groups ?? []) {
      if (!byGroup.has(group.id)) byGroup.set(group.id, new Map());
      const services = byGroup.get(group.id);
      for (const service of group.children) {
        if (!services.has(service.id)) services.set(service.id, []);
        services.get(service.id).push(service);
      }
    }
  }
  for (const services of byGroup.values()) {
    for (const pair of services.values()) {
      if (pair.some(service => service.children.some(child => child.id !== null))) continue;
      for (const service of pair) service.children = [];
    }
  }
}

export function buildReport(data, options = {}) {
  const period = reportPeriod(options);
  const { sort = "revenue", kpiDate = period.reference, target, compare = false } = options;
  check(["revenue", "performed"].includes(sort), "sắp xếp");
  const ledger = history(data, period.reference);
  const current = summarize(ledger, period.actual, sort);
  current.finance.debt=debtTotals(data.transactions,period.actual);
  const previous = compare && period.previous ? summarize(ledger, period.previous, sort) : null;
  if (previous) previous.finance.debt=debtTotals(data.transactions,period.previous);
  alignVariants(current, previous);
  const changes = previous && Object.fromEntries(["revenue", "expenses", "balance"].map(key =>
    [key, compareMetric(current.finance[key], previous.finance[key])]));
  // The committed ledger already applies isProfileVisit, deletion and cutoff.
  // Count profiles once, independently of the category of each visit.
  if (options.health && period.actual) {
    const earlier = new Set(), seen = new Set();
    for (const { row, category } of ledger.events) {
      if (!category || !row.customerId || row.businessDate > period.actual.end) continue;
      (row.businessDate < period.selected.start ? earlier : seen).add(row.customerId);
    }
    current.customers.recordedReturn = {
      total: seen.size, returning: [...seen].filter(id => earlier.has(id)).length
    };
  }
  return { period, current, previous, changes, profiles: ledger.profiles, tiers: ledger.tiers,
    kpi: monthlyKpi(ledger.events, kpiDate, period.reference, target, options) };
}
