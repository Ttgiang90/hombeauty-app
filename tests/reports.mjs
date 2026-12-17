import test from "node:test";
import assert from "node:assert/strict";
import { buildReport, profileRank, compareMetric } from "../js/services/reports.js";
import { defaultRules } from "../js/services/ranks.js";
import { reportPeriod } from "../js/services/report-period.js";

const reference = "2024-03-03";
const options = { reference, compare: true };
const fraction = (numerator, denominator) => ({ numerator, denominator });
const empty = () => ({ customers: [{ id: "TEST", isKnownCustomer: false }],
  transactions: [], transactionItems: [], expenses: [] });
const createdAt = "2024-01-01T00:00:00.000Z";

function sale(data, id, businessDate, amounts, fields = {}) {
  const row = { id, businessDate, createdAt, customerId: "TEST", type: "service", isVisit: true,
    receivedAmount: amounts.reduce((a, b) => a + b), ...fields };
  data.transactions.push(row);
  amounts.forEach((allocatedRevenue, position) => data.transactionItems.push({
    id: id + "-" + position, transactionId: id, position, quantity: 1, allocatedRevenue,
    groupId: "g", groupNameSnapshot: "TEST", serviceId: "s", serviceNameSnapshot: "Gội",
    variantId: "v" + position, variantNameSnapshot: "Loại " + position
  }));
  return row;
}

function refund(data, source, id, businessDate, amounts) {
  const { customerId, receivedAmount } = source;
  const items = data.transactionItems.filter(i => i.transactionId === source.id);
  data.transactions.push({ id, type: "refund", businessDate, createdAt, customerId,
    relatedTransactionId: source.id, receivedAmount: amounts.reduce((a, b) => a + b),
    isVisit: false, allocations: items.map((line, i) => ({ itemId: line.id, amount: amounts[i] })),
    refundBasis: { id: source.id, customerId, businessDate: source.businessDate,
      receivedAmount, items: structuredClone(items) } });
}

test("inclusive calendar and comparison boundaries", () => {
  const period = (type, reference, date) => reportPeriod({ type, reference, date });
  assert.deepEqual(period("week", "2025-01-01").actual,
    { start: "2024-12-30", end: "2025-01-01", days: 3 });
  assert.equal(period("week", "2024-12-30").previous.days, 1);
  assert.equal(period("day", "2024-01-01").previous.start, "2023-12-31");
  assert.equal(period("month", "2024-03-30").previous.end, "2024-02-29");
  assert.equal(period("month", "2023-03-31").previous.days, 28);
  assert.equal(period("month", "2024-03-01", "2024-02-05").previous.days, 31);
  assert.equal(period("year", "2025-01-01", "2024-02-01").actual.days, 366);
  assert.equal(period("year", "2024-12-31").previous.days, 365);
  const custom = reportPeriod({ reference, type: "custom", start: "2024-02-29", end: "2024-03-04" });
  assert.equal(custom.actual.days, 4);
  assert.deepEqual(custom.previous, { start: "2024-02-24", end: "2024-02-28", days: 5 });
  assert.throws(() => period("month", "2023-02-29"));
  assert.throws(() => reportPeriod({ type: "custom", start: reference, end: "2024-01-01" }));
});

function fixture() {
  const data = empty();
  const old = sale(data, "old", "2024-02-01", [40001, 40000]);
  sale(data, "today", "2024-03-01", [60001, 59999]);
  refund(data, old, "r1", reference, [10001, 9999]);
  refund(data, old, "r2", reference, [5000, 5000]);
  sale(data, "future", "2024-03-04", [111]);
  data.expenses.push({ id: "cost", businessDate: reference, amount: 95000 });
  return data;
}

