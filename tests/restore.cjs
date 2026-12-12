// Browser integration: TEST database only, with real exported files from refunds.cjs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const dir=process.argv[2];
if (!dir) throw Error("Pass the directory of real TEST backup fixtures");
const legacy=fs.readFileSync(path.join(dir,"v071-original.json"),"utf8");
const old=fs.readFileSync(path.join(dir,"v072-original.json"),"utf8");
const fullName=fs.readdirSync(dir).find(n=>/^hombeauty-backup-.*\.json$/.test(n));
if (!fullName) throw Error("Missing full linked TEST backup");
const full=fs.readFileSync(path.join(dir,fullName),"utf8");
const server=http.createServer((req,res)=>{
  const file=req.url==="/"?"index.html":req.url.slice(1).split("?")[0];
  const types={html:"text/html",js:"text/javascript",css:"text/css",json:"application/json"};
  if (!/^(?:(?:js|css|js\/services|js\/screens)\/)?[\w-]+\.(html|js|css|json)$/.test(file)||!fs.existsSync(file)) return res.writeHead(404).end();
  let body=fs.readFileSync(file,"utf8");
  if(file==="js/config.js")body=body.replace('"HomBeautyApp"','"HomBeautyRestoreTEST"');
  res.writeHead(200,{"Content-Type":types[file.split(".").pop()]+"; charset=utf-8"});
  res.end(body);
});
server.listen(0,"127.0.0.1",async()=>{
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(12000);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(require("./fixture-write.cjs"));
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==="activated");
    await page.context().setOffline(true);
    await page.reload();
    for (let phase=0;phase<5;phase++) {
      if (phase) await page.reload();
      await page.evaluate(async({legacy,old,full,phase})=>{
        const {openDB,getAll,getStoreNames,updateRecord}=await import("/js/db.js");
        const {prepareRestore,createRecoveryBackup,recoveryStatus}=await import("/js/services/restore.js");
        const {readBackupData,checksum,createBackup}=await import("/js/services/backup.js");
        const {readBackupText}=await import("/js/services/backup-validation.js");
        const {readReport}=await import("/js/services/reports.js");
        const db=await openDB();
        const check=(ok,msg)=>{if(!ok)throw Error(msg||"Restore invariant");};
        const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const all=async()=>Promise.all(getStoreNames().map(getAll));
        const file=t=>new File([t],"TEST.json",{type:"application/json"});
        const reject=async p=>{try{await p;}catch{return;}throw Error("Expected rejection");};
        check(db.name==="HomBeautyRestoreTEST"&&db.version===3&&db.objectStoreNames.length===16);
        if (phase===0) {
          const previous=await all();
          await reject(prepareRestore(file("{")));
          const modified=JSON.parse(full);modified.data.customers[0].name+="!";
          await reject(prepareRestore(file(JSON.stringify(modified))));
          modified.checksum=await checksum(modified);
          // Rehashed corruption, not just bad checksum.
          modified.data.transactionItems[0].allocatedRevenue=-1;modified.checksum=await checksum(modified);
          await reject(prepareRestore(file(JSON.stringify(modified))));
          check(eq(await all(),previous)&&!(await recoveryStatus()),"Invalid file wrote data");
          const stale=await prepareRestore(file(old));
          check(eq(await all(),previous),"Preview wrote data");
          await updateRecord("settings",{key:"theme",value:"pink",updatedAt:new Date().toISOString()});
          const changed=await all();
          await reject(stale.apply());
          check(eq(await all(),changed),"Stale preview replaced data");
          await (await prepareRestore(file(legacy))).apply();
          check(eq(await readBackupData(),JSON.parse(legacy).data),"V0.7.1 export mismatch");
        } else if (phase===1) {
          const beforeOld=await readBackupData();
          const oldPlan=await prepareRestore(file(old));
          await oldPlan.apply();
          const afterOld=await readBackupData();
          for(const [n,rows] of Object.entries(JSON.parse(old).data))check(eq(afterOld[n],rows),"Old backup mismatch "+n);
          await reject(oldPlan.apply());
          let recovery=await getAll("restoreSnapshots");
          check(recovery.length===1&&eq(recovery[0].payload.data,beforeOld),"First snapshot mismatch");
          const recovered=await readBackupText(await (await createRecoveryBackup()).text());
          check(eq(recovered.envelope.data,beforeOld),"Recovery export mismatch");
        } else if (phase===2) {
          const sameCount=await prepareRestore(file(full));
          const customer=(await getAll("customers"))[0];
          await window.putFixture("customers",{...customer,name:"TEST changed"});
          const changedCustomer=await all();
          await reject(sameCount.apply());
          check(eq(await all(),changedCustomer),"Same-count edit or snapshot lost");
          await window.putFixture("customers",customer);
          const beforeFull=await all();
          // Inject an actual duplicate-key request after clear and add are queued.
          function faultProvider(kind) {
            return ()=>({name:db.name,transaction(names,mode,options){
              const tx=db.transaction(names,mode,options);
              if(mode!=="readwrite")return tx;
              const objectStore=tx.objectStore.bind(tx);
              tx.objectStore=name=>{
                const store=objectStore(name);
                if(name==="restoreSnapshots" && kind.startsWith("snapshot")){
                  const add=store.add.bind(store);
                  store.add=row=>{
                    if(kind==="snapshot-write") add(row);
                    return add({...row,reason:"incorrect"});
                  };
                }
                if(name==="transactions" && !kind.startsWith("snapshot")){
                  const add=store.add.bind(store);
                  store.add=row=>{
                    if(kind==="duplicate"){const request=add(row);add(row);return request;}
                    return add({...row,note:"TEST injected verification mismatch"});
                  };
                }
                return store;
              };
              return tx;
            }});
          }
          for(const kind of ["duplicate","mismatch","snapshot-write","snapshot-mismatch"]){
            const plan=await prepareRestore(file(full),faultProvider(kind));
            await reject(plan.apply());
            check(eq(await all(),beforeFull),"Partial write or snapshot changed on "+kind);
          }
          const reordered=JSON.parse(full);
          const refund=reordered.data.transactions.find(r=>r.type==="refund" && !r.deletedAt);
          refund.refundBasis=Object.fromEntries(Object.entries(refund.refundBasis).reverse());
          check(await checksum(reordered)===reordered.checksum,"Digest changed");
          await (await prepareRestore(file(JSON.stringify(reordered)))).apply();
        } else if (phase===3) {
          const refund=JSON.parse(full).data.transactions.find(r=>r.type==="refund" && !r.deletedAt);
          const {maintenance}=await import("/js/services/finance-maintenance.js");
          await readReport();
          const deleted=await maintenance.deleteRecord("income",refund.id,refund.updatedAt);
          await maintenance.restoreRecord("income",refund.id,deleted.updatedAt);
          await readReport();
          const beforeFullData=await readBackupData();
          const fullPlan=await prepareRestore(file(full));
          await fullPlan.apply();
          const restored=await readBackupData();
          for(const [n,rows] of Object.entries(JSON.parse(full).data))check(eq(restored[n],rows),"Full backup mismatch "+n);
          const {calculateCardSummary} = await import("/js/services/cards.js");
          const balances = data => data.cards.map(card => calculateCardSummary(card,data.cardUsages,card.purchaseDate));
          check(restored.cards.length && eq(balances(restored),balances(JSON.parse(full).data)),"Card balance changed");
          const recovery=await getAll("restoreSnapshots");
          check(recovery.length===1&&eq(recovery[0].payload.data,beforeFullData),"Latest snapshot mismatch");
          await readReport();
          const exported=JSON.parse(await (await createBackup()).text());
          check(!("restoreSnapshots" in exported.data),"Recursive snapshot exported");
        } else {
          window.dump=all;
          window.currentData=readBackupData;
        }
      },{legacy,old,full,phase});
    }
    console.log("Restore engine: actual older/full backup, stale preview, four injected rollback cases, snapshot and exact records OK");
    const before=await page.evaluate(()=>window.dump());
    await page.locator('.bottom-nav [data-route="more"]').click();
    await page.locator('[data-route="restore"]').click();
    const panel=page.locator("[data-restore]");
    const input=panel.locator('input[type="file"]');
    const choose=(t,name="TEST.json")=>input.setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(t)});
    await choose("{");
    await panel.getByText(/File không hợp lệ/).waitFor();
    assert.ok(await panel.locator("[data-confirm]").isHidden());
    await choose(old);
    await panel.getByText("File hợp lệ. Chưa thay đổi dữ liệu.",{exact:true}).waitFor();
    assert.ok(await panel.locator("[data-apply]").isDisabled());
    await panel.locator("[data-agree]").check();
    await panel.locator("[data-cancel]").click();
    assert.deepEqual(await page.evaluate(()=>window.dump()),before);
    await choose(old);
    await panel.getByText("File hợp lệ. Chưa thay đổi dữ liệu.",{exact:true}).waitFor();
    await panel.locator("[data-agree]").check();
    page.once("dialog",d=>d.dismiss());
    await panel.locator("[data-apply]").click();
    assert.deepEqual(await page.evaluate(()=>window.dump()),before);
    for(const width of [320,375,430]) {
      await page.setViewportSize({width,height:812});
      for(const theme of ["olive","pink","lavender","blue","caramel","teal"]) {
        assert.ok(await page.evaluate(t=>{document.documentElement.dataset.theme=t;return document.documentElement.scrollWidth<=innerWidth;},theme));
      }
    }
    page.once("dialog",d=>d.accept());
    await panel.locator("[data-apply]").click();
    await panel.getByText(/Khôi phục thành công/).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.currentData()),JSON.parse(old).data);
    await Promise.all([page.waitForEvent("load"),panel.locator("[data-reload]").click()]);
    await page.locator('.bottom-nav [data-route="more"]').click();
    await page.locator('[data-route="restore"]').click();
    await panel.getByText(/Tạo lúc:/).waitFor();
    await panel.locator("[data-export]").click();
    const [download]=await Promise.all([page.waitForEvent("download"),panel.getByRole("button",{name:"Lưu file dự phòng",exact:true}).click()]);
    assert.match(download.suggestedFilename(),/^hombeauty-before-restore-/);
    const saved=JSON.parse(fs.readFileSync(await download.path()));
    assert.deepEqual(saved.data,JSON.parse(full).data);
    // The current ledger must itself be recoverable. Keep an existing snapshot.
    await page.evaluate(async()=>{
      const {updateRecord,getAll,getStoreNames}=await import("/js/db.js");
      window.dump=()=>Promise.all(getStoreNames().map(getAll));
      await updateRecord("settings",{key:"theme",value:"invalid"});
    });
    const invalid=await page.evaluate(()=>window.dump());
    await choose(old);
    await panel.getByText(/Không thể nhập lại bản dự phòng.*settings/).waitFor();
    assert.ok(await panel.locator("[data-confirm]").isHidden());
    assert.deepEqual(await page.evaluate(()=>window.dump()),invalid);
    await page.evaluate(async old=>{
      const {updateRecord,getAll}=await import("/js/db.js");
      const {prepareRestore,createRecoveryBackup,RecoveryError}=await import("/js/services/restore.js");
      const {createBackup}=await import("/js/services/backup.js");
      const {MAX_BACKUP_BYTES}=await import("/js/services/backup-validation.js");
      const file=new File([old],"TEST.json");
      const put=value=>updateRecord("settings",{key:"sizeTEST",value});
      const reject=async pattern=>{
        const before=JSON.stringify(await window.dump());
        let rejected = false;
        try { await createBackup(); } catch(e) { if (!pattern.test(e.message)) throw e; rejected = true; }
        if (!rejected) throw Error("Invalid normal backup");
        try { await prepareRestore(file); }
        catch(e){
          if(!(e instanceof RecoveryError) || !pattern.test(e.message)) throw e;
          if(before!==JSON.stringify(await window.dump())) throw Error("Preflight wrote data");
          return;
        }
        throw Error("Unsafe snapshot accepted");
      };
      await updateRecord("settings",{key:"theme",value:"olive"});
      const line=(await getAll("transactionItems"))[0];
      await window.putFixture("transactionItems",{...line,transactionId:"missing"});
      await reject(/transactionItems/);
      await window.putFixture("transactionItems",line);
      let deep=0;
      for(let i=0;i<65;i++) deep=[deep];
      await put(deep);
      await reject(/quá sâu/);
      await put(Array.from({length:2000},()=>Array(1000).fill(0)));
      await reject(/quá lớn/);
      await put("");
      const room=MAX_BACKUP_BYTES-(await createBackup()).size;
      const exact="ệ".repeat(Math.floor(room/3))+"x".repeat(room%3);
      await put(exact+"x");
      await reject(/64 MiB/);
      await put(exact);
      if ((await createBackup()).size !== MAX_BACKUP_BYTES) throw Error("Normal UTF-8 boundary");
      const plan=await prepareRestore(file);
      await plan.apply();
      const recovery=await createRecoveryBackup();
      if(recovery.size!==MAX_BACKUP_BYTES) throw Error("Wrong UTF-8 boundary");
    },old);
    await page.reload();
    await page.evaluate(async()=>{
      const {prepareRestore,createRecoveryBackup}=await import("/js/services/restore.js");
      const {getAll}=await import("/js/db.js");
      const recovery=await createRecoveryBackup();
      const exact=JSON.parse(await recovery.text()).data.settings.find(r=>r.key==="sizeTEST").value;
      await (await prepareRestore(recovery)).apply();
      if((await getAll("settings")).find(r=>r.key==="sizeTEST").value!==exact)
        throw Error("Unicode round trip");
    });
    console.log("Recovery preflight: invalid ledger, depth, nodes, 64 MiB UTF-8 and +1 byte OK");
    assert.deepEqual(errors,[]);
    console.log("Restore UI: offline, invalid file, cancel, confirmation, reload, recovery download and six themes OK");
  }catch(error){console.error(error);process.exitCode=1;}
  finally{await browser?.close();server.close();}
});
