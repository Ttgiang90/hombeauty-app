import test from "node:test";
import assert from "node:assert/strict";
import { parseDay, parseClock } from "../js/screens/date-time.js";

test("Quick dates use the selected year, including leap centuries", () => {
  assert.equal(parseDay("2512","2031"),"2031-12-25");
  assert.equal(parseDay("25122026","2031"),"2026-12-25");
  assert.equal(parseDay("29/02/2000"),"2000-02-29");
  assert.equal(parseDay("0101","0001"),"0001-01-01");
  for (const invalid of ["29021900","2902","3104","0001","1113","011","251220","00122025","25120000"])
    assert.throws(()=>parseDay(invalid,"2025"));
});

test("Quick clock accepts minute precision and rejects overflow", () => {
  for (const [text,expected] of [["930","09:30"],["16","16:00"],["1600","16:00"],
    ["0000","00:00"],["2359","23:59"],["7:08","07:08"],["956","09:56"]])
    assert.equal(parseClock(text),expected);
  for (const invalid of ["24","2400","1260","960","24:00","","09300","1:1","-100"])
    assert.throws(()=>parseClock(invalid));
});