test("financial example and exact stored splits, cross-period refunds, immutable inputs", () => {
  const data = fixture();
  const copy = structuredClone(data);
  const { current: { finance: f, services, customers }, previous, changes } = buildReport(data, options);
  assert.deepEqual(data, copy);
  assert.deepEqual(f.days.map(d => d.revenue), [120000n, 0n, -30000n]);
  assert.deepEqual([f.highest.date, f.lowest.date, f.zeroDays], ["2024-03-01", reference, 1]);
  assert.deepEqual([f.revenue, f.expenses, f.balance], [90000n, 95000n, -5000n]);
  assert.deepEqual(f.calendarAverage, fraction(90000n, 3n));
  assert.deepEqual(f.positiveAverage, fraction(120000n, 1n));
  assert.deepEqual(services.groups[0].children[0].children.map(v => v.revenue), [45000n, 45000n]);
  assert.deepEqual(services.groups[0].share, fraction(9000000n, 90000n));
  assert.equal(services.performed, 2n);
  assert.deepEqual(customers.perVisit, fraction(120000n, 1n));
  assert.deepEqual(previous.customers.perVisit, fraction(50001n, 1n));
  assert.equal(changes.revenue.difference, 9999n);
  assert.deepEqual(changes.revenue.growth, fraction(999900n, 80001n));
  assert.equal(changes.expenses.growth, null);
  assert.deepEqual(compareMetric(1n, -1n), { difference: 2n, growth: null });
  const negative = buildReport(data, { reference, type: "day" }).current;
  assert.equal(negative.services.groups[0].share, null);
  assert.equal(negative.customers.perVisit, null);
  assert.equal(negative.finance.highest.revenue, -30000n);
});

test("card sale, usage, surcharge, free and warranty, offsetting refund", () => {
  const data = empty();
  sale(data, "sale", "2024-03-01", [100], { type: "card_sale", isVisit: false });
  sale(data, "usage", reference, [0, 20], { cardUsageId: "u" });
  Object.assign(data.transactionItems[1], { cardUsageId: "u", quantity: 2 });
  Object.assign(data.transactionItems[2], { isUpgradeSurcharge: true, variantId: "v0", variantNameSnapshot: "Loại 0" });
  sale(data, "free", reference, [0], { customerId: null });
  sale(data, "warranty", reference, [0]);
  const paid = sale(data, "paid", "2024-03-02", [111]);
  refund(data, paid, "full", "2024-03-02", [111]);
  const { services, customers, finance } = buildReport(data, options).current;
  assert.equal(finance.zeroDays, 1);
  assert.deepEqual([services.groups[0].revenue, finance.revenue, services.performed], [120n, 120n, 5n]);
  assert.deepEqual(customers.perVisit, fraction(20n, 4n));
  assert.deepEqual(customers.categories, { new: 1, potential: 0, returning: 2, regular: 0, loyal: 0, vip: 0, walkIn: 1 });
});

test("recompute historical and current ranks on edit, delete, restore, star and unlink", () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6].map(n => profileRank(n)),
    [null, "new", "returning", "returning", "regular", "regular"]);
  for (const flag of [true, false]) {
    for (const [visits, spent, expected] of [
      [0, 5000000n, null], [1, 999999n, "new"], [1, 1000000n, "potential"],
      [1, 9000000n, "potential"], [2, 0n, "returning"], [4, 1999999n, "returning"],
      [2, 2000000n, "regular"], [5, 0n, "regular"], [9, 2999999n, "regular"],
      [2, 3000000n, "loyal"], [10, 0n, "loyal"], [19, 3999999n, "loyal"],
      [2, 4000000n, "vip"], [20, 0n, "vip"], [10, 4000000n, "vip"]
    ]) assert.equal(profileRank(visits, flag, spent), expected);
  }
  const data = empty();
  for (let i = 6; i; i--) sale(data, String(i), i > 4 ? reference : "2024-02-01", [0]);
  const report = () => buildReport(data, options);
  const counts = () => {
    const { new: first, returning, regular, loyal, walkIn } = report().current.customers.categories;
    return [first, returning, regular, loyal, walkIn];
  };
  assert.deepEqual(counts(), [0, 0, 2, 0, 0]);
  data.customers[0].isKnownCustomer = true;
  assert.deepEqual(counts(), [0, 0, 2, 0, 0]);
  data.customers[0].isKnownCustomer = false;
  data.transactions[5].deletedAt = createdAt;
  assert.deepEqual(counts(), [0, 1, 1, 0, 0]);
  data.transactions[5].deletedAt = null;
  assert.deepEqual(counts(), [0, 0, 2, 0, 0]);
  data.transactions[5].businessDate = reference;
  assert.deepEqual(counts(), [0, 1, 2, 0, 0]);
  data.transactions[5].customerId = null;
  assert.deepEqual(counts(), [0, 1, 1, 0, 1]);
  assert.equal(report().profiles.get("TEST").rank, "regular");
});

