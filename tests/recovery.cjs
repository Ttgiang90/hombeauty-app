const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const { chromium } = require("playwright");
const { testServer, testPage } = require("./server.cjs");
let revision = "35778c4";
const server = testServer("HomBeautyRecoveryTEST", {revision: () => revision});

async function setup() {
  window.api = await import("/js/db.js");
  window.db = await api.openDB();
  if (db.name !== "HomBeautyRecoveryTEST") throw Error("TEST only");
  for (const module of ["backup","restore","customers","finance","finance-maintenance"]) {
    Object.assign(window, await import("/js/services/"+module+".js"));
  }
  window.rejected = async (promise, pattern) => {
    try { await promise; } catch (e) { if (pattern.test(e.message)) return; throw e; }
    throw Error("Expected rejection: "+pattern);
  };
  window.dump = async () => JSON.stringify(await readBackupData(api.openDB,true));
}

async function receipt() {
  const stamp = new Date().toISOString(), businessDate = "2020-04-01";
  const fields = {name:"TEST",isActive:true,createdAt:stamp,updatedAt:stamp,sortOrder:1};
  await api.addRecord("serviceGroups",{...fields,id:"g"});
  await api.addRecord("services",{...fields,id:"s",groupId:"g",defaultPrice:100});
  const {transaction} = await createIncome({businessDate,items:[{serviceId:"s"}]});
  const {refunds} = await maintenance.getRecord("income",transaction.id);
  await maintenance.saveRefund(transaction.id,{version:refunds.version,businessDate,receivedAmount:41});
  const basis = (await api.getAll("transactions")).find(t=>t.type==="refund").refundBasis;
  if (!["cardId","cardUsageId"].every(k=>Object.hasOwn(basis,k) && basis[k]===undefined)) throw Error("refund fixture");
  const snapshot = {id:"latest",createdAt:stamp,payload:JSON.parse(await (await createBackup()).text())};
  const tx = db.transaction("restoreSnapshots","readwrite");
  tx.objectStore("restoreSnapshots").add(snapshot);
  await saveCustomer({name:"TEST B"});
  window.file = await createBackup();
  const envelope = JSON.parse(await file.text());
  window.record = {key:"lastBackupAt",value:envelope.exportedAt,updatedAt:stamp,digest:await businessDigest(envelope.data)};
  await api.updateRecord("settings",record);
  const before = await dump();
  const plan = await prepareRestore(file);
  const digestMatches = record.digest === await businessDigest(await readBackupData());
  const result = await plan.apply();
  return [plan.changed,plan.replacesSnapshot,result.changed,before===await dump(),digestMatches];
}

// 6,400 profiles plus their create audits, using the shape produced by saveCustomer.
async function seed() {
  window.profile = {name:"TEST",note:"x".repeat(4929)};
  const sample = await saveCustomer(profile);
  const [audit] = await api.getAll("auditLogs");
  const tx = db.transaction(["customers","auditLogs"],"readwrite");
  for (let i=1;i<6400;i++) {
    const after = {...sample,id:crypto.randomUUID()};
    tx.objectStore("customers").add(after);
    tx.objectStore("auditLogs").add({...audit,id:crypto.randomUUID(),entityId:after.id,after});
  }
  await new Promise((resolve,reject)=>{ tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error); });
}

