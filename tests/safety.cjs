// Two independent module realms, one TEST origin. Serve actual PR #27 code too.
const { testConfig } = require("./server.cjs");
const http = require("node:http");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const {chromium} = require("playwright");
const server = http.createServer((req,res) => {
  if (req.url === "/") return res.writeHead(200, {"Content-Type":"text/html"}).end("<body>TEST</body>");
  const match = req.url.match(/^\/(b1\/)?(js\/(?:services\/)?[\w-]+\.js)$/);
  if (!match) return res.writeHead(404).end();
  const source = match[1] ? execFileSync("git",["show","9e3a133:"+match[2]],{encoding:"utf8"})
    : fs.readFileSync(match[2],"utf8");
  res.writeHead(200,{"Content-Type":"text/javascript"}).end(match[2] === "js/config.js" ? testConfig(source,"SafetyTEST") : source);
});

async function setup() {
  window.check = (ok,label) => { if (!ok) throw Error(label); };
  window.rejects = async (promise,pattern) => {
    try { await promise; } catch (error) {
      check(pattern.test(error.name+" "+error.message), "Unexpected error "+error);
      return;
    }
    throw Error("Expected "+pattern);
  };
  window.api = await import("/js/db.js");
  window.migrate = (await import("/js/migrations.js")).runMigrations;
  for (const name of ["backup","restore","finance","customers","catalog","reports","appointments","cards","finance-maintenance"]) {
    Object.assign(window, await import("/js/services/"+name+".js"));
  }
  window.file = source => new File([source],"TEST.json");
  window.dump = async () => JSON.stringify(await readBackupData(api.openDB,true));
  window.month = "2026-12";
  window.goal = async () => (await readReport({kpiDate:"2026-12-01"})).goalRevision;
}