test("rank on net receipts through reference day, including packages only once", () => {
  const data = empty();
  const rank = () => buildReport(data, options).profiles.get("TEST").rank;
  sale(data, "package", "2024-03-01", [1000000], { type: "card_sale", isVisit: false });
  assert.equal(rank(), null);
  sale(data, "usage", "2024-03-02", [0], { cardUsageId: "u" });
  data.transactionItems.at(-1).cardUsageId = "u";
  assert.equal(rank(), "potential");
  data.transactions[0].receivedAmount = data.transactionItems[0].allocatedRevenue = 900000;
  assert.equal(rank(), "new");
  const ordinary = sale(data, "ordinary", reference, [1100000]);
  assert.equal(rank(), "regular");
  refund(data, ordinary, "partial", reference, [1]);
  sale(data, "future", "2024-03-04", [1000000]);
  assert.equal(rank(), "returning");
  data.transactions.at(-2).deletedAt = createdAt;
  assert.equal(rank(), "regular");
});

test("KPI independent of day filter, ended months and empty periods", () => {
  const kpi = target => buildReport(fixture(), { reference, type: "day", target }).kpi;
  assert.equal(kpi().completion, null);
  assert.equal(kpi().requiredPerDay, null);
  assert.equal(kpi(90000).shortfall, 0n);
  assert.deepEqual(kpi(60000).completion, fraction(9000000n, 60000n));
  assert.deepEqual(kpi(90001).requiredPerDay, fraction(1n, 29n));
  assert.throws(() => kpi(0));
  const past = buildReport(empty(), { reference, kpiDate: "2024-02-01", target: 10 });
  assert.equal(past.kpi.requiredPerDay, null);
  assert.equal(past.current.finance.zeroDays, 3);
  assert.equal(past.current.finance.positiveAverage, null);
  const future = buildReport(empty(), { reference, date: "2024-04-01" });
  assert.equal(future.current.finance.calendarAverage, null);
  assert.equal(future.current.finance.highest, null);
});

test("reject orphan, over-refund, stale basis and corrupt totals", () => {
  for (const corrupt of [
    d => d.transactions.shift(),
    d => d.transactionItems[0].allocatedRevenue++,
    d => d.transactions[2].allocations[0].itemId = "wrong",
    d => d.transactions[2].refundBasis.receivedAmount++,
    d => d.transactions[3].receivedAmount = 50000,
    d => refund(d, d.transactions[0], "extra", reference, [30000, 0]),
    d => d.expenses[0].amount = 0.1
  ]) {
    const data = fixture();
    corrupt(data);
    assert.throws(() => buildReport(data, options));
  }
});

test("large ledger remains exact beyond Number.MAX_SAFE_INTEGER", () => {
  const data = empty();
  for (let i = 0; i < 10000; i++) sale(data, String(i), reference, [9007199254740991]);
  const { finance, customers, services } = buildReport(data, options).current;
  assert.equal(finance.revenue, 90071992547409910000n);
  assert.equal(services.groups[0].revenue, finance.revenue);
  assert.equal(customers.categories.potential, 1);
  assert.equal(customers.categories.vip, 9999);
});

test("group by historical IDs, retain snapshots and switch sorting", () => {
  const data = empty();
  sale(data, "one", "2024-03-01", [100, 5, 1]);
  sale(data, "two", reference, [10]);
  const [, plain, other, renamed] = data.transactionItems;
  Object.assign(plain, { serviceId: "plain", variantId: null, variantNameSnapshot: null });
  Object.assign(other, { groupId: "g2", serviceId: "other", quantity: 4 });
  renamed.groupNameSnapshot = "Đã đổi tên";
  const { groups } = buildReport(data, options).current.services;
  assert.deepEqual(groups.map(g => [g.name, g.revenue, g.performed]),
    [["TEST", 115n, 3n], ["TEST", 1n, 4n]]);
  assert.deepEqual(groups[0].children.map(s => [s.id, s.revenue, s.children.length]),
    [["s", 110n, 1], ["plain", 5n, 0]]);
  const sorted = buildReport(data, { ...options, sort: "performed" }).current.services.groups;
  assert.deepEqual(sorted.map(g => g.id), ["g2", "g"]);
});

test("reference date excludes later refunds, deleted rows and future expenses", () => {
  const data = fixture();
  data.expenses.push({ id: "future", amount: 1, businessDate: "2024-03-04" });
  const early = buildReport(data, { reference: "2024-03-02", date: "2024-02-01" });
  assert.equal(early.current.customers.receipts, 80001n);
  assert.equal(early.kpi.revenue, 120000n);
  data.transactions[2].deletedAt = createdAt;
  const { current, previous } = buildReport(data, options);
  assert.equal(current.finance.revenue, 110000n);
  assert.equal(current.finance.expenses, 95000n);
  assert.equal(previous.customers.receipts, 70001n);
  assert.deepEqual(current.customers.perDay, fraction(1n, 3n));
});

