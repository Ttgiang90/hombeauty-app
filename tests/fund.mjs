import test from "node:test";
import assert from "node:assert/strict";
import {emptyBook, personalKey, validatePersonal, due, reviseSchedule, firstEditable} from "../js/services/personal.js";
import {cash, cashSource, reconcile, offset, protection, markIncluded} from "../js/services/fund.js";
const date = "2028-01-29";
const shop = (transactions=[],expenses=[]) => cashSource({transactions,expenses});
const entry = (id,amount,extra={}) => ({id,amount,kind:"expense",category:"Ăn uống",note:"",date,...extra});
const rent = {id:"rent",name:"Thuê",shop:true,start:"2028-02",day:1,repeat:true,amount:9000000};
const read = (b,s=shop(),day=date) => protection(validatePersonal({key:personalKey,value:b,updatedAt:new Date().toISOString()}),s,day);

test("Budget alone is not cash. Next month's rent and reserve constrain cash even before new sales",()=>{
  const b=emptyBook();
  b.bills.push(rent);
  assert.equal(read(b).flexible,null);
  assert.equal(read(b).daily,1666666);
  reconcile(b,shop(),10000000,date);
  b.fund.reserve=500000;
  assert.equal(read(b).flexible,500000);
  assert.equal(read(b).committed,0);
  b.fund.days=1;
  assert.equal(read(b).flexible,5000000);
  assert.equal(read(b,shop(),"2028-02-01").flexible,500000);
  b.fund.days=30;
  b.entries.push(entry("a",800000));
  assert.equal(read(b).shortage,300000);
  assert.equal(read(b).remaining,4200000);
  assert.equal(read(b).status,"danger");
  b.entries=[];
  b.links=[{bill:"rent",period:"2028-02",expense:"pay"}];
  const expense={id:"pay",amount:4000000,businessDate:date};
  assert.equal(read(b,shop([],[expense])).protectedAmount,5500000);
  assert.equal(read(b,shop([],[expense])).flexible,500000);
  expense.amount=9000000;
  assert.equal(read(b,shop([],[expense])).flexible,500000);
  expense.deletedAt=date;
  assert.equal(read(b,shop([],[expense])).actual,10000000);
  assert.equal(read(b,shop([],[expense])).protectedAmount,9500000);
});

test("Partial essential payments release protection on both sides, optional costs stay separate",()=>{
  const b=emptyBook();
  reconcile(b,shop(),6000000,date);
  b.bills.push({...rent,shop:false,start:"2028-01",amount:4000000,day:31},
    {...rent,id:"opt",required:false});
  const state=read(b);
  assert.equal(state.flexible,1000000);
  assert.equal(state.held[0].deadline,"2028-01-31");
  b.entries.push(entry("a",3500000,{bill:"rent",billMonth:"2028-01"}));
  assert.equal(read(b).flexible,1000000);
  assert.equal(read(b).status,"ok");
  b.entries.push(entry("b",500000,{bill:"rent",billMonth:"2028-01"}));
  assert.equal(read(b).flexible,1000000);
  assert.equal(read(b).status,"ok");
  assert.equal(read(b,shop(),"2028-02-01").held[0].deadline,"2028-02-29");
  b.bills[0].inBudget=false;
  assert.equal(read(b).spent,0);
});

test("Reconciliation, past entry, package sale, extra, refund, edit, deletion and transfers",()=>{
  const b=emptyBook();
  const tx=(type,receivedAmount,businessDate=date)=>({id:crypto.randomUUID(),type,receivedAmount,businessDate});
  const rows=[tx("service",700)];
  reconcile(b,shop(rows),2000,date);
  rows.push(tx("service",300,"2028-01-28"),tx("card_sale",500),tx("service",0),tx("service",30),tx("refund",100));
  b.entries.push(entry("x",500,{date:"2028-01-28"}),entry("y",900,{kind:"fromStore"}),entry("z",400,{kind:"toStore"}));
  assert.equal(read(b,shop(rows)).actual,2430);
  rows.at(-1).receivedAmount=50;
  assert.equal(cash(b,shop(rows),date),2480);
  rows.at(-1).deletedAt=date;
  reconcile(b,shop(rows),2500,date);
  assert.equal(b.fund.checks[1].difference,-30);
  assert.equal(read(b,shop(rows),"2028-02-01").actual,2500);
  b.entries.push(entry("payment",300));
  assert.equal(read(b,shop(rows)).actual,2200);
  b.entries.pop();
  assert.equal(read(b,shop(rows)).actual,2500);
});

test("Carry is opt-in, adjustable, never compounded and does not post spending",()=>{
  const b=emptyBook();
  reconcile(b,shop(),20000000,date);
  b.entries.push(entry("a",6000000));
  assert.equal(read(b).shortage,0);
  assert.equal(read(b).remaining,-1000000);
  assert.equal(offset(b,"2028-02"),0);
  b.fund.carry["2028-01"]=true;
  b.entries.push(entry("b",4900000,{date:"2028-02-20"}));
  assert.equal(read(b,shop(),"2028-02-01").budget,4000000);
  assert.equal(offset(b,"2028-03"),0);
  b.fund.offsets["2028-02"]=500;
  assert.equal(offset(b,"2028-02"),500);
  b.fund.offsets["2028-02"]=0;
  assert.equal(offset(b,"2028-02"),0);
  assert.equal(b.entries.length,2);
});

