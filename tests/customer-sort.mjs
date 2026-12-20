import assert from "node:assert/strict";
import test from "node:test";
import { filterCustomers } from "../js/services/customers.js";

test("Directory orders filtered profiles by net spend, visits, recency or Vietnamese name", () => {
  const profiles = [
    ["An", "2026-01-02", 9007199254740992n, 1],
    ["Chi", "2026-01-01", 9007199254740993n, 4],
    ["Bình", "2026-01-03", 0n, 2]
  ].map(([name, lastVisitDate, totalSpent, visitCount]) => ({
    id:name, name, lastVisitDate, totalSpent, visitCount, channels:[{ type:"zalo" }]
  }));
  const rows = [...profiles, { ...profiles[0], name:"Dũng", id:"other", channels:[], visitCount:9 }];
  const order = sortBy => filterCustomers(rows, {keyword:"", channel:"zalo", sortBy}).map(c => c.name);
  assert.deepEqual(order("recent"), ["Bình", "An", "Chi"]);
  assert.deepEqual(order("spent"), ["Chi", "An", "Bình"]);
  assert.deepEqual(order("visits"), ["Chi", "Bình", "An"]);
  assert.deepEqual(order("name"), ["An", "Bình", "Chi"]);
});