test("compare report averages across March 1–30 and leap February", () => {
  const data = empty();
  sale(data, "a", "2024-02-01", [4]);
  sale(data, "b", "2024-02-15", [3]);
  sale(data, "c", "2024-02-29", [3]);
  sale(data, "d", "2024-03-01", [6]);
  sale(data, "e", "2024-03-30", [5]);
  const { current, previous } = buildReport(data, { reference: "2024-03-30", compare: true });

  // 11/30 vs 10/29 VND per day
  assert.deepEqual(compareMetric(current.finance.calendarAverage, previous.finance.calendarAverage), {
    difference: fraction(19n, 870n), growth: fraction(1900n, 300n)
  });
  // 2/30 vs 3/29 visits per day
  assert.deepEqual(compareMetric(current.customers.perDay, previous.customers.perDay), {
    difference: fraction(-32n, 870n), growth: fraction(-3200n, 90n)
  });
  // 11/2 vs 10/3 VND per visit
  assert.deepEqual(compareMetric(current.customers.perVisit, previous.customers.perVisit), {
    difference: fraction(13n, 6n), growth: fraction(1300n, 20n)
  });
});

test("compare mixed inputs, nonpositive baselines and undefined metrics", () => {
  const half = fraction(1n, 2n);
  assert.deepEqual(compareMetric(3, 2n), { difference: 1n, growth: fraction(100n, 2n) });
  assert.deepEqual(compareMetric(1, half), { difference: fraction(1n, 2n), growth: fraction(100n, 1n) });
  assert.deepEqual(compareMetric(half, 1n), { difference: fraction(-1n, 2n), growth: fraction(-100n, 2n) });
  for (const n of [0n, -1n]) {
    assert.deepEqual(compareMetric(half, fraction(n, 3n)), {
      difference: fraction(3n - 2n * n, 6n), growth: null
    });
  }
  const missing = buildReport(empty(), options).current.customers.perVisit;
  assert.equal(compareMetric(missing, half), null);
  assert.equal(compareMetric(half, missing), null);
  assert.equal(compareMetric(null, null), null);
  assert.throws(() => compareMetric(half, fraction(1n, 0n)));
  assert.throws(() => compareMetric(Number.MAX_SAFE_INTEGER + 1, half));
});

test("preserve a one-unit cross product beyond floating point precision", () => {
  const n = 10n ** 30n;
  const result = compareMetric(fraction(n, n + 1n), fraction(n - 1n, n));
  assert.deepEqual(result.difference, fraction(1n, n * (n + 1n)));
  assert.deepEqual(result.growth, fraction(100n, n * n - 1n));
});

test("mixed variants reconcile per period, including refunds, shares and both sorts", () => {
  const data = empty();
  const source = sale(data, "old", "2024-02-01", [100, 50]);
  const unclassified = { variantId: null, variantNameSnapshot: null };
  Object.assign(data.transactionItems[0], unclassified, { quantity: 3 });
  refund(data, source, "refund", "2024-03-01", [70, 0]);
  sale(data, "new", "2024-03-02", [120, 0]);
  Object.assign(data.transactionItems.at(-1), unclassified, { quantity: 4 });
  const snapshot = structuredClone(data);
  for (const sort of ["revenue", "performed"]) {
    const { current, previous } = buildReport(data, { ...options, sort });
    for (const period of [current, previous]) {
      const service = period.services.groups[0].children[0];
      assert.equal(service.children.length, 2);
      for (const key of ["revenue", "performed"])
        assert.equal(service.children.reduce((sum, v) => sum + v[key], 0n), service[key]);
      const missing = service.children.find(v => v.id === null);
      assert.equal(missing.name, "Không phân loại");
      assert.deepEqual([missing.revenue, missing.performed],
        period === current ? [-70n, 4n] : [100n, 3n]);
      if (period === current) {
        assert.deepEqual(missing.share, fraction(-7000n, 50n));
        assert.equal(service.children[0].id, sort === "performed" ? null : "v0");
      }
    }
  }
  assert.deepEqual(data, snapshot);
});

