// Keep one TEST database while changing the actual writers and validators served from Git.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, snapshot } = require("./server.cjs");
let revision;
const server = testServer("LegacyAuditTEST", { revision: () => revision });

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({executablePath: process.env.CHROMIUM});
    const context = await browser.newContext({serviceWorkers:"block"});
    const url = "http://127.0.0.1:" + server.address().port + "/manifest.json";
    async function open(ref, profile = context) {
      revision = ref;
      const page = await profile.newPage();
      await page.goto(url); // same origin, no app startup or seed
      assert.equal(await page.evaluate(async () => (await (await import("./js/db.js")).openDB()).name),
        "LegacyAuditTEST");
      return page;
    }

    const old = await open("aa57e01"); // V0.2.5
    await old.evaluate(async () => {
      const { addRecord } = await import("./js/db.js");
      const { createIncome } = await import("./js/services/finance.js");
      const { maintenance } = await import("./js/services/finance-maintenance.js");
      const stamp = new Date().toISOString(), businessDate = "2020-04-01";
      const fields = {name:"TEST",isActive:true,createdAt:stamp,updatedAt:stamp,sortOrder:1};
      await addRecord("serviceGroups",{...fields,id:"g"});
      await addRecord("services",{...fields,id:"s",groupId:"g",defaultPrice:100});
      const {transaction,items} = await createIncome({businessDate,receivedAmount:101,
        items:[{serviceId:"s"},{serviceId:"s"}]});
      // The first edit adds positions to the stored items, never to the old audit snapshots.
      await new Promise(resolve => setTimeout(resolve,10)); // V0.2.5 used wall-clock revisions
      await maintenance.editIncome(transaction.id,{businessDate,receivedAmount:101,
        expectedUpdatedAt:transaction.updatedAt,items,note:"TEST"});
    });
    await old.close();

    const exportText = () => import("./js/services/backup.js").then(async m => (await m.createBackup()).text());
    const b4 = await open("75ab49c");
    const json = await b4.evaluate(exportText);
    const {data,appVersion} = JSON.parse(json);
    assert.equal(appVersion,"0.7.5.4-dev");
    assert.ok(data.auditLogs.find(x=>x.action==="create").after.items.every(i=>!("position" in i)));
    assert.deepEqual(data.transactionItems.map(i=>i.position).sort(),[0,1]);
    const before = await snapshot(b4);
    await b4.close();

    for (const ref of ["35778c4","42c298a"]) {
      const page = await open(ref);
      const error = /auditLogs #\d+: Thứ tự không hợp lệ/;
      await assert.rejects(page.evaluate(async text =>
        (await import("./js/services/restore.js")).prepareRestore(new File([text],"TEST.json")),json),error);
      await assert.rejects(page.evaluate(exportText),error);
      assert.deepEqual(await snapshot(page),before);
      await page.close();
      console.log(ref,"reproduced legacy audit validation failure on restore and export");
    }

    const current = await open();
    const exported = JSON.parse(await current.evaluate(exportText));
    assert.equal(exported.appVersion,"0.7.5.7.1-dev");
    assert.deepEqual(exported.data,data);
    assert.deepEqual(await snapshot(current),before);
    const fresh = await open(undefined,await browser.newContext({serviceWorkers:"block"}));
    await fresh.evaluate(async text => {
      const {prepareRestore} = await import("./js/services/restore.js");
      const plan = await prepareRestore(new File([text],"TEST.json"));
      if (!(await plan.apply()).changed) throw Error("Expected restore");
    },json);
    await fresh.reload();
    assert.deepEqual(JSON.parse(await fresh.evaluate(exportText)).data,data);
    assert.equal(await fresh.evaluate(async text => {
      const {prepareRestore} = await import("./js/services/restore.js");
      return (await prepareRestore(new File([text],"TEST.json"))).changed;
    },JSON.stringify(exported)),false);
    console.log("B4-R2 legacy audit restored and re-exported unchanged");

    // Same revision, opposite array order (create vs IndexedDB getAll).
    const {validateBackupText} = await import("../js/services/backup-validation.js");
    const {checksum} = await import("../js/services/backup.js");
    async function validate(change) {
      const copy = JSON.parse(json);
      const create = copy.data.auditLogs.find(x=>x.action==="create").after;
      const edit = copy.data.auditLogs.find(x=>x.action==="update");
      edit.before.items = structuredClone(create.items).reverse();
      change(create.items,edit,copy.data);
      copy.checksum = await checksum(copy);
      return validateBackupText(JSON.stringify(copy));
    }
    await validate(()=>{});
    for (const change of [
      items => items[0].position = 0, // mixed legacy and positioned
      items => items[0].position = null,
      items => items[0].allocatedRevenue++,
      items => items[0].serviceId = "missing",
      items => items[0].id = items[1].id,
      items => items[0].serviceNameSnapshot = "conflicting revision",
      (_,edit) => delete edit.after.items[0].position,
      (_,edit) => edit.after.items[0].position = -1,
      (_,edit) => edit.after.items[0].position = edit.after.items[1].position,
      (_,edit) => edit.after.items[0].position = 2
    ]) await assert.rejects(validate(change),/auditLogs/);
    await assert.rejects(validate((_,edit,d) => delete d.transactionItems[0].position),/transactionItems/);
    console.log("Invalid positions, allocations, links and conflicting audit revisions rejected");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
