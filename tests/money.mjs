import test from "node:test";
import assert from "node:assert/strict";
import { calendarMoney, compactMoney, parseMoney } from "../dist/js/money.js";
import { formatNumber, formatMoney } from "../dist/js/utils.js";
import { allocateRevenue } from "../dist/js/services/finance.js";

test("VND accepts whole digits or exact triplets, with a distinct blank and safe upper bound", () => {
  assert.equal(parseMoney(""), null);
  for (const n of [0, 50, 50000, 1250000, Number.MAX_SAFE_INTEGER]) {
    assert.equal(parseMoney(String(n)), n);
    assert.equal(parseMoney(formatNumber(n)), n);
  }
  for (const bad of [" ", "12.34", "0.500", "12..345", "-5", "+1", "5,50", "1e5", "50K",
    "5 000", "01.234", "1234.567", "9.007.199.254.740.992", "9007199254740993"]) {
    assert.ok(Number.isNaN(parseMoney(bad)), bad);
  }
});

test("compact display never rounds signed daily BigInts or switches M to K to hide precision", () => {
  for (const [v, text] of [[1000,"1K"],[1010,"1,01K"],[50000,"50K"],[150000,"150K"],
    [800000,"800K"],[1000000,"1M"],[1250000,"1,25M"],[1500000,"1,5M"],[-1250000n,"-1,25M"],
    [90071992547409930000n,"90071992547409,93M"]]) assert.equal(compactMoney(v), text);
  for (const n of [0, 999, 1001, 999999, 1001000, -1250001n, 9007199254740993n]) {
    assert.equal(compactMoney(n), formatMoney(n));
    assert.equal(compactMoney(n, formatNumber), formatNumber(n));
  }
});

test("grouped VND reaches the existing distribution algorithm down to the last đồng", () => {
  assert.deepEqual(allocateRevenue(["50.000","150.000"].map(parseMoney), parseMoney("125.001")),
    [31250, 93751]);
});

test("calendar rounds signed VND by magnitude only, including the K/M carry", () => {
  for (const [value, expected] of [
    [0, "0"], [999, "999"], [1000, "1K"], [1050, "1,1K"], [12345, "12,3K"],
    [125500, "125,5K"], [999949, "999,9K"], [999950, "1M"], [999999, "1M"],
    [1000000, "1M"], [1256789, "1,26M"], [1495000, "1,5M"], [9007199254740993n, "9007199254,74M"]
  ]) {
    assert.equal(calendarMoney(value), expected);
    if (value) assert.equal(calendarMoney(-value), "-" + expected);
  }
});