test("only expand unclassified rows when a displayed period includes a variant", () => {
  for (const variant of [0, 1, -1]) {
    const data = empty();
    sale(data, "old", "2024-02-01", [30]);
    sale(data, "new", "2024-03-01", [40]);
    data.transactionItems.forEach((item, i) => {
      if (i !== variant) {
        delete item.variantId;
        delete item.variantNameSnapshot;
      }
    });
    const children = period => period.services.groups[0].children[0].children;
    const { current, previous } = buildReport(data, options);
    assert.deepEqual(children(current).map(v => v.id), variant < 0 ? [] : [variant === 1 ? "v0" : null]);
    assert.deepEqual(children(previous).map(v => v.id), variant < 0 ? [] : [variant === 0 ? "v0" : null]);
    assert.equal(children(buildReport(data, { reference }).current).length, variant === 1 ? 1 : 0);
  }
});

test("monthly progress follows refund dates, ignores future sales and includes today", () => {
  const data = empty();
  const old = sale(data, "old", "2024-02-29", [150]);
  sale(data, "new", "2024-03-01", [100]);
  sale(data, "later", "2024-03-04", [500]);
  const progress = () => buildReport(data, { reference, target: 100 }).kpi;
  assert.equal(progress().remainingDays, 29);
  assert.equal(progress().shortfall, 0n);
  refund(data, old, "refund", "2024-03-03", [150]);
  assert.equal(progress().revenue, -50n);
  assert.deepEqual(progress().completion, fraction(-5000n, 100n));
  assert.deepEqual(progress().requiredPerDay, fraction(150n, 29n));
});

test("calendar partitions reconcile display VND and preserve exact ratios", () => {
  for (const [month, count] of [["2023-02",28], ["2024-02",29], ["2024-04",30], ["2024-01",31], ["2025-01",31]]) {
    for (const kpiMode of ["week", "ten", "month"]) {
      const { stages, expected } = buildReport(empty(), {
        reference: "2026-01-01", kpiDate: month + "-01", target: 100003, kpiMode
      }).kpi;
      assert.equal(expected, null);
      assert.equal(stages.reduce((sum, s) => sum + s.displayTarget, 0n), 100003n);
      assert.equal(stages.reduce((sum, s) => sum + s.selected.days, 0), count);
      if (kpiMode === "ten") assert.deepEqual(stages.map(s => s.selected.days), [10,10,count - 20]);
      if (kpiMode === "week" && month === "2025-01") assert.equal(stages[0].selected.end, "2025-01-05");
      for (const s of stages) {
        assert.deepEqual(s.target, fraction(100003n * BigInt(s.selected.days), BigInt(count)));
        assert.equal(s.selected.start.slice(0, 7), month);
        assert.equal(s.selected.end.slice(0, 7), month);
      }
    }
  }
});

test("pace, refund timing, custom limits and absent targets", () => {
  const data = empty();
  const old = sale(data, "old", "2024-02-29", [150]);
  sale(data, "new", "2024-03-02", [30]);
  sale(data, "later", "2024-03-04", [500]);
  const progress = (target, kpiRange) => buildReport(data, {
    reference, target, kpiMode: kpiRange ? "custom" : "ten", kpiRange
  }).kpi;
  assert.equal(progress(310).status, "Đúng tiến độ");
  assert.equal(progress(309).status, "Vượt tiến độ");
  assert.equal(progress(311).status, "Chậm tiến độ");
  const [current, future] = progress(310).stages;
  assert.deepEqual(current.expected, fraction(930n, 31n));
  assert.equal(current.displayTarget, 100n);
  assert.equal(future.revenue, null);
  assert.equal(future.completion, null);
  refund(data, old, "refund", "2024-03-03", [150]);
  const range = { start: reference, end: "2024-03-04" };
  assert.equal(progress(null, range).stages[0].revenue, -150n);
  assert.equal(progress(null, range).delta, null);
  assert.deepEqual(progress(310, range).stages[0].completion, fraction(-465000n, 620n));
  assert.throws(() => progress(310, { ...range, end: "2024-04-01" }));
  assert.throws(() => progress(310, { ...range, end: "2024-03-01" }));
});

test("Reports carry group eligibility forward only from the qualifying visit", () => {
  const data = empty();
  data.rules = defaultRules();
  Object.assign(data.rules.tiers.vip, { visits: null, spent: null, groupIds: ["dye"] });
  for (const id of ["1", "2", "3", "4"]) {
    sale(data, id, reference, [100000]);
    if (id === "3") data.transactionItems.at(-1).groupId = "dye";
  }
  const { categories } = buildReport(data, options).current.customers;
  assert.equal(categories.returning, 1);
  assert.equal(categories.vip, 2);
});
