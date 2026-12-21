import test from "node:test";
import assert from "node:assert/strict";
import {emptyBook, personalKey, validatePersonal} from "../js/services/personal.js";
import {cash, cashSource, reconcile, offset, protection} from "../js/services/fund.js";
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
  const tx=(type,receivedAmount,businessDate=date)=>({type,receivedAmount,businessDate});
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
