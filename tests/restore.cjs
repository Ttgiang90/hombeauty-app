// Browser integration: TEST database only, with real exported files from refunds.cjs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const dir=process.argv[2];
if (!dir) throw Error("Pass the directory of real TEST backup fixtures");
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
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.context().setOffline(true);
    await page.reload();
    await page.evaluate(async({old,full})=>{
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
      check(db.name==="HomBeautyRestoreTEST"&&db.version===2&&db.objectStoreNames.length===15);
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
      const beforeOld=await readBackupData();
      const oldPlan=await prepareRestore(file(old));
      await oldPlan.apply();
      check(getStoreNames().filter(n=>n!=="restoreSnapshots").every(n=>eq(JSON.parse(old).data[n],undefined)===false));
      const afterOld=await readBackupData();
      for(const [n,rows] of Object.entries(JSON.parse(old).data))check(eq(afterOld[n],rows),"Old backup mismatch "+n);
      await reject(oldPlan.apply());
      let recovery=await getAll("restoreSnapshots");
      check(recovery.length===1&&eq(recovery[0].payload.data,beforeOld),"First snapshot mismatch");
      const recovered=await readBackupText(await (await createRecoveryBackup()).text());
      check(eq(recovered.envelope.data,beforeOld),"Recovery export mismatch");
      const beforeFull=await all();
      // Inject an actual duplicate-key request after clear and add are queued.
      function faultProvider(kind) {
        return ()=>({transaction(names,mode,options){
          const tx=db.transaction(names,mode,options);
          if(mode!=="readwrite")return tx;
          const objectStore=tx.objectStore.bind(tx);
          tx.objectStore=name=>{
            const store=objectStore(name);
            if(name==="transactions"){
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
      for(const kind of ["duplicate","mismatch"]){
        const plan=await prepareRestore(file(full),faultProvider(kind));
        await reject(plan.apply());
        check(eq(await all(),beforeFull),"Partial write or snapshot changed on "+kind);
      }
      const beforeFullData=await readBackupData();
      const fullPlan=await prepareRestore(file(full));
      await fullPlan.apply();
      const restored=await readBackupData();
      for(const [n,rows] of Object.entries(JSON.parse(full).data))check(eq(restored[n],rows),"Full backup mismatch "+n);
      recovery=await getAll("restoreSnapshots");
      check(recovery.length===1&&eq(recovery[0].payload.data,beforeFullData),"Latest snapshot mismatch");
      await readReport();
      const exported=JSON.parse(await (await createBackup()).text());
      check(!("restoreSnapshots" in exported.data),"Recursive snapshot exported");
      window.dump=all;
      window.currentData=readBackupData;
    },{old,full});
    console.log("Restore engine: actual older/full backup, stale preview, two injected rollback cases, snapshot and exact records OK");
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
    assert.deepEqual(errors,[]);
    console.log("Restore UI: offline, invalid file, cancel, confirmation, reload, recovery download and six themes OK");
  }catch(error){console.error(error);process.exitCode=1;}
  finally{await browser?.close();server.close();}
});
