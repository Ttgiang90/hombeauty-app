import assert from "node:assert/strict";
import { test } from "node:test";
import { validateBackupText, validateRecords } from "../js/services/backup-validation.js";
import { checksum } from "../js/services/backup.js";
import { STORES } from "../js/migrations.js";
import { refundBasis } from "../js/services/finance-maintenance.js";

const stamp = "2026-12-12T08:00:00.000Z", day = "2026-12-12";
const base = id => ({id,createdAt:stamp,updatedAt:stamp,deletedAt:null});
const snapshot = {groupId:"g",serviceId:"s",variantId:null,groupNameSnapshot:"Gội",serviceNameSnapshot:"Gội đầu",variantNameSnapshot:null};
const data = () => Object.fromEntries(STORES.filter(n=>n!=="restoreSnapshots").map(n=>[n,[]]));
function fixture() {
  const d = data();
  d.customers.push({...base("c"),name:"TEST Hôm",phone:"",note:"",channels:[],isKnownCustomer:false});
  d.serviceGroups.push({...base("g"),name:"Gội",isActive:false,sortOrder:1});
  d.services.push({...base("s"),groupId:"g",name:"Gội mới",defaultPrice:50000,isActive:true,sortOrder:1});
  d.expenseCategories.push({...base("ec"),name:"Vật tư",icon:"",sortOrder:1,isActive:true});
  d.expenses.push({...base("e"),businessDate:day,categoryId:"ec",categoryNameSnapshot:"Vật tư",amount:10000,note:""});
  const tx = (id, type, subtotal, receivedAmount, other={}) => ({...base(id),type,isVisit:type==="service",customerId:"c",businessDate:day,subtotal,receivedAmount,note:"",appointmentId:null,relatedTransactionId:null,...other});
  const item = (id,transactionId,quantity,unitPrice,allocatedRevenue,other={}) => ({...base(id),transactionId,...snapshot,quantity,unitPrice,lineTotal:quantity*unitPrice,allocatedRevenue,cardUsageId:null,position:0,...other});
  const original = tx("t","service",50000,50000,{appointmentId:"a"});
  const originalLine = item("i","t",1,50000,50000);
  d.transactions.push(original,tx("sale","card_sale",100000,100000),tx("visit","service",0,0,{cardId:"card",cardUsageId:"u"}));
  d.transactionItems.push(originalLine,item("si","sale",1,100000,100000),item("ui","visit",1,0,0,{cardUsageId:"u"}));
  d.transactions.push({...base("r"),type:"refund",isVisit:false,customerId:"c",businessDate:day,receivedAmount:10000,note:"",relatedTransactionId:"t",allocations:[{itemId:"i",amount:10000}],refundBasis:refundBasis(original,[originalLine])});
  d.cards.push({...base("card"),customerId:"c",saleTransactionId:"sale",...snapshot,purchasedSessions:2,bonusSessions:1,openingUsedSessions:0,purchaseDate:day,expiryDate:null,isTransferred:false,status:"active",note:""});
  d.cardUsages.push({...base("u"),cardId:"card",transactionId:"visit",sessionsUsed:1,businessDate:day,note:"",...snapshot});
  d.appointments.push({...base("a"),customerId:"c",guestName:null,businessDate:day,startTime:"10:00",plannedServices:[snapshot],note:"",status:"completed",transactionId:"t"});
  d.monthlyGoals.push({...base("m"),month:"2026-12",targetAmount:15000000});
  d.settings.push({key:"theme",value:"olive",updatedAt:stamp},{key:"catalogSeedV1",value:true,updatedAt:stamp});
  d.auditLogs.push({id:"log",entityId:"gone",entityType:"monthlyGoal",action:"delete",before:{id:"gone"},after:null,createdAt:stamp});
  return JSON.parse(JSON.stringify(d));
}
async function envelope(d=fixture(), changes={}) {
  const e={appId:"hombeauty",backupVersion:1,dbVersion:2,appVersion:"0.7.1-dev",exportedAt:stamp,data:d,...changes};
  e.checksum=await checksum(e); return JSON.stringify(e);
}
test("empty and linked backup; validation does not mutate", async()=>{
  assert.equal((await validateBackupText(await envelope(data()))).counts.customers,0);
  const d=fixture(), before=JSON.stringify(d);
  assert.equal(validateRecords(d).transactions,4);
  assert.equal(JSON.stringify(d),before);
  assert.equal((await validateBackupText(await envelope(d))).counts.cardUsages,1);
});
test("envelope and integrity failures",async()=>{
  await assert.rejects(validateBackupText("not JSON"));
  for(const changes of [{appId:"other"},{backupVersion:2},{dbVersion:3},{exportedAt:"yesterday"}])
    await assert.rejects(validateBackupText(await envelope(fixture(),changes)));
  const e=JSON.parse(await envelope()); e.data.expenses[0].amount++;
  await assert.rejects(validateBackupText(JSON.stringify(e)),/Checksum/);
});
test("valid checksum cannot hide broken records",async()=>{
  for(const corrupt of [
    d=>delete d.cards,
    d=>d.customers.push({...d.customers[0]}),
    d=>d.transactions[0].receivedAmount=-1,
    d=>d.transactionItems[0].allocatedRevenue++,
    d=>d.transactionItems[0].unitPrice++,
    d=>d.cardUsages[0].sessionsUsed=5,
    d=>d.cards[0].purchasedSessions=0,
    d=>d.transactions[3].allocations[0].amount=60000,
    d=>d.appointments[0].transactionId=null,
    d=>d.monthlyGoals.push({...d.monthlyGoals[0],id:"m2"}),
    d=>d.expenses[0].categoryId="missing",
    d=>d.transactions[0].customerId="missing",
    d=>delete d.transactions[0].customerId,
    d=>d.cards[0].updatedAt="2026-12-12T08:00:01.000Z",
    d=>d.cardUsages[0].cardId="missing",
    d=>d.settings[0].value="invalid"
  ]) {
    const d=fixture();corrupt(d);
    await assert.rejects(validateBackupText(await envelope(d)));
  }
});
test("preserve historical refund and reopened appointment",async()=>{
  const d=fixture();
  d.transactions[3].deletedAt=stamp;
  d.transactions[0].deletedAt=stamp;
  d.appointments[0].status="pending";d.appointments[0].transactionId=null;
  d.transactionItems[0].unitPrice=60000;d.transactionItems[0].lineTotal=60000;
  d.transactionItems[0].allocatedRevenue=60000;
  d.transactions[0].subtotal=60000;d.transactions[0].receivedAmount=60000;
  assert.equal((await validateBackupText(await envelope(d))).counts.transactions,4);
});
test("future income is allowed; active card/refund links remain constrained",async()=>{
  const d=fixture();d.transactions[2].businessDate="2027-01-01";d.cardUsages[0].businessDate="2027-01-01";
  assert.equal((await validateBackupText(await envelope(d))).counts.transactions,4);
  d.cards[0].expiryDate="2026-12-31";
  await assert.rejects(validateBackupText(await envelope(d)));
});
