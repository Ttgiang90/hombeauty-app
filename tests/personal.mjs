import test from "node:test";
import assert from "node:assert/strict";
import { emptyBook, overview, personalKey, validatePersonal, transfers, signed } from "../js/services/personal.js";

const day = "2028-02-28";
const expense = { id:"a", kind:"expense", amount:900000, category:"Ăn uống", date:day, note:"" };
const validate = value => validatePersonal({ key:personalKey, value, updatedAt:new Date().toISOString() });

test("Unconfigured cash stays unknown. Transfers change cash alone with opposite shop sign", () => {
  const b = emptyBook();
  b.entries.push({...expense, kind:"fromStore"});
  assert.equal(overview(b,day).available, null);
  b.opening = 100000;
  b.entries.push({...expense, id:"b", kind:"toStore", amount:150000});
  const result = overview(validate(b), day);
  assert.equal(result.balance, 850000);
  assert.equal(result.remaining, 5000000);
  assert.equal(result.daily, 425000);
  assert.equal(transfers(b, day).reduce((sum,e) => sum - signed(e), 0), -750000);
  b.entries.push({...expense,id:"c", kind:"adjustment",amount:-50000});
  assert.equal(overview(validate(b),day).spent,0);
  assert.equal(overview(b,day).balance,800000);
});

test("Monthly bill, savings, category warning, linked payment, deletion and recurrence", () => {
  const b = emptyBook();
  b.opening = 2000000;
  b.plans["2028-02"] = { budget:1500000, savings:700000, limits:[{category:expense.category, amount:1000000}] };
  b.bills.push({id:"rent", name:"Nhà", amount:900000, repeat:true, start:"2028-02"});
  assert.equal(overview(validate(b),day).daily,200000);
  b.entries.push({...expense,bill:"rent"});
  const paid = overview(validate(b),day);
  assert.equal(paid.reserved,0);
  assert.equal(paid.daily,200000);
  assert.equal(paid.warnings.length,1);
  assert.equal(overview(b,"2028-03-01").reserved,900000);
  b.entries.push({...expense,id:"b",bill:"rent"});
  assert.throws(() => validate(b));
  delete b.entries[1].bill;
  assert.equal(overview(validate(b),day).available,0);
  b.entries.shift();
  assert.equal(overview(validate(b),day).reserved,900000);
});