server.listen(0,"127.0.0.1",async()=>{
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(),"hombeauty-TEST-"));
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    async function open() {
      const page = await testPage(browser,{serviceWorkers:"block"});
      await page.goto("http://127.0.0.1:"+server.address().port);
      await page.evaluate(setup);
      return page;
    }
    const old = await open();
    assert.deepEqual(await old.evaluate(receipt),[true,true,true,false,false]);
    await old.close();
    const large = await open();
    await large.evaluate(seed);
    await large.evaluate(async()=>{
      window.small = await createBackup();
      await saveCustomer(profile);
      await rejected(createBackup(),/64 MiB/);
      await rejected(prepareRestore(small),/64 MiB/);
    });
    console.log("35778c4 reproduced C2, C4 and C6 (6,401 TEST profiles)");
    revision = undefined;
    const current = await open();
    assert.deepEqual(await current.evaluate(receipt),[false,false,false,true,true]);
    await current.evaluate(async()=>{
      const {showBackupStatus} = await import("/js/screens/backup.js");
      const status = document.createElement("p");
      await showBackupStatus(status);
      if (!status.textContent.includes("Đã ghi nhận") || status.textContent.includes("đã thay đổi")) throw Error(status.textContent);
      const stale = await prepareRestore(file);
      const again = await createBackup(); // both files now contain different receipts
      await api.updateRecord("settings",{...record,updatedAt:"2024-01-01T00:00:00.000Z"});
      await rejected(stale.apply(),/đã thay đổi/);
      if ((await prepareRestore(again)).changed) throw Error("different receipt");
      await api.updateRecord("settings",{key:"theme",value:"pink"});
      const change = await prepareRestore(file);
      if (!change.changed || !change.replacesSnapshot) throw Error("theme change lost");
      await saveCustomer({name:"TEST C"});
      await showBackupStatus(status);
      if (!status.textContent.includes("đã thay đổi")) throw Error(status.textContent);
      await rejected(change.apply(),/đã thay đổi/);
    });
    await current.close();
    console.log("D2 C2/C4: receipt-only no-op, settings, stale apply, refund and real intervening write OK");

    await large.reload();
    await large.evaluate(setup);
    await large.evaluate(async()=>{
      await rejected(saveCustomer({name:"TEST"}),/64 MiB/);
      const {renderBackup} = await import("/js/screens/backup.js");
      renderBackup(document.querySelector("main"));
    });
    await large.getByText(/64 MiB.*cứu hộ/).waitFor();
    const [rescue] = await Promise.all([large.waitForEvent("download"),large.getByText("Tải dữ liệu cứu hộ",{exact:true}).click()]);
    const raw = await rescue.path();
    const output = path.join(temporary,"parts");
    execFileSync(process.execPath,["scripts/rescue.mjs",raw,output],{stdio:"inherit"});
    const original = JSON.parse(fs.readFileSync(raw,"utf8")).data;
    assert.equal(original.customers.length,6401);
    assert.equal(original.auditLogs.length,6401);
    const parts = fs.readdirSync(output);
    assert.equal(parts.length,2);
    const recovered = Object.fromEntries(Object.keys(original).map(n=>[n,[]]));
    for (const name of parts) {
      const location = path.join(output,name);
      const part = JSON.parse(fs.readFileSync(location,"utf8")).data;
      for (const key of Object.keys(part)) recovered[key].push(...part[key]);
      const target = await open();
      await target.evaluate(()=>{document.body.innerHTML='<input type="file">';});
      await target.setInputFiles("input",location);
      await target.evaluate(async()=>{
        const file = document.querySelector("input").files[0];
        if (!(await (await prepareRestore(file)).apply()).changed) throw Error("rescue restore");
        const exported = JSON.parse(await (await createBackup()).text());
        if (exported.data.customers.length!==exported.data.auditLogs.length) throw Error("audit");
      });
      await target.close();
    }
    for (const rows of Object.values(recovered)) rows.sort((a,b)=>a.id<b.id?-1:1);
    assert.deepEqual(recovered,original);
    await large.close();
    console.log("D2 C6: offline rescue of 6,401 profiles and every audit, two independent TEST restores OK");

    const context = await browser.newContext({serviceWorkers:"block"});
    const near = await context.newPage();
    await near.goto("http://127.0.0.1:"+server.address().port);
    await near.evaluate(setup);
    await near.evaluate(seed);
    await near.evaluate(async()=>{
      await api.updateRecord("settings",{key:"theme",value:"pink"});
      if (!document.getElementById("data-warning")?.textContent.includes("Sắp đầy")) throw Error("no warning");
      await rejected(saveCustomer(profile),/64 MiB/);
      if ((await api.getAll("customers")).length!==6400 || (await api.getAll("auditLogs")).length!==6400)
        throw Error("overflow partially committed");
    });
    const other = await near.context().newPage();
    await other.goto(near.url());
    await other.evaluate(setup);
    const race = await Promise.all([near,other].map(page=>page.evaluate(async()=>{
      try { await saveCustomer({name:"TEST",note:"x".repeat(1000)}); return true; }
      catch (e) { if (/64 MiB/.test(e.message)) return false; throw e; }
    })));
    assert.deepEqual(race.sort(),[false,true]);
    await near.evaluate(async()=>{
      const file = await createBackup();
      const data = JSON.parse(await file.text()).data;
      if (data.customers.length!==6401 || data.auditLogs.length!==6401) throw Error("race lost history");
      if ((await prepareRestore(file)).changed) throw Error("round trip");
      const cached = await new Promise(resolve=>{
        db.transaction("localState").objectStore("localState").get("backupCapacity").onsuccess=e=>resolve(e.target.result);
      });
      if (cached.bytes!==file.size) throw Error("byte accounting");
      const put = value=>api.updateRecord("settings",{key:"TEST",value});
      const room = 64*1024*1024-file.size-1-JSON.stringify({key:"TEST",value:""}).length;
      const exact = "ệ".repeat(Math.floor(room/3))+"x".repeat(room%3);
      await put(exact);
      await rejected(put(exact+"x"),/64 MiB/);
      const { saveAssistant, loadAssistant } = await import("/js/services/assistant.js");
      const library = await loadAssistant();
      await rejected(saveAssistant(library.value, library.revision), /64 MiB/);
      if ((await loadAssistant()).revision !== null) throw Error("Assistant C6 rollback");
      await rejected(api.updateRecord("settings",{key:"lastBackupAt",value:new Date().toISOString(),
        updatedAt:new Date().toISOString(),digest:"a".repeat(64)}),/64 MiB/);
      if ((await createBackup()).size!==64*1024*1024) throw Error("byte rollback");
    });
    await other.close();
    await context.close();
    console.log("D2 C6: early warning, atomic rejection, two windows, smaller 6,401st record fits and re-exports OK");

    const limits = await open();
    await limits.evaluate(async()=>{
      const {checkJson,capacityOf} = await import("/js/services/backup-capacity.js");
      const put = value => api.updateRecord("settings",{key:"TEST",value});
      let value = "ế🌷";
      for(let i=0;i<60;i++) value=[value];
      await put(value);
      const exact = await createBackup();
      if (checkJson(JSON.parse(await exact.text())).depth!==64) throw Error("depth");
      await rejected(put([value]),/quá sâu/);
      await put([]);
      const n = 2000000 - checkJson(JSON.parse(await (await createBackup()).text())).nodes;
      const fill = Array.from({length:Math.floor(n/1000)},()=>Array(999).fill(0));
      fill.push(...Array(n%1000).fill(0));
      await put(fill);
      await rejected(saveCustomer({name:"TEST"}),/quá lớn/);
      await rejected(put([...fill,0]),/quá lớn/);
      if (checkJson(JSON.parse(await (await createBackup()).text())).nodes!==2000000) throw Error("node rollback");
      await api.deleteRecord("settings","TEST");
      let scans=0;
      const getAll=IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll=function(...args){ scans++; return getAll.apply(this,args); };
      try {
        const row = await saveCustomer({name:"TEST",note:"ế🌷"});
        await saveCustomer({...row,expectedUpdatedAt:row.updatedAt,note:"TEST"});
      } finally { IDBObjectStore.prototype.getAll=getAll; }
      if (scans) throw Error("full scan on warm write");
      const cached = await new Promise(resolve=>{
        db.transaction("localState").objectStore("localState").get("backupCapacity").onsuccess=e=>resolve(e.target.result);
      });
      if (JSON.stringify(cached)!==JSON.stringify(capacityOf(await readBackupData()))) throw Error("counter drift");
    });
    console.log("D2 C6: exact depth/nodes, +1 rollback, delete/edit delta agrees with fresh scan, no warm getAll OK");
  } catch(error) { console.error(error); process.exitCode=1; }
  finally { await browser?.close(); server.close(); fs.rmSync(temporary,{recursive:true,force:true}); }
});
