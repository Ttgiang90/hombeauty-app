import assert from "node:assert/strict";
import { test } from "node:test";
import { validateBackupText, validateRecords } from "../js/services/backup-validation.js";
import { checksum, businessDigest } from "../js/services/backup.js";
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
  d.auditLogs.push({id:"log",entityId:"gone",entityType:"monthlyGoal",action:"delete",before:{...base("gone"),month:"2025-01",targetAmount:1},after:null,createdAt:stamp});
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
  for(const changes of [{appVersion:"0.9.0-rc.1x"},{appId:"other"},{backupVersion:2},{dbVersion:3},{exportedAt:"yesterday"}])
    await assert.rejects(validateBackupText(await envelope(fixture(),changes)));
  const e=JSON.parse(await envelope()); e.data.expenses[0].amount++;
  await assert.rejects(validateBackupText(JSON.stringify(e)),/Checksum/);
});
test("valid checksum cannot hide broken records",async()=>{
  for(const corrupt of [
    d=>delete d.cards,
    d=>d.cards[0].locked="false",
    d=>d.customers[0].faceRegistered=null,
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
  d.transactions[0].appointmentReopenedAt=stamp;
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

test("current usage lines share a version even when the visit has a newer version", async () => {
  const d = fixture(), visit = d.transactions[2], usage = d.cardUsages[0];
  const covered = d.transactionItems[2];
  const newer = "2026-12-12T08:00:01.000Z";
  const extra = {...covered,id:"extra",position:1,cardUsageId:null,updatedAt:newer};
  d.transactionItems.push(extra);
  await assert.rejects(validateBackupText(await envelope(d)), /transactions/);
  extra.updatedAt = stamp;
  visit.updatedAt = usage.updatedAt = newer;
  d.transactionItems.push({...covered,id:"old",deletedAt:newer,updatedAt:newer});
  await validateBackupText(await envelope(d));
  usage.deletedAt = visit.deletedAt = newer;
  usage.restoreBlockedReason = "Không thể khôi phục vì thẻ đã đổi dịch vụ hoặc biến thể";
  await validateBackupText(await envelope(d));
  extra.updatedAt = newer;
  await assert.rejects(validateBackupText(await envelope(d)), /transactions/);
});

test("JSON comparison ignores object order, retains explicit null, array order and values", async () => {
  const {sameJson} = await import("../js/utils.js");
  assert.ok(sameJson({a:1,b:undefined,c:[undefined]},{c:[null],a:1}));
  assert.ok(!sameJson({a:null},{}));
  assert.ok(!sameJson([1,2],[2,1]));
  assert.ok(!sameJson({a:1},{a:"1"}));
  const e=JSON.parse(await envelope());
  const refund=e.data.transactions[3];
  refund.refundBasis=Object.fromEntries(Object.entries(refund.refundBasis).reverse());
  assert.equal(await checksum(e),e.checksum);
  await validateBackupText(JSON.stringify(e));
  refund.refundBasis.items[0].serviceNameSnapshot="Khác";
  await assert.rejects(validateBackupText(await envelope(e.data)),/transactions/);
});

test("H1 tied winners remain valid, unequal remainders and non-integer VND do not", async () => {
  const {validateRevenue, allocateRevenue} = await import("../js/services/finance.js");
  const lines = (totals, amounts) => totals.map((lineTotal,i)=>({lineTotal,allocatedRevenue:amounts[i]}));
  validateRevenue(lines([100,100],[50,51]),101);
  validateRevenue(lines([100,100],[51,50]),101);
  assert.deepEqual(allocateRevenue([100,200],101),[34,67]);
  for (const amounts of [[33,68],[34.5,66.5],[34,66],[-1,102]])
    assert.throws(()=>validateRevenue(lines([100,200],amounts),101));
  assert.throws(()=>validateRevenue(lines([0,0],[0,1]),1));
  assert.throws(()=>validateRevenue(lines([1,1,1],[0,0,2]),2));
});

test("H5 scope, counts, exhaustion and soft deletion", async () => {
  for (const patch of [{openingUsedSessions:1},{isTransferred:true},{isTransferred:0},
    {status:"cancelled"},{status:"exhausted"},{status:"expired"},{bonusSessions:-1},
    {purchasedSessions:1.5},{bonusSessions:Number.MAX_SAFE_INTEGER}]) {
    const d=fixture(); Object.assign(d.cards[0],patch);
    await assert.rejects(validateBackupText(await envelope(d)),/cards/);
  }
  const d=fixture();
  Object.assign(d.cards[0],{purchasedSessions:1,bonusSessions:0});
  validateRecords(d);
  d.transactions[2].deletedAt=d.cardUsages[0].deletedAt=stamp;
  d.transactions[1].deletedAt=d.cards[0].deletedAt=stamp;
  validateRecords(d);
});

test("M1 reopened appointment can change later, but a missing or future link fails", () => {
  const d=fixture(), tx=d.transactions[0], a=d.appointments[0];
  tx.deletedAt=d.transactions[3].deletedAt=stamp;
  Object.assign(a,{status:"pending",transactionId:null});
  assert.throws(()=>validateRecords(d));
  tx.appointmentReopenedAt=stamp;
  validateRecords(d);
  a.status="cancelled";
  assert.throws(()=>validateRecords(d));
  a.updatedAt="2026-12-12T08:01:00.000Z";
  validateRecords(d);
  tx.appointmentReopenedAt="2026-12-12T08:02:00.000Z";
  assert.throws(()=>validateRecords(d));
  tx.appointmentReopenedAt=stamp;
  tx.appointmentId=null;
  assert.throws(()=>validateRecords(d));
});

test("M1 supported historical blocks, action-specific audit and warnings", async () => {
  const d=fixture(), usage=d.cardUsages[0];
  usage.restoreBlockedReason="Không thể khôi phục vì thẻ đã đổi chủ thẻ";
  assert.throws(()=>validateRecords(d));
  usage.deletedAt=d.transactions[2].deletedAt=stamp;
  for (const reason of ["chủ thẻ","dịch vụ hoặc biến thể","chủ thẻ và dịch vụ hoặc biến thể"]) {
    usage.restoreBlockedReason="Không thể khôi phục vì thẻ đã đổi "+reason;
    validateRecords(d);
  }
  usage.restoreBlockedReason="TEST";
  assert.throws(()=>validateRecords(d));
  for (const patch of [{entityType:"x"},{action:"update"},{before:null},{after:{}},
    {before:{id:"gone"}},{entityId:"other"},{action:"cancel"}]) {
    const copy=fixture(); Object.assign(copy.auditLogs[0],patch);
    assert.throws(()=>validateRecords(copy),/auditLogs/);
  }
  const copy=fixture(); copy.auditLogs=[];
  const info=await validateBackupText(await envelope(copy));
  assert.ok(info.warnings.some(message=>message.includes("transactions")));
  assert.equal(info.counts.auditLogs,0);
});

test("M2 field limits and date, time, month, enum and type checks", () => {
  const d=fixture();
  d.customers[0].channels=[{type:"other",accountName:""}];
  for (const [row,key,max] of [
    [d.customers[0],"name",200],[d.customers[0],"phone",40],
    [d.customers[0].channels[0],"accountName",200],[d.expenseCategories[0],"icon",64],
    ...["serviceGroups","services","expenseCategories"].map(s=>[d[s][0],"name",200]),
    ...["customers","appointments","expenses","transactions"].map(s=>[d[s][0],"note",5000])
  ]) {
    row[key]="ệ".repeat(max);
    validateRecords(d);
    row[key]+="x";
    assert.throws(()=>validateRecords(d));
    row[key]=1;
    assert.throws(()=>validateRecords(d));
    row[key]="TEST";
  }
  for (const [row,key,value] of [[d.monthlyGoals[0],"month","0999-01"],
    [d.appointments[0],"startTime","24:00"],[d.transactions[0],"businessDate","2026-02-29"],
    [d.services[0],"isActive",1],[d.services[0],"sortOrder",-1],
    [d.customers[0].channels[0],"type","email"]]) {
    const old=row[key]; row[key]=value; assert.throws(()=>validateRecords(d)); row[key]=old;
  }
});

function splitRefund() {
  const d = fixture(), [source,,,refund] = d.transactions;
  const first = d.transactionItems[0];
  const second = {...first,id:"second",position:1};
  d.transactionItems.push(second);
  source.subtotal = source.receivedAmount = 100000;
  refund.refundBasis = JSON.parse(JSON.stringify(refundBasis(source, [first, second])));
  refund.allocations = [first,second].map(item => ({itemId:item.id,amount:5000}));
  return d;
}

function log(d, entityType, action, before, after) {
  const wrap = value => value && entityType === "transaction" ? {transaction:value,items:[]} : value;
  d.auditLogs.push(structuredClone({id:"log"+d.auditLogs.length,entityType,action,
    entityId:(after ?? before).id,createdAt:stamp,before:wrap(before),after:wrap(after)}));
}

test("D1 C1: a sole refund must follow the original weights and tie order, even in trash", async () => {
  for (const deletedAt of [null,stamp]) {
    const d = splitRefund(), refund = d.transactions[3];
    refund.deletedAt = deletedAt;
    refund.receivedAmount++;
    refund.allocations[0].amount++;
    validateRecords(d);
    refund.allocations[0].amount--;
    refund.allocations[1].amount++;
    await assert.rejects(validateBackupText(await envelope(d)), /transactions/);
  }
});

test("D1 C1: a deleted sibling may explain a saved split; same-revision audit cannot disagree", async () => {
  const d = splitRefund(), refund = d.transactions[3];
  // First 1 đồng goes to line one. While it is active the next goes to line two.
  refund.receivedAmount = 1;
  refund.allocations[0].amount = 0;
  refund.allocations[1].amount = 1;
  d.transactions.push({...structuredClone(refund),id:"earlier",deletedAt:stamp,
    allocations:[{itemId:"i",amount:1},{itemId:"second",amount:0}]});
  const before = JSON.stringify(d);
  const info = await validateBackupText(await envelope(d));
  assert.ok(info.warnings.some(w => w.includes("transactions")));
  assert.equal(JSON.stringify(d),before);
  log(d,"transaction","create",null,refund);
  validateRecords(d);
  refund.allocations[0].amount = 1;
  refund.allocations[1].amount = 0;
  await assert.rejects(validateBackupText(await envelope(d)),/auditLogs/);
});

test("D1 C1: validate both refund snapshots, immutable fields and soft-delete transitions", async () => {
  const d = splitRefund(), refund = d.transactions[3];
  const current = {...refund,note:"TEST",updatedAt:"2026-12-12T08:01:00.000Z"};
  d.transactions[3] = current;
  log(d,"transaction","update",refund,current);
  validateRecords(d);
  for (const change of [
    r => r.allocations=[],
    r => r.allocations[0].amount++,
    r => r.refundBasis.items[0].allocatedRevenue++,
    r => r.refundBasis.items[0].serviceNameSnapshot="Khác",
    r => r.relatedTransactionId="sale",
    r => r.businessDate="9999-12-31",
    r => r.deletedAt=stamp,
    r => r.receivedAmount=0
  ]) {
    const copy = structuredClone(d);
    change(copy.auditLogs.at(-1).before.transaction);
    await assert.rejects(validateBackupText(await envelope(copy)),/auditLogs/);
  }
  current.deletedAt = current.updatedAt;
  d.auditLogs.pop();
  log(d,"transaction","delete",refund,current);
  assert.throws(()=>validateRecords(d),/auditLogs/); // delete cannot edit a note
});

test("D1 C1: reject impossible create, update and cancel states and orphan audit", () => {
  const d = fixture(), a = d.appointments[0];
  const pending = {...a,status:"pending",transactionId:null};
  const cancelled = {...pending,status:"cancelled"};
  for (const args of [
    ["appointment","create",null,a],
    ["appointment","update",cancelled,pending],
    ["appointment","update",pending,cancelled],
    ["appointment","cancel",a,cancelled],
    ["expense","create",null,{...d.expenses[0],deletedAt:stamp}],
    ["expense","create",null,{...d.expenses[0],id:"absent"}]
  ]) {
    const copy = structuredClone(d);
    log(copy,...args);
    assert.throws(()=>validateRecords(copy),/auditLogs/);
  }
});

test("D1 C3: future refunds fail even with a valid checksum; optional card fields may be absent", async () => {
  for (const deletedAt of [null,stamp]) {
    const d = fixture();
    Object.assign(d.transactions[3],{businessDate:"9999-12-31",deletedAt});
    await assert.rejects(validateBackupText(await envelope(d)), /transactions/);
  }
  const d = fixture();
  delete d.cards[0].variantId;
  delete d.cards[0].variantNameSnapshot;
  delete d.cards[0].expiryDate;
  delete d.transactionItems[2].variantId;
  delete d.cardUsages[0].variantNameSnapshot;
  await validateBackupText(await envelope(d));
  d.cards[0].variantNameSnapshot = "Không có biến thể";
  assert.throws(()=>validateRecords(d),/cards/);
});

test("D1 C3: limits apply before trimming, receipt digest remains optional", async () => {
  const d = fixture();
  const receipt = {key:"lastBackupAt",value:stamp,updatedAt:stamp};
  d.settings.push(receipt);
  await validateBackupText(await envelope(d));
  receipt.digest = "a".repeat(64);
  validateRecords(d);
  for (const patch of [{updatedAt:null},{digest:"broken"},{digest:0}]) {
    const copy = structuredClone(d);
    Object.assign(copy.settings.at(-1),patch);
    assert.throws(()=>validateRecords(copy),/settings/);
  }
  for (const [row,key,size] of [[d.customers[0],"phone",40],[d.expenses[0],"note",5000],
    [d.expenseCategories[0],"icon",64],[d.services[0],"name",200]]) {
    row[key] = " ".repeat(size-1) + "1";
    validateRecords(d);
    row[key] += " ";
    assert.throws(()=>validateRecords(d));
    row[key] = "1";
  }
});

test("D1 C1: missing history is allowed, duplicate creation and conflicting revisions are not", () => {
  const d = splitRefund(), refund = d.transactions[3];
  const next = {...refund,note:"TEST",updatedAt:"2026-12-12T08:01:00.000Z"};
  d.transactions[3] = next;
  log(d,"transaction","update",refund,next);
  log(d,"transaction","create",null,refund); // audit IDs need not follow time
  validateRecords(d);
  log(d,"transaction","create",null,refund);
  assert.throws(()=>validateRecords(d),/auditLogs/);
  d.auditLogs.pop();
  d.auditLogs.at(-1).after.transaction.note = "other";
  assert.throws(()=>validateRecords(d),/auditLogs/);
});

test("customer reminder participates in checksum, digest and both audit snapshots", async () => {
  const d = fixture();
  const c = d.customers[0];
  const old = await businessDigest(d);
  c.reminder = "Đ".repeat(80);
  assert.notEqual(await businessDigest(d), old);
  log(d, "customer", "update", { ...c, reminder: "S101" }, c);
  const text = await envelope(d);
  await validateBackupText(text);
  await assert.rejects(validateBackupText(text.replace("S101", "S102")), /Checksum/);
  const audit = d.auditLogs.at(-1);
  for (const row of [c, audit.before, audit.after]) {
    const saved = row.reminder;
    for (const bad of ["x".repeat(81), 4, null, " trailing ", "A\nB", "a\rb", "a\u2028b"]) {
      row.reminder = bad;
      await assert.rejects(validateBackupText(await envelope(d)), /Gợi nhớ/);
    }
    row.reminder = saved;
  }
});
