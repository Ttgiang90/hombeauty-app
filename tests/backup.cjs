// Run after npm run build with node tests/backup.cjs (Playwright + Chromium).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { testServer, testPage } = require("./server.cjs");
const { chromium } = require("playwright");

const server = testServer("HomBeautyBackupTEST");

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    const page = await testPage(browser, { viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(5000);
    await page.addInitScript(require("./fixture-write.cjs"));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.context().setOffline(true);
    await page.reload();
    const expected = await page.evaluate(async () => {
      const { openDB, getAll, addRecord, getById } = await import("/js/db.js");
      const { createBackup, checksum, backupName, backupStatus } = await import("/js/services/backup.js");
      const db = await openDB();
      const check = ok => { if (!ok) throw Error("Backup invariant failed"); };
      check(db.name === "HomBeautyBackupTEST" && db.version === 3 && db.objectStoreNames.length === 16);
      window.last = async () => (await getById("settings", "lastBackupAt"))?.value;
      const read = async () => JSON.parse(await (await createBackup()).text());
      const empty = await read();
      const names = Array.from(db.objectStoreNames).filter(n => n !== "restoreSnapshots" && n !== "localState");
      check(Object.keys(empty.data).length === 14 && names.every(n => empty.data[n].length === 0));
      check(backupName(new Date("2026-12-31T17:00:01Z")) === "hombeauty-backup-20270101-000001.json");
      const date = new Date(0).toISOString();
      check(!backupStatus(date, 604800000).includes("quá") && backupStatus(date, 604800001).includes("quá"));
      const hash = await checksum({ a: [{ x: 1, y: 2 }, 0] });
      check(hash === await checksum({ checksum: "skip", a: [{ y: 2, x: 1 }, 0] }));
      check(hash !== await checksum({ a: [0, { x: 1, y: 2 }] }));
      const {saveCustomer} = await import("/js/services/customers.js");
      const {createIncome} = await import("/js/services/finance.js");
      const {maintenance} = await import("/js/services/finance-maintenance.js");
      const customer = await saveCustomer({name:"TEST Đặng & <Hôm> 🌷"});
      await addRecord("customers", {...customer, id:"old", deletedAt:date});
      const fields = {createdAt:date,updatedAt:date,sortOrder:1,isActive:true,name:"TEST"};
      await addRecord("serviceGroups",{...fields,id:"g"});
      for (const id of ["s","s2"]) await addRecord("services",{...fields,id,groupId:"g",defaultPrice:100});
      const input = {businessDate:"2026-12-12",receivedAmount:101,customerId:customer.id,
        items:[{serviceId:"s"},{serviceId:"s2"}]};
      const {transaction,items} = await createIncome(input);
      const edited = await maintenance.editIncome(transaction.id,{...input,expectedUpdatedAt:transaction.updatedAt,
        items:[{id:items[1].id},{id:items[0].id}]});
      check(edited.items[0].allocatedRevenue===50 && edited.items[1].allocatedRevenue===51);
      const before = await read();
      for (const item of items) {
        const saved = before.data.transactionItems.find(row => row.id === item.id);
        check(saved.serviceId === item.serviceId && saved.allocatedRevenue === item.allocatedRevenue);
      }
      check(await checksum(before) === before.checksum);
      before.data.transactions[0].receivedAmount++;
      check(await checksum(before) !== before.checksum);
      const changed = await maintenance.editIncome(transaction.id,{...input,expectedUpdatedAt:edited.transaction.updatedAt,
        items:[{id:items[1].id,unitPrice:200},{id:items[0].id}]});
      check(changed.items.map(row=>row.allocatedRevenue).join() === "67,34");
      const {cards} = await import("/js/services/cards.js");
      const {card} = await cards.sellCard({...input,serviceId:"s",salePrice:101,purchasedSessions:3});
      const visit = await cards.useCard({...input,cardId:card.id,sessionsUsed:2,extras:input.items});
      const lock = () => cards.setLocked(card.saleTransactionId,true,card.updatedAt);
      const beforeLock = (await read()).data;
      const attempts = await Promise.allSettled([lock(), lock()]);
      check(attempts.filter(a => a.status === "fulfilled").length === 1);
      const locked = await cards.getCard(card.id);
      const snapshot = await read();
      const afterLock = snapshot.data;
      check(locked.effectiveStatus === "locked" && locked.remainingSessions === 1);
      check(afterLock.auditLogs.length === beforeLock.auditLogs.length + 2);
      const source = beforeLock.transactions.find(t => t.id === card.saleTransactionId);
      source.updatedAt = locked.updatedAt;
      Object.assign(beforeLock.cards[0], {locked:true, updatedAt:locked.updatedAt});
      for (const key of ["cards","transactions","transactionItems","cardUsages"])
        check(JSON.stringify(beforeLock[key]) === JSON.stringify(afterLock[key]));
      const {validateBackupText} = await import("/js/services/backup-validation.js");
      await validateBackupText(JSON.stringify(snapshot));
      const blocked = async request => {
        try { await request; } catch (error) { if (error.message.includes("đang khóa")) return; throw error; }
        throw Error("Locked card accepted a debit");
      };
      await blocked(cards.useCard({...input,cardId:card.id}));
      await blocked(cards.editUsage(visit.transaction.id,{...input,sessionsUsed:3,
        expectedUpdatedAt:visit.transaction.updatedAt,extras:visit.items.slice(1)}));
      const reversed = await cards.editUsage(visit.transaction.id,{...input,
        expectedUpdatedAt:visit.transaction.updatedAt,extras:visit.items.slice(1).reverse()});
      check(reversed.items.map(row=>row.allocatedRevenue).join() === "0,50,51");
      check((await cards.getCard(card.id)).remainingSessions === 2);
      const deleted = await cards.deleteUsage(visit.transaction.id,reversed.transaction.updatedAt);
      await blocked(cards.restoreUsage(visit.transaction.id,deleted.transaction.updatedAt));
      const unlocked = await cards.setLocked(card.saleTransactionId,false,locked.updatedAt);
      check((await cards.getCard(card.id)).remainingSessions === 3 && unlocked.expiryDate === card.expiryDate);
      const sale = await cards.editSale(card.saleTransactionId,{expectedUpdatedAt:unlocked.updatedAt,serviceId:"s2"});
      await cards.deleteSale(card.saleTransactionId,sale.card.updatedAt);
      const history = await read();
      check(history.data.cardUsages[0].restoreBlockedReason.endsWith("dịch vụ hoặc biến thể"));
      check(history.data.cards[0].deletedAt);
      const original = db.transaction.bind(db);
      let snapshots = 0;
      db.transaction = (scope, mode) => {
        const tx = original(scope, mode);
        check(mode === "readonly" && tx.objectStoreNames.length === 14);
        snapshots++;
        const writer = original(["customers", "auditLogs"], "readwrite");
        const after = {...customer,id:"concurrent"};
        writer.objectStore("customers").add(after);
        writer.objectStore("auditLogs").add({id:"concurrent",entityId:after.id,entityType:"customer",
          action:"create",before:null,after,createdAt:date});
        return tx;
      };
      const concurrent = await read();
      db.transaction = original;
      check(snapshots === 1);
      for (const n of ["customers", "auditLogs"]) {
        check(!concurrent.data[n].some(r => r.id === "concurrent") && await getById(n, "concurrent"));
      }
      window.dump = async () => Object.fromEntries(await Promise.all(names.map(async n => [n, await getAll(n)])));
      return window.dump();
    });
    await page.click('header [data-route="more"]');
    await page.click('[data-route="backup"]');
    await page.getByText("Chưa ghi nhận lần xuất bản sao lưu").waitFor();
    const click = name => page.getByRole("button", { name, exact: true }).click();
    const create = () => click("Tạo bản sao lưu JSON");
    const last = () => page.evaluate(() => window.last());
    const out = process.env.BACKUP_OUTPUT;
    for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (out) await page.screenshot({ path: out + "/" + theme + ".png" });
    }
    await create();
    const [download] = await Promise.all([page.waitForEvent("download"), click("Tải file JSON")]);
    assert.match(download.suggestedFilename(), /^hombeauty-backup-\d{8}-\d{6}\.json$/);
    const backup = JSON.parse(fs.readFileSync(await download.path()));
    assert.deepEqual([backup.appId, backup.backupVersion, backup.dbVersion, backup.appVersion],
      ["hombeauty", 1, 2, "0.9.11.1-dev"]);
    assert.deepEqual(backup.data, expected);
    assert.deepEqual(await page.evaluate(() => window.dump()), expected);

    assert.equal(await last(), undefined);
    await page.evaluate(async () => {
      const {createIncome} = await import("/js/services/finance.js");
      await createIncome({businessDate:"2026-12-12",items:[{serviceId:"s"}]});
    });
    await click("Tôi đã lưu file");
    await page.getByText("Đã ghi nhận lần xuất file.").waitFor();
    const saved = await last();
    assert.equal(saved, backup.exportedAt);
    await page.getByText(/Dữ liệu nghiệp vụ đã thay đổi/).waitFor();
    await page.evaluate(async () => {
      const {storagePanel} = await import("/js/screens/backup.js");
      const {backupStatus} = await import("/js/services/backup.js");
      if (!backupStatus("2099-01-01",0).includes("tương lai")) throw Error("future");
      const panel = document.createElement("div");
      panel.innerHTML = "<p></p><button hidden></button>";
      const button = panel.querySelector("button");
      await storagePanel(panel, null);
      if (!button.hidden || !panel.textContent.includes("Không có ước tính")) throw Error("unsupported");
      let calls = 0;
      await storagePanel(panel, { persisted:async()=>false, persist:async()=>{calls++;return false;},
        estimate:async()=>({usage:2000000,quota:8000000}) });
      if (calls || button.hidden || !panel.textContent.includes("2.0 MB")) throw Error("estimate");
      await button.onclick();
      if (calls!==1 || !panel.textContent.includes("Chưa được cấp")) throw Error("denied");
    });
    await page.evaluate(() => {
      window.calls = 0;
      navigator.canShare = ({ files }) => files[0].type === "application/json";
      navigator.share = async ({ files }) => {
        window.calls++;
        if (!navigator.userActivation.isActive || !files[0].size) throw Error();
        if (window.failure) throw new DOMException("", window.failure);
        await new Promise(resolve => setTimeout(resolve, 100));
      };
    });
    for (const failure of ["AbortError", "NotAllowedError", null]) {
      await page.evaluate(f => window.failure = f, failure);
      await create();
      await click("Chia sẻ");
      if (failure) {
        await page.getByText(failure === "AbortError" ? "Đã hủy chia sẻ." : "Tải file JSON").waitFor();
        assert.equal(await last(), saved);
        if (failure !== "AbortError") await click("Hủy");
      } else {
        await page.evaluate(() => document.querySelector(".backup-panel button").click());
        await page.getByText("Đã ghi nhận lần xuất file.").waitFor();
        assert.notEqual(await last(), saved);
        assert.equal(await page.evaluate(() => window.calls), 3);
      }
    }
    const invalid = await page.evaluate(async () => {
      const {getStoreNames, getAll} = await import("/js/db.js");
      const row = (await getAll("customers"))[0];
      await window.putFixture("customers",{...row,phone:"x".repeat(41)});
      window.allStores = () => Promise.all(getStoreNames().map(getAll));
      return window.allStores();
    });
    assert.equal(invalid.length,15);
    await create();
    await page.getByText(/Số điện thoại quá dài/).waitFor();
    const [raw] = await Promise.all([page.waitForEvent("download"),click("Tải dữ liệu cứu hộ")]);
    assert.match(raw.suggestedFilename(),/RESCUE-ONLY/);
    assert.ok(await page.evaluate(async source => {
      const {prepareRestore} = await import("/js/services/restore.js");
      try { await prepareRestore(new File([source],"backup.json")); }
      catch { return true; }
      return false;
    },fs.readFileSync(await raw.path(),"utf8")));
    assert.deepEqual(await page.evaluate(()=>window.allStores()),invalid);
    console.log("Backup TEST offline, snapshot, checksum, download, share and six themes OK");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
