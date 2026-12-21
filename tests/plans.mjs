import test from "node:test";
import assert from "node:assert/strict";
import { ownerCoverage, planKey, project, parseRate, validatePlan } from "../js/plan.js";
import { backupStores } from "../js/services/backup-capacity.js";
import { validateRecords } from "../js/services/backup-validation.js";
import { businessDigest, checksum } from "../js/services/backup.js";

function fixture(month = "2026-12") {
  const item = amount => ({ id: crypto.randomUUID(), label: "TEST", amount });
  return { key: planKey(month), revision: crypto.randomUUID(), updatedAt: new Date().toISOString(),
    value: { version: 1, month, fixed: [item(6000000), item(2000000)], rate: parseRate("15"),
      owner: 7000000, average: 100000 } };
}

test("Estimate thresholds and visits use exact ceiling, not rounded percentages", () => {
  const { value } = fixture();
  assert.deepEqual(project(value), { total: 8000000n, ownerGoal:7000000n, savings:0n, margin: 8500, breakEven: 9411765n,
    target: 17647059n, breakVisits: 95n, targetVisits: 177n });
  value.rate = 0;
  value.owner = null;
  value.average = null;
  assert.deepEqual(project(value), { total: 8000000n, ownerGoal:0n, savings:0n, margin: 10000, breakEven: 8000000n,
    target: null, breakVisits: null, targetVisits: null });
  value.fixed.forEach(i => i.amount = 0);
  value.average = value.owner = 0;
  assert.deepEqual(project(value), { total: 0n, ownerGoal:0n, savings:0n, margin: 10000, breakEven: 0n,
    target: 0n, breakVisits: null, targetVisits: null });
  value.fixed.forEach(i => i.amount = Number.MAX_SAFE_INTEGER);
  value.rate = parseRate("99,99");
  assert.equal(project(value).breakEven, 180143985094819820000n);
  assert.equal(parseRate("0.01"), 1);
  for (const rate of ["", "100", "1.234", "-1", "1e1", "123", "NaN", "0,"]) assert.throws(() => parseRate(rate));
});

test("Strict monthly records validated in the writer and backup reader", () => {
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  for (const mutate of [
    row => row.key += "1", row => row.revision = "x", row => row.updatedAt = null, row => row.extra = true,
    row => row.value.version++, row => row.value.month = "2026-13", row => row.value.month = "2026-01",
    row => row.value.rate = 10000, row => row.value.rate = -1, row => row.value.rate = 1.2,
    row => row.value.rate = null, row => row.value.fixed = [], row => row.value.owner = -1,
    row => delete row.value.average, row => row.value.average = Number.MAX_SAFE_INTEGER + 1,
    row => row.value.fixed.push(row.value.fixed[0]), row => row.value.fixed[0].id = "__proto__",
    row => row.value.fixed[0].label = " ", row => row.value.fixed[0].amount = null,
    row => row.value.fixed[0].amount = "10", row => row.value.fixed[0].label = "x\nTEST"
  ]) {
    const row = fixture();
    mutate(row);
    data.settings = [row];
    assert.throws(() => validatePlan(row));
    assert.throws(() => validateRecords(data), /settings/);
  }
  data.settings = [fixture(), fixture()];
  assert.throws(() => validateRecords(data), /settings/);
});

test("Plan digest is canonical, compatible with old receipts and excludes device settings", async () => {
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  const { settings, ...business } = data;
  const old = await checksum({ data: business });
  settings.push({ key: "theme", value: "olive" });
  assert.equal(await businessDigest(data), old);
  const row = fixture();
  settings.push(row, fixture("2026-11"));
  validateRecords(data);
  const digest = await businessDigest(data);
  assert.notEqual(digest, old);
  settings.reverse();
  row.revision = crypto.randomUUID();
  assert.equal(await businessDigest(data), digest);
  row.value.rate++;
  assert.notEqual(await businessDigest(data), digest);
});

test("Shared settings and explicit deletion survive backup validation and affect receipts", async () => {
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  const legacy = fixture();
  data.settings.push(legacy);
  const original = await businessDigest(data);
  const { month, ...value } = legacy.value;
  const shared = { ...fixture(), key: "businessSettings", value: { ...value, version: 2 } };
  data.settings.push(shared);
  validateRecords(data);
  assert.deepEqual(project(shared.value), project(legacy.value));
  const saved = await businessDigest(data);
  assert.notEqual(saved, original);
  shared.value.rate++;
  assert.notEqual(await businessDigest(data), saved);
  shared.value.month = month;
  assert.throws(() => validateRecords(data), /settings/);
  shared.value = null;
  validateRecords(data);
  const cleared = await businessDigest(data);
  assert.notEqual(cleared, saved);
  assert.notEqual(cleared, original);
});

test("Operating costs precede owner compensation and savings are separate", () => {
  const {month,...value} = fixture().value;
  value.version = 2;
  value.fixed[1].kind = "owner";
  value.fixed.push({id:crypto.randomUUID(), label:"Dự phòng", amount:3000000, kind:"savings"});
  value.rate = 2000;
  const result = project(value);
  assert.equal(result.breakEven,7500000n);
  assert.equal(result.target,16250000n);
  assert.equal(result.savings,3000000n);
  assert.equal(ownerCoverage(result,-500000n),0n);
  assert.equal(ownerCoverage(result,7500000n),0n);
  assert.equal(ownerCoverage(result,10000000n),2000000n);
  assert.equal(ownerCoverage(result,20000000n),7000000n);
  value.owner = null;
  assert.equal(project(value).target,10000000n);
  value.fixed[1].kind = "invalid";
  assert.throws(() => project(value));
});
