import test from "node:test";
import assert from "node:assert/strict";
import {emptyBook,personalKey,validatePersonal} from "../js/services/personal.js";
import {cashSource,protection,reconcile,markIncluded} from "../js/services/fund.js";
import {breakdown} from "../js/services/cashflow.js";

const date = "2027-01-31", tomorrow = "2027-02-01", M = 1000000;
const source = cashSource({transactions:[],expenses:[]});
function fixture(actual = 12*M) {
  const b = emptyBook();
  if (actual !== null) reconcile(b,source,actual,date);
  b.bills = [7,2].map((n,i) => ({id:String(i),amount:n*M,start:"2027-01",day:31,
    repeat:false,shop:!i,name:i?"Nhà":"Mặt bằng"}));
  b.debts = [{id:"d",name:"Vay",amount:3*M,received:false,date,note:"",
    schedule:[{date:tomorrow,amount:M,fee:0},{date:"2027-05-01",amount:2*M,fee:0}]}];
  b.flows = [];
  return b;
}
const pay = (amount,fee=0) => ({id:"p",kind:"payment",debt:"d",date,amount,fee,note:""});
const read = (b,at=date) => protection(validatePersonal({key:personalKey,updatedAt:new Date().toISOString(),value:b}),source,at);

test("12M shared, 7M operations, 2M living, 1M upcoming debt: payment leaves 2M free",()=>{
  const b = fixture();
  assert.deepEqual(read(b).tiers,[7*M,2*M,M]);
  assert.equal(read(b).flexible,2*M);
  b.flows.push(pay(M));
  const s = read(b,tomorrow);
  assert.deepEqual([s.actual,s.protectedAmount,s.free,s.flexible,s.spent],[11*M,9*M,2*M,2*M,0]);
  assert.equal(s.debts[0].balance,2*M);
});

test("Early principal and fees release only matched reserves, editing and deleting recompute",()=>{
  const b = fixture();
  b.debts[0].schedule[0].fee = 50000;
  b.flows.push(pay(400000,20000));
  const s = read(b);
  assert.deepEqual([s.actual,s.debts[0].balance,s.tiers[2],s.free],[11580000,2600000,630000,1950000]);
  b.debts[0].schedule[1].date = "2027-05-10";
  assert.equal(read(b,"2027-02-02").debts[0].status,"Quá hạn");
  b.flows[0].amount = 4*M;
  assert.throws(()=>read(b),/vượt/);
  b.flows[0].amount = M;
  assert.equal(read(b).tiers[2],30000);
  b.flows.pop();
  assert.equal(read(b).tiers[2],1050000);
  b.flows.push(pay(3*M,50000));
  assert.equal(read(b).debts[0].status,"Đã trả hết");
});

test("Loan counted once, backfill flags and reconciliation survive serialization",()=>{
  const b = fixture();
  b.debts[0].received = true;
  assert.equal(read(b).actual,15*M);
  markIncluded(b,"loan:d",true);
  assert.equal(read(b).actual,12*M);
  b.flows.push(pay(M),{id:"a",kind:"otherIn",date,amount:40000,note:""});
  markIncluded(b,"flow:a",true);
  assert.equal(read(b).actual,11*M);
  reconcile(b,source,10*M,date);
  b.flows.push({id:"b",kind:"otherOut",date,amount:50000,note:""});
  assert.equal(read(JSON.parse(JSON.stringify(b)),tomorrow).actual,9950000);
  assert.deepEqual(breakdown(b,source,"2027-01"),{income:0,expense:0,storeIn:0,storeOut:0,
    loan:3*M,payment:M,otherIn:40000,otherOut:50000});
  b.flows.push(pay(M));
  assert.throws(()=>read(b));
});

test("Unknown balance, incomplete schedules, shortages and budget remain independent",()=>{
  const b = fixture(null);
  b.debts[0].schedule = [];
  assert.equal(read(b).flexible,null);
  assert.equal(read(b).debts[0].unscheduled,3*M);
  const low = fixture(6*M);
  assert.deepEqual(read(low).gaps,[M,2*M,M]);
  assert.equal(read(low).shortage,4*M);
  const high = fixture(30*M);
  high.entries.push({id:"e",kind:"expense",category:"Ăn uống",amount:6*M,date,note:""});
  assert.equal(read(high).flexible,0);
  assert.equal(read(high).free,14*M);
});

test("Daily/monthly sources ignore transfers, deleted expenses and package face values",()=>{
  const b = fixture();
  b.entries.push({kind:"toStore",amount:90,date},{kind:"income",amount:5,date:tomorrow});
  const s = cashSource({transactions:["card_sale","service","refund"].map((type,id)=>({
    id,type,businessDate:date,receivedAmount:[100,0,20][id]})),
    expenses:[{businessDate:date,amount:30},{businessDate:date,amount:10,deletedAt:date}]});
  assert.deepEqual(breakdown(b,s,date),{income:0,expense:0,storeIn:80,storeOut:30,loan:0,payment:0,otherIn:0,otherOut:0});
  assert.equal(breakdown(b,s,"2027-02").income,5);
});

test("Reclassifying a linked plan as owner pay excludes it from operating reserves without rewriting it",()=>{
  const b = fixture();
  b.bills[0].source = "linked";
  const snapshot = structuredClone(b);
  const s = cashSource({transactions:[],expenses:[]},[{id:"linked",kind:"owner"}]);
  assert.deepEqual(protection(b,s,date).tiers,[0,2*M,M]);
  assert.deepEqual(b,snapshot);
});

test("Existing overdue debt is protected from opening day without a bank deposit",()=>{
  const b = fixture();
  b.debts[0].schedule[0].date = "2026-12-01";
  assert.equal(read(b).actual,12*M);
  assert.equal(read(b).debts[0].status,"Quá hạn");
  assert.equal(read(b).tiers[2],M);
  b.debts[0].received = true;
  assert.throws(()=>read(b),/ngày đến hạn/);
});

test("Unscheduled balances qualify both estimates until scheduled or repaid",()=>{
  const b = fixture();
  assert.equal(read(b).status,"ok");
  b.debts[0].schedule.pop();
  assert.equal(read(b).provisional,true);
  assert.equal(read(b).status,"provisional");
  b.debts[0].schedule = [];
  assert.equal(read(b).status,"provisional");
  b.flows.push(pay(3*M));
  assert.equal(read(b).provisional,false);
  assert.equal(read(b).status,"ok");
  const low = fixture(M);
  low.debts[0].schedule = [];
  assert.equal(read(low).status,"danger");
  assert.equal(read(low).provisional,true);
});

test("Only explicit flexible debt removes schedule uncertainty, voluntary goals never reserve funds",()=>{
  const b=fixture();
  b.debts[0].schedule=[];
  assert.equal(read(b).provisional,true);
  Object.assign(b.debts[0],{flexible:true,target:2*M,targetMonth:"2027-01"});
  const before=read(b);
  assert.equal(before.provisional,false);
  assert.equal(before.protectedAmount,9*M);
  b.flows.push(pay(500000,25000));
  const after=read(b);
  assert.equal(after.actual,11475000);
  assert.equal(after.debts[0].balance,2500000);
  assert.equal(after.spent,0);
  assert.equal(read(b,tomorrow).actual,11475000);
  b.debts[0].schedule.push({date:tomorrow,amount:M,fee:0});
  assert.throws(()=>read(b));
});
