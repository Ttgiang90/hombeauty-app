import test from "node:test";
import assert from "node:assert/strict";
import { emptyBook, overview, personalKey, validatePersonal, planFor, transfers, signed } from "../js/services/personal.js";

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

test("Plans inherit across gaps and year boundaries without mutating earlier months", () => {
  const b = emptyBook();
  const original = {budget:3000000, savings:500000, limits:[{category:expense.category, amount:700000}]};
  b.plans["2027-12"] = structuredClone(original);
  assert.equal(planFor(b,"2027-11").budget,5000000);
  const inherited = planFor(b,"2028-02");
  assert.deepEqual(inherited,original);
  inherited.limits[0].amount = 1;
  assert.deepEqual(b.plans,{"2027-12":original});
  b.plans["2028-03"] = {budget:4000000,savings:0,limits:[]};
  assert.deepEqual(planFor(validate(b),"2028-04"),b.plans["2028-03"]);
  assert.deepEqual(planFor(b,"2028-01"),original);
});

test("One-off bill keeps only its unpaid balance, including after late edits and deletion", () => {
  const b = emptyBook();
  b.opening = 3000000;
  b.bills.push({id:"fee",name:"Phí",start:"2028-02",repeat:false,amount:900000});
  const feb = () => overview(validate(b),"2028-02-29");
  const april = () => overview(validate(b),"2028-04-30");
  assert.equal(april().reserved,900000);
  b.entries.push({...expense,bill:"fee",amount:200000}); // legacy link
  b.entries.push({...expense,id:"b",bill:"fee",billMonth:"2028-02",amount:300000});
  assert.equal(feb().reserved,400000);
  assert.equal(feb().available,2100000);
  b.entries.push({...expense,id:"c",date:"2028-04-10",bill:"fee",billMonth:"2028-02",amount:400000});
  assert.equal(overview(b,"2028-04-09").reserved,400000);
  assert.equal(april().reserved,0);
  assert.equal(april().spent,400000);
  assert.equal(april().available,2100000);
  assert.equal(feb().reserved,400000);
  b.entries[2].amount++;
  assert.throws(april,/vượt/);
  b.entries[2].amount = 100000;
  assert.equal(april().reserved,300000);
  b.entries.splice(1,1);
  assert.equal(april().reserved,600000);
  b.entries[1].billMonth = "2028-03";
  assert.throws(april);
});

test("Recurring arrears remain distinct after stopping and never generate actual expenses", () => {
  const b = emptyBook();
  b.bills.push({id:"rent",name:"Nhà",start:"2027-12",end:"2028-03",repeat:true,amount:900000});
  const state = () => overview(validate(b),"2028-05-31");
  assert.equal(state().reserved,2700000);
  assert.equal(state().spent,0);
  b.entries.push({...expense,bill:"rent",date:"2028-05-01",billMonth:"2028-01"});
  b.entries.push({...expense,id:"b",bill:"rent",date:"2028-05-02",billMonth:"2027-12",amount:100000});
  assert.deepEqual(state().pending.map(x=>[x.period,x.outstanding]),[["2027-12",800000],["2028-02",900000]]);
  assert.equal(state().reserved,1700000);
  assert.equal(b.entries.length,2);
  b.entries[1].date = "2027-11-01";
  assert.throws(state);
});

test("A single historical expense above estimate remains readable without negative reserves", () => {
  const b = emptyBook();
  b.bills.push({id:"fee",name:"Phí",start:"2028-02",repeat:false,amount:700000});
  b.entries.push({...expense,bill:"fee"});
  const before = structuredClone(b);
  assert.equal(overview(validate(b),day).reserved,0);
  assert.deepEqual(b,before);
});
