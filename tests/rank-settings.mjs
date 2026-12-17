import test from "node:test";
import assert from "node:assert/strict";
import { currentRules, customerRanks, defaultRules, profileRank, rankKey, validateRankRow } from "../js/services/ranks.js";
import { validateRecords } from "../js/services/backup-validation.js";
import { backupStores } from "../js/services/backup-capacity.js";
import { businessDigest } from "../js/services/backup.js";

function fixture() {
  return { key: rankKey, updatedAt: "2026-01-01T00:00:00.000Z", value: {
    version: 1, groupIds: [], potential: 600000,
    regular: { visits: 3, spent: 800000 }, loyal: { visits: 6, spent: 1500000 },
    vip: { visits: 9, spent: 2500000 }
  } };
}

test("Custom thresholds keep first-visit cap and highest matching rank", () => {
  const rules = validateRankRow(fixture()).value;
  for (const [visits, spent, rank] of [
    [0, 5000000, null], [1, 599999, "new"], [1, 600000, "potential"], [1, 4000000, "potential"],
    [2, 799999, "returning"], [2, 800000, "regular"], [3, 0, "regular"],
    [2, 1500000, "loyal"], [6, 1, "loyal"], [3, 2500000, "vip"], [9, 0, "vip"]
  ]) assert.equal(profileRank(visits, true, BigInt(spent), rules), rank);
});

test("Group IDs qualify performed lines only, independent of display names and catalog moves", () => {
  const rules = defaultRules(["stable"]);
  const reference = "2026-01-01";
  const visit = { id: "visit", customerId: "a", type: "service", isVisit: true,
    receivedAmount: 700000, businessDate: reference };
  const line = { transactionId: visit.id, groupId: "stable", groupNameSnapshot: "Renamed" };
  const rank = (transaction, item) => customerRanks([transaction], reference, null, [item], rules).get("a") ?? null;
  assert.equal(rank(visit, line), "potential");
  assert.equal(rank(visit, { ...line, groupId: "other", groupNameSnapshot: "Duỗi tóc" }), "new");
  assert.equal(rank(visit, { ...line, deletedAt: reference }), "new");
  assert.equal(rank(visit, { ...line, isUpgradeSurcharge: true }), "new");
  assert.equal(rank({ ...visit, type: "card_sale", isVisit: false }, line), null);
  assert.equal(rank({ ...visit, deletedAt: reference }, line), null);
  assert.equal(rank({ ...visit, businessDate: "2026-01-02" }, line), null);
});

test("Strict rank validation and backup receipts cover all thresholds and groups", async () => {
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  const original = await businessDigest(data);
  const row = fixture();
  data.settings.push(row);
  validateRecords(data);
  const saved = await businessDigest(data);
  assert.notEqual(saved, original);
  row.value.groupIds.push("stable");
  assert.notEqual(await businessDigest(data), saved);
  for (const mutate of [
    r => r.potential = 0, r => r.regular.visits = 1, r => r.regular.visits = 2.5,
    r => r.regular.spent = r.potential, r => r.loyal.visits = r.regular.visits,
    r => r.vip.spent = r.loyal.spent - 1, r => r.vip.visits = Number.MAX_SAFE_INTEGER + 1,
    r => r.groupIds = ["g", "g"], r => r.groupIds = [null], r => r.version++, r => delete r.vip
  ]) {
    const bad = fixture();
    mutate(bad.value);
    assert.throws(() => validateRankRow(bad));
    assert.throws(() => validateRecords({ ...data, settings: [bad] }), /settings/);
  }
});

test("Legacy settings retain thresholds, group IDs and the stored receipt", async () => {
  const row = fixture();
  row.value.groupIds.push("straight");
  const original = structuredClone(row);
  const rules = currentRules(validateRankRow(row).value);
  validateRankRow({ ...row, value: rules });
  assert.equal(rules.tiers.vip.name, "Tri kỷ");
  assert.equal(rules.tiers.potential.spent, row.value.potential);
  assert.deepEqual(rules.tiers.potential.groupIds, ["straight"]);
  for (const key of ["regular", "loyal", "vip"]) {
    const { visits, spent, mode } = rules.tiers[key];
    assert.deepEqual({ visits, spent }, row.value[key]);
    assert.equal(mode, "any");
  }
  rules.tiers.potential.groupIds.push("extra");
  assert.deepEqual(row, original);
  const data = Object.fromEntries(backupStores.map(key => [key, []]));
  data.settings.push({ ...row, value: rules });
  const saved = await businessDigest(data);
  rules.tiers.vip.name = "Bạn thân";
  assert.notEqual(await businessDigest(data), saved);
});

test("Mandatory gate precedes OR and AND, including historical services and refunds", () => {
  const rules = defaultRules(["dye"]);
  Object.assign(rules.tiers.vip, { minimum: 3, visits: null, spent: 4000000, groupIds: ["dye"] });
  const date = "2026-01-01";
  const rows = [];
  const add = (id, receivedAmount, type = "service") => rows.push({ id, receivedAmount, type,
    isVisit: type === "service", customerId: "a", businessDate: date });
  const lines = [{ transactionId: "one", groupId: "dye" }];
  const rank = () => customerRanks(rows, date, null, lines, rules).get("a");
  add("one", 4000000);
  assert.equal(rank(), "potential");
  add("two", 0);
  assert.equal(rank(), "loyal");
  add("three", 0);
  rules.tiers.vip.mode = "all";
  assert.equal(rank(), "vip");
  add("refund", 1, "refund");
  assert.equal(rank(), "loyal");
  rules.tiers.vip.mode = "any";
  assert.equal(rank(), "vip");
  lines[0].deletedAt = date;
  assert.equal(rank(), "loyal");
});

test("Reject invalid identities, fallback criteria, empty rules and invalid gates", () => {
  for (const change of [
    t => t.new.name = "quen", t => t.new.name = "", t => t.vip.color = "pink",
    t => t.loyal.icon = "invalid", t => t.returning.minimum = 1, t => t.vip.minimum = 1,
    t => t.regular.mode = "none", t => t.potential.visits = 2, t => t.vip.groupIds = [],
    t => t.potential.spent = null, t => t.regular.visits = 10
  ]) {
    const value = defaultRules();
    change(value.tiers);
    assert.throws(() => validateRankRow({ ...fixture(), value }));
  }
});