server.listen(0,"127.0.0.1",async()=>{
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    const context = await browser.newContext();
    const url = "http://127.0.0.1:"+server.address().port;
    const page = await context.newPage();
    await page.goto(url);
    await page.evaluate(setup);
    const b1 = await page.evaluate(async()=>{
      const old = await import("/b1/js/db.js");
      const db = await old.openDB();
      check(db.version===2 && db.name==="SafetyTEST","B1");
      await old.updateRecord("settings",{key:"theme",value:"pink"});
      const source = await (await (await import("/b1/js/services/backup.js")).createBackup()).text();
      const snapshot = {id:"latest",createdAt:new Date().toISOString(),payload:JSON.parse(source)};
      await old.addRecord("restoreSnapshots",snapshot);
      const request = req => new Promise((resolve,reject)=>{
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
      });
      const blocker = await request(indexedDB.open(db.name,2));
      let changed=false;
      blocker.onversionchange=()=>{changed=true;};
      await rejects(api.openDB(),/đóng các cửa sổ/);
      check(changed,"versionchange");
      blocker.close();
      // The blocked request must abort even after its last blocker closes.
      const test = indexedDB.open(db.name,3);
      test.onupgradeneeded = event => {
        const tx = test.transaction;
        window.upgradeFrom=event.oldVersion;
        window.migrate(test.result,tx,2,3);
        tx.abort();
      };
      await rejects(request(test),/AbortError/);
      const prior=await request(indexedDB.open(db.name,2));
      check(upgradeFrom===2 && !prior.objectStoreNames.contains("localState"),"rollback");
      prior.close();
      const migrated=await api.openDB();
      check(migrated.version===3 && migrated.objectStoreNames.length===16,"upgrade");
      check((await api.getById("settings","theme")).value==="pink","settings preserved");
      check(JSON.stringify(await api.getById("restoreSnapshots","latest"))===JSON.stringify(snapshot),"snapshot preserved");
      await rejects(old.updateRecord("settings",{key:"theme",value:"blue"}),/VersionError/);
      return source;
    });
    console.log("B1 blocked, versionchange, upgrade abort, DB3 preservation and VersionError OK");
    await page.evaluate(async()=>{
      await initCatalog();
      await saveCustomer({name:"TEST A"});
      await saveMonthlyGoal(month,100);
      const category=(await api.getAll("expenseCategories"))[0];
      const item={businessDate:"2026-12-12",categoryId:category.id,amount:100,operationId:crypto.randomUUID()};
      await createExpense(item);
      await rejects(createExpense({...item}),/ConstraintError/);
      await createExpense({...item,operationId:crypto.randomUUID()});
      check((await api.getAll("expenses")).length===2,"intentional repeat");
    });
    const other = await context.newPage();
    await other.goto(url);
    await other.evaluate(setup);
    await other.evaluate(async()=>{
      window.customer=(await api.getAll("customers"))[0];
      window.group=(await api.getAll("serviceGroups"))[0];
      window.revision=await goal();
    });
    await page.evaluate(async()=>{
      const clock=Date.now;
      Date.now=()=>1;
      try {
        let customer=(await api.getAll("customers"))[0];
        let group=(await api.getAll("serviceGroups"))[0];
        for (const amount of [101,102]) {
          const old=await goal();
          await saveMonthlyGoal(month,amount,old);
          check(JSON.parse(await goal())[1]>JSON.parse(old)[1],"KPI monotonic");
          const c=await saveCustomer({...customer,expectedUpdatedAt:customer.updatedAt,name:"TEST "+amount});
          const g=await setCatalogItemActive("serviceGroups",group.id,!group.isActive,group.updatedAt);
          check(c.updatedAt>customer.updatedAt && g.updatedAt>group.updatedAt,"monotonic");
          customer=c; group=g;
        }
      } finally { Date.now=clock; }
    });
    await other.evaluate(async()=>{
      const before=await dump();
      await rejects(saveCustomer(customer),/đã thay đổi/);
      await rejects(saveCustomer({...customer,expectedUpdatedAt:customer.updatedAt}),/đã thay đổi/);
      await rejects(saveCatalogItem("serviceGroups",{...group,expectedUpdatedAt:group.updatedAt}),/đã thay đổi/);
      await rejects(setCatalogItemActive("serviceGroups",group.id,false,group.updatedAt),/đã thay đổi/);
      await rejects(saveMonthlyGoal(month,200,revision),/đã thay đổi/);
      await rejects(saveMonthlyGoal(month,null,revision),/đã thay đổi/);
      check(before===await dump(),"stale edits");
    });
    console.log("Retry, intentional duplicate, two-window edits and clock rollback OK");
    // Window B keeps its empty form while A creates and removes the same goal.
    await other.evaluate(async()=>{
      window.emptyRevision=(await readReport({kpiDate:"2027-01-01"})).goalRevision;
      check(emptyRevision===null,"initially empty");
    });
    await page.evaluate(async()=>{
      const clock=Date.now;
      Date.now=()=>1;
      try {
        await saveMonthlyGoal("2027-01",300,null);
        const created=await readReport({kpiDate:"2027-01-01"});
        await saveMonthlyGoal("2027-01",null,created.goalRevision);
      } finally { Date.now=clock; }
    });
    await other.evaluate(async()=>{
      const before=await dump();
      await rejects(saveMonthlyGoal("2027-01",400,emptyRevision),/đã thay đổi/);
      check(before===await dump(),"stale empty form changed KPI or audit");
      const fresh=await readReport({kpiDate:"2027-01-01"});
      check(fresh.kpi.goal===null && fresh.goalRevision!==null,"missing deletion revision");
      await saveMonthlyGoal("2027-01",400,fresh.goalRevision);
      const recreated=await readReport({kpiDate:"2027-01-01"});
      await saveMonthlyGoal("2027-01",null,recreated.goalRevision);
      await rejects(saveMonthlyGoal("2027-01",500,fresh.goalRevision),/đã thay đổi/);
      check((await readReport({kpiDate:"2027-02-01"})).goalRevision===null,"month isolation");
    });
    console.log("Two-window KPI empty → create → delete ABA rejected, fresh form accepted");
    const session=await context.newCDPSession(other);
    await session.send("Page.setWebLifecycleState",{state:"frozen"});
    await context.setOffline(true);
    const a=await page.evaluate(async source=>{
      const db=await api.openDB();
      const plan=await prepareRestore(file(source));
      check(plan.replacesSnapshot,"missing warning");
      const row=await api.getById("restoreSnapshots","latest");
      const tx=db.transaction("restoreSnapshots","readwrite");
      tx.objectStore("restoreSnapshots").put({...row,revision:"changed"});
      await rejects(plan.apply(),/Bản dự phòng đã thay đổi/);
      const before=await dump();
      const deletedRevision=async()=> (await readReport({kpiDate:"2027-01-01"})).goalRevision;
      const revision=await deletedRevision();
      const same=await prepareRestore(await createBackup());
      check(revision && !(await same.apply()).changed && revision===await deletedRevision(),"no-op lost KPI revision");
      const quota=await prepareRestore(file(source));
      const add=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(...args){
        if(this.name==="settings") throw new DOMException("TEST quota","QuotaExceededError");
        return add.apply(this,args);
      };
      try { await rejects(quota.apply(),/dung lượng/); }
      finally { IDBObjectStore.prototype.add=add; }
      check(before===await dump() && revision===await deletedRevision(),"simulated quota rollback");
      const plans=await Promise.all([prepareRestore(file(source)),prepareRestore(file(source))]);
      const results=await Promise.allSettled(plans.map(p=>p.apply()));
      check(results.filter(r=>r.status==="fulfilled" && r.value.changed).length===1,"parallel confirmations");
      await rejects(api.updateRecord("settings",{key:"theme",value:"olive"}),/tải lại/);
      return JSON.parse(before);
    },b1);
    await session.send("Page.setWebLifecycleState",{state:"active"});
    await other.evaluate(async source=>{
      const before=await dump();
      for(const action of [
        ()=>createExpense({amount:1,businessDate:"2026-12-12",categoryId:"x"}),
        ()=>maintenance.deleteRecord("income","x","a"),
        ()=>cards.useCard({cardId:"a"}),
        ()=>saveCustomer({name:"TEST"}),
        ()=>appointments.createAppointment({}),
        ()=>initCatalog(),
        ()=>saveCatalogItem("serviceGroups",{name:"TEST"}),
        ()=>saveMonthlyGoal(month,10),
        ()=>api.updateRecord("settings",{key:"lastBackupAt",value:new Date().toISOString()}),
        ()=>api.addRecord("settings",{key:"x",value:true}),
        ()=>api.deleteRecord("settings","theme"),
        async()=>(await prepareRestore(file(source))).apply()
      ]) await rejects(action(),/tải lại/);
      check(before===await dump(),"sleeping tab changed data");
    },b1);
    await context.setOffline(false);
    await page.reload();
    await page.evaluate(setup);
    await page.evaluate(async({a,b1})=>{
      check((await readReport({kpiDate:"2027-01-01"})).goalRevision===null,"old revision survived restore");
      const current=await dump();
      const snapshot=JSON.parse(current).restoreSnapshots[0];
      delete a.restoreSnapshots;
      check(JSON.stringify(snapshot.payload.data)===JSON.stringify(a),"A lost");
      const b=await prepareRestore(file(b1));
      check(!b.changed && !(await b.apply()).changed && current===await dump(),"A B B");
      const next=JSON.parse(await (await createRecoveryBackup()).text());
      next.data.settings.push({key:"session",value:"foreign-session"});
      next.checksum=await checksum(next);
      const c=await prepareRestore(file(JSON.stringify(next)));
      check(c.replacesSnapshot && (await c.apply()).changed,"A B C");
    },{a,b1});
    await page.reload();
    await page.evaluate(setup);
    await page.evaluate(async()=>{
      const db=await api.openDB();
      const request=db.transaction("localState").objectStore("localState").get("session");
      await new Promise(resolve=>request.onsuccess=resolve);
      check(request.result && request.result!=="foreign-session","imported session");
      const before=await dump();
      const payload=JSON.parse(await (await createBackup()).text());
      const restored=payload.data.monthlyGoals.find(row=>row.month===month);
      check(await goal()===JSON.stringify([restored.id,restored.updatedAt]),"restored KPI fallback");
      for(const rows of Object.values(payload.data)) rows.reverse();
      payload.data.customers[0]=Object.fromEntries(Object.entries(payload.data.customers[0]).reverse());
      payload.checksum=await checksum(payload);
      const plan=await prepareRestore(file(JSON.stringify(payload)));
      check(!plan.changed && !(await plan.apply()).changed && before===await dump(),"order changed snapshot");
    });
    console.log("Snapshot race, simulated quota, dual restore, frozen offline writers and ordered equality OK");
  } catch(error) { console.error(error); process.exitCode=1; }
  finally { await browser?.close(); server.close(); }
});