test("Protection includes the boundary, not next month's budget, and flags pace independently",()=>{
  const b=emptyBook();
  b.bills.push({...rent,shop:false,day:28,amount:3000000});
  reconcile(b,shop(),6000000,date);
  assert.equal(read(b).protectedAmount,3000000);
  assert.equal(read(b).committed,0);
  assert.equal(read(b).flexible,3000000);
  b.bills[0].day=29;
  assert.equal(read(b).protectedAmount,0);
  b.entries.push(entry("fast",1500000,{date:"2028-02-01"}));
  assert.equal(read(b,shop(),"2028-02-01").status,"fast");
  b.entries[0].essential=true;
  assert.equal(read(b,shop(),"2028-02-01").status,"ok");
  b.fund.days=-1;
  assert.throws(()=>read(b));
});

test("Same-day late postings covered by a check stay in both ledgers, not cash movement",()=>{
  const b=emptyBook();
  const tx={id:"same",type:"service",receivedAmount:600,businessDate:date};
  const cost={id:"same",amount:400,businessDate:date};
  b.entries.push(entry("old",200));
  reconcile(b,shop([tx]),5000,date);
  const late={...tx,id:"late",type:"refund",receivedAmount:250};
  const source=shop([tx,late],[cost]);
  b.entries.push(entry("same",100),entry("after",50));
  const preview={...b};
  markIncluded(preview,"personal:same",true);
  assert.equal(read(b,source).actual,4200);
  assert.equal(read(preview,source).actual,4300);
  for (const key of ["personal:same","expense:same","transaction:late"]) markIncluded(b,key,true);
  assert.equal(read(b,source).actual,4950);
  assert.equal(read(b,source).spent,350);
  b.entries[1].amount=170;
  b.entries.shift();
  assert.equal(read(b,source).actual,4950);
  markIncluded(b,"expense:same",false);
  assert.equal(read(b,source).actual,4550);
  reconcile(b,source,4550,date);
  assert.equal(read(b,source,"2028-02-01").actual,4550);
  assert.equal(b.fund.checks.at(-1).difference,0);
  assert.equal(cash({entries:[],fund:{checks:[{day:date,actual:5000,baseline:600}]}},shop([tx]),date),5000);
});

test("Recurring changes preserve settled, partial and outstanding periods including shop links",()=>{
  const b=emptyBook();
  b.bills.push({...rent,start:"2027-11",shop:false,amount:900});
  b.entries.push(entry("paid",900,{date:"2027-11-01",bill:"rent"}),
    entry("part",200,{bill:"rent",billMonth:"2028-01"}));
  const before=due(b,"2028-01",date,null,[],true);
  assert.equal(firstEditable(b,b.bills[0],"2028-01"),"2028-02");
  assert.throws(()=>reviseSchedule(b,"rent","2028-01",{amount:1000},"2028-01"));
  reviseSchedule(b,"rent","2028-02",{amount:1100,day:29,inBudget:false},"2028-01");
  const rows=due(b,"2028-03","2028-03-31",null,[],true);
  const stats=r=>r.map(x=>[x.period,x.deadline,x.amount,x.paid,x.outstanding]);
  assert.deepEqual(stats(rows.slice(0,3)),stats(before));
  assert.deepEqual(rows.map(x=>x.outstanding),[0,900,700,1100,1100]);
  assert.equal(read(b).committed,1600);
  assert.equal(read(b).spent,200);
  const store=emptyBook();
  store.bills.push({...rent});
  store.links=[{expense:"receipt",bill:"rent",period:"2028-03"}];
  assert.throws(()=>reviseSchedule(store,"rent","2028-03",{amount:12000000},"2028-02"));
  reviseSchedule(store,"rent","2028-04",{amount:12000000},"2028-02");
  const costs=[{id:"receipt",businessDate:"2028-03-01",amount:9000000}];
  const result=due(store,"2028-04","2028-04-30",null,costs,true);
  assert.deepEqual(result.map(x=>[x.id==="rent",x.outstanding]),[[true,9000000],[true,0],[false,12000000]]);
  read(store,shop([],costs),"2028-04-01");
});

test("Savings are protected only while held inside the shared balance, including inherited plans",()=>{
  const b=emptyBook();
  b.plans["2028-01"]={budget:5000000,savings:1000000,limits:[]};
  reconcile(b,shop(),3000000,date);
  b.fund.reserve=200000;
  assert.equal(read(b).flexible,2800000);
  b.plans["2028-01"].savingsInFund=true;
  const state=read(b,shop(),"2028-02-01");
  assert.equal(state.protectedAmount,1200000);
  assert.equal(state.flexible,1800000);
  assert.equal(state.remaining,5000000);
  b.plans["2028-02"]={...b.plans["2028-01"],savingsInFund:false};
  reconcile(b,shop(),2000000,"2028-02-01");
  assert.equal(read(b,shop(),"2028-02-01").flexible,1800000);
});

test("Mandatory personal bills can exceed the remaining budget even with ample cash",()=>{
  const b=emptyBook();
  b.bills.push({...rent,shop:false,start:"2028-01",amount:4000000});
  b.entries.push(entry("a",1500000));
  assert.equal(read(b).budgetShortage,500000);
  reconcile(b,shop(),50000000,date);
  const state=read(b);
  assert.equal(state.shortage,0);
  assert.equal(state.remaining,3500000);
  assert.equal(state.budgetShortage,500000);
  assert.equal(state.status,"danger");
  assert.equal(state.flexible,0);
  b.entries.push(entry("part",1000000,{bill:"rent"}));
  assert.equal(read(b).budgetShortage,500000);
  b.bills[0].required=false;
  assert.equal(read(b).budgetShortage,0);
});
