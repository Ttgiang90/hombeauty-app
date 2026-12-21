// From repo root: node tests/refunds.cjs (Playwright + Chromium).
// Serve the accepted release, then switch to the checkout on the same test origin.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { testServer, testPage, currentCache } = require("./server.cjs");
const { chromium } = require("playwright");

const quickCustomers = require("./quick-customers.cjs");
const base = process.env.UPDATE_074 ? "c3e9937" : process.env.UPDATE_073 ? "71368f5" : process.env.EXPORT_071 ? "5b01ee7" : "9e7d137";
let legacy = true;
const server = testServer("HomBeautyRefundTEST", { revision: () => legacy && base });

async function run(browser) {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const errors = [];
  const page = await testPage(browser, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.locator('.bottom-nav [data-route="' + route + '"]').click();
  await page.addInitScript(require("./fixture-write.cjs"));
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  const oldCaches = await page.evaluate(() => caches.keys());
  assert.deepEqual(oldCaches, [process.env.UPDATE_074 ? "hombeauty-app-v0.7.4-b2" : process.env.UPDATE_073 ? "hombeauty-app-v0.7.3-b2" : process.env.EXPORT_071 ? "hombeauty-app-v0.7.1-b1" : "hombeauty-app-v0.7.2-b1"]);
  const ids = await page.evaluate(async () => {
    const { openDB, addRecord } = await import("/js/db.js");
    if ((await openDB()).name !== "HomBeautyRefundTEST") throw Error("Wrong DB");
    const { saveCustomer } = await import("/js/services/customers.js");
    const { saveMonthlyGoal } = await import("/js/services/reports.js");
    await saveMonthlyGoal("2017-01", 123456);
    const a = await saveCustomer({ name: "TEST An", note: "Ghi chú chung TEST" });
    const b = await saveCustomer({ name: "TEST Bình" });
    const stamp = new Date().toISOString();
    const catalogFields = { sortOrder: 1, createdAt: stamp, updatedAt: stamp };
    await addRecord("serviceGroups", { ...catalogFields, id: "g", name: "TEST", isActive: true });
    await addRecord("services", { ...catalogFields, id: "s", groupId: "g", name: "Gội TEST",
      defaultPrice: 50000, isActive: true });
    const { today } = await import("/js/utils.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { transaction } = await createIncome({ customerId: a.id, businessDate: today(),
      items: [{ serviceId: "s" }] });
    return [a.id, b.id, transaction.id];
  });
  if (process.env.BACKUP_OUTPUT && !process.env.UPDATE_073 && !process.env.UPDATE_074) {
    const prior = await page.evaluate(async () => {
      const {createBackup}=await import("/js/services/backup.js");
      return await (await createBackup()).text();
    });
    const version = process.env.EXPORT_071 ? "071" : "072";
    assert.equal(JSON.parse(prior).appVersion, process.env.EXPORT_071 ? "0.7.1-dev" : "0.7.2-dev");
    fs.writeFileSync(process.env.BACKUP_OUTPUT+"/v"+version+"-original.json",prior);
    if (process.env.EXPORT_071) return;
  }
  const legacyTie = process.env.UPDATE_074 && await page.evaluate(async () => {
    const { createIncome } = await import("/js/services/finance.js");
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const { createBackup } = await import("/js/services/backup.js");
    const { validateBackupFile } = await import("/js/services/backup-validation.js");
    const { addRecord, getById } = await import("/js/db.js");
    await addRecord("services",{...await getById("services","s"),id:"second",name:"TEST B"});
    const input = {businessDate:"2026-12-12",receivedAmount:101,
      items:[{serviceId:"s"},{serviceId:"second"}]};
    const {transaction,items} = await createIncome(input);
    await maintenance.editIncome(transaction.id,{...input,expectedUpdatedAt:transaction.updatedAt,
      items:[{id:items[1].id},{id:items[0].id}]});
    const file = await createBackup();
    try { await validateBackupFile(file); }
    catch (error) {
      if (!/transactions/.test(error.message)) throw error;
      return file.text();
    }
    throw Error("Expected V0.7.4 tie regression");
  });
  const snapshot = () => page.evaluate(async () => {
    const { getStoreNames, getAll } = await import("/js/db.js");
    return Promise.all(getStoreNames().map(getAll));
  });
  const original = await snapshot();
  const legacy073 = process.env.UPDATE_073 && await page.evaluate(async () =>
    (await (await import("/js/services/backup.js")).createBackup()).text());
  legacy = false;
  // Poll synchronously. A Promise returned by an async predicate is
  // truthy even while registration.waiting is still empty. The banner
  // alone can already be visible from the initial install.
  const registration = await page.evaluateHandle(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    return reg;
  });
  await page.waitForFunction(reg => reg.waiting?.state === "installed" &&
    reg.waiting !== navigator.serviceWorker.controller, registration, { timeout: 45000 });
  await registration.dispose();
  await page.locator("#update-button").waitFor({ timeout: 45000 });
  await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.click("#update-button")]);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("navigation")[0].type), "reload");
  assert.equal(await page.evaluate(async () => (await import("/js/config.js")).CONFIG.APP_VERSION), "0.9.14-dev");
  await page.context().setOffline(true);
  await page.reload();
  assert.deepEqual(await page.evaluate(() => caches.keys()), [currentCache]);
  assert.deepEqual(await snapshot(), original);
  if (legacyTie) {
    assert.equal(JSON.parse(legacyTie).appVersion,"0.7.4-dev");
    const result = await page.evaluate(async source => {
      const { prepareRestore } = await import("/js/services/restore.js");
      const { createBackup } = await import("/js/services/backup.js");
      await (await prepareRestore(new File([source],"074.json"))).apply();
      return JSON.parse(await (await createBackup()).text()).data;
    },legacyTie);
    assert.deepEqual(result, JSON.parse(legacyTie).data);
    console.log("V0.7.4 tie regression reproduced, B4 restore and re-export unchanged");
    return assert.deepEqual(errors, []);
  }
  if (process.env.UPDATE_073) {
    await page.evaluate(async source => {
      const {prepareRestore}=await import("/js/services/restore.js");
      const plan=await prepareRestore(new File([source],"073.json"));
      if (plan.changed || (await plan.apply()).changed) throw Error("V0.7.3 changed during migration");
    },legacy073);
    await require("./csv.cjs")(page);
    return assert.deepEqual(errors, []);
  }
  await page.evaluate(async () => {
    const { readReport, saveMonthlyGoal } = await import("/js/services/reports.js");
    if ((await readReport({ kpiDate: "2017-01-01" })).kpi.goal !== 123456n) throw Error("lost goal");
    await saveMonthlyGoal("2017-01", null, (await readReport({kpiDate:"2017-01-01"})).goalRevision);
  });
  await nav("calendar");
  await click("Chi tiết");
  await click("Hoàn tiền");
  const amount = main.getByLabel("Số tiền hoàn (đ)");
  await amount.fill("10000");
  assert.equal(await amount.inputValue(), "10.000");
  await main.locator(".entry-notes summary").click();
  await main.getByLabel("Ghi chú hoàn tiền").fill("TEST");
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 812 });
    for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
      assert.ok(await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        return document.documentElement.scrollWidth <= innerWidth;
      }, theme));
    }
  }
  page.once("dialog", dialog => dialog.dismiss());
  await click("Lưu khoản hoàn");
  page.on("dialog", dialog => dialog.accept());
  await click("Lưu khoản hoàn");
  await main.getByText("Hoàn tiền", { exact: true }).waitFor();
  assert.match(await main.locator(".month-summary").innerText(), /40\.000[^]*Tổng chi[^]*0[^]*40\.000/);
  assert.match(await main.locator(".calendar-day.selected").innerText(), /40K/);
  await main.locator(".daily-section .card").filter({ has: page.getByText("Hoàn tiền", { exact: true }) }).getByRole("button", { name: "Chi tiết" }).click();
  await click("Sửa");
  await amount.fill("20000");
  await click("Lưu khoản hoàn");
  await main.locator(".daily-section .card").filter({ has: page.getByText("Hoàn tiền", { exact: true }) }).getByRole("button", { name: "Chi tiết" }).click();
  await click("Xóa");
  await main.locator(".month-summary").waitFor();
  await page.click("header [data-route=more]");
  await main.locator("[data-route=trash]").click();
  await click("Khôi phục");
  await main.getByText("Khôi phục", { exact: true }).waitFor({ state: "detached" });
  await page.reload();
  console.log("Offline upgrade, six themes, calendar and refund CRUD OK");

  const states = await page.evaluate(async ([customerId, other, id]) => {
    const { openDB, getAll } = await import("/js/db.js");
    const db = await openDB();
    const check = (ok, message) => { if (!ok) throw Error(message); };
    check(db.version === 3 && db.objectStoreNames.length === 16 && db.name === "HomBeautyRefundTEST", "schema");
    const { maintenance: m } = await import("/js/services/finance-maintenance.js");
    const { getCustomerHistory } = await import("/js/services/customer-history.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { cards } = await import("/js/services/cards.js");
    const { appointments } = await import("/js/services/appointments.js");
    const { readReport } = await import("/js/services/reports.js");
    const reportCustomer = (await getAll("customers")).find(c => c.id === customerId);
    let reads = 0, write;
    const provider = () => ({
      transaction(names, mode) {
        check(mode === "readonly" && names.length === 9 &&
          ["localState", "monthlyGoals", "settings", "serviceGroups", "auditLogs"].every(name => names.includes(name)), "single snapshot");
        reads++;
        const tx = db.transaction(names, mode);
        write = window.putFixture("customers", { ...reportCustomer, isKnownCustomer: true });
        return tx;
      }
    });
    const reportBefore = (await readReport({}, provider)).current;
    await write;
    const reportAfter = (await readReport()).current;
    check(reads === 1 && reportBefore.customers.categories.new === 1 &&
      reportAfter.customers.categories.new === 1 && reportBefore.finance.revenue === 30000n &&
      reportBefore.services.groups[0].revenue === 30000n && reportAfter.customers.receipts === 30000n,
      "offline snapshot and refund reconciliation");
    await window.putFixture("customers", reportCustomer);
    const stats = (await getCustomerHistory(customerId)).stats;
    check(stats.totalSpent === 30000n && stats.visitCount === 1, "customer totals");
    const read = key => m.getRecord("income", key);
    const refund = (await read(id)).refunds.history[0];
    const logs = (await getAll("auditLogs")).filter(row => row.entityId === refund.id);
    check(logs.length === 4 && logs.some(row => row.action === "restore" && row.before.transaction.deletedAt), "audit");
    const reject = async promise => {
      try { await promise; } catch { return; }
      throw Error("Unexpected success");
    };
    const businessDate = "2020-03-02";
    const booking = () => appointments.createAppointment({ businessDate, customerId: other,
      startTime: "09:00", plannedServices: [{ serviceId: "s" }] });
    const link = a => ({ appointmentId: a.id, expectedAppointmentUpdatedAt: a.updatedAt });
    const a = await booking();
    const { transaction: t, items } = await createIncome({ businessDate, customerId: other,
      ...link(a), items: [3, 3, 3].map(unitPrice => ({ serviceId: "s", unitPrice })) });
    const remove = row => m.deleteRecord("income", row.id, row.updatedAt);
    const restore = row => m.restoreRecord("income", row.id, row.updatedAt);
    const payload = async (key, receivedAmount, date = businessDate) => ({
      version: (await read(key)).refunds.version, receivedAmount, businessDate: date
    });
    const save = async (key, amount, date) => m.saveRefund(key, await payload(key, amount, date));

    // With [2,2] revenue the first đồng goes to line one. After a new
    // refund the weights are [1,2], so recomputing would move it to line two.
    const { transaction: pair } = await createIncome({ businessDate,
      items: [2, 2].map(unitPrice => ({ serviceId: "s", unitPrice })) });
    const initial = await save(pair.id, 1);
    const swapped = initial.allocations.map(part => ({ ...part, amount: 1 - part.amount }));
    await window.putFixture("transactions", { ...initial, allocations: swapped });
    const logCount = (await getAll("auditLogs")).length;
    await reject(remove(initial));
    await reject(m.editRefund(initial.id, { ...await payload(pair.id, 2), expectedUpdatedAt: initial.updatedAt }));
    check((await getAll("auditLogs")).length === logCount, "invalid split cannot be rewritten");
    await window.putFixture("transactions", initial);
    await reject(m.editRefund(initial.id, await payload(pair.id, 2)));
    await reject(m.deleteRecord("income", initial.id));
    const archivedPair = await remove(initial);
    await reject(m.restoreRecord("income", archivedPair.id));
    await save(pair.id, 1);
    // Corrupt only the TEST copy, keeping the version and source snapshot intact.
    const [one, two] = archivedPair.allocations;
    for (const allocations of [[{ ...one, itemId: two.itemId }, two], [one, { ...two, amount: 1 }]]) {
      await window.putFixture("transactions", { ...archivedPair, allocations });
      await reject(restore(archivedPair));
    }
    await window.putFixture("transactions", archivedPair);
    const recovered = await restore(archivedPair);
    const originalSplit = JSON.stringify(initial.allocations);
    check(initial.allocations[0].amount === 1 &&
      JSON.stringify(recovered.allocations) === originalSplit &&
      JSON.stringify((await read(initial.id)).transaction.allocations) === originalSplit,
      "restore must preserve the saved split");

    // Now [0,1] remains. The total covers the refund but its own line cannot.
    const archivedAgain = await remove(recovered);
    await save(pair.id, 2);
    check((await read(pair.id)).refunds.refunded === 3, "one đồng still available");
    const auditCount = (await getAll("auditLogs")).length;
    await reject(restore(archivedAgain));
    const unchanged = (await read(initial.id)).transaction;
    check(unchanged.deletedAt === archivedAgain.deletedAt &&
      JSON.stringify(unchanged.allocations) === originalSplit &&
      (await getAll("auditLogs")).length === auditCount, "failed restore must be atomic");

    for (const amount of [0, -1, 1.5, 10]) await reject(save(t.id, amount));
    for (const date of ["2020-03-01", "2021-02-29", "9999-12-31"]) await reject(save(t.id, 1, date));
    const input = await payload(t.id, 1);
    const add = () => m.saveRefund(t.id, input);
    const attempts = await Promise.allSettled([add(), add()]);
    check(attempts.filter(row => row.status === "fulfilled").length === 1, "duplicate");
    const first = (await read(t.id)).refunds.history[0];
    check(first.allocations[0].amount === 1, "tie");
    await reject(save(first.id, 1));
    await reject(remove(t));
    const edit = { businessDate, items, receivedAmount: 8, expectedUpdatedAt: t.updatedAt };
    await reject(m.editIncome(t.id, edit));
    const second = await save(t.id, 2);
    check(second.allocations.map(line => line.amount).join() === "0,1,1", "remaining weights");
    const changes = { ...await payload(t.id, 4), expectedUpdatedAt: first.updatedAt };
    await reject(m.editRefund(first.id, { ...changes, relatedTransactionId: id }));
    const revised = await m.editRefund(first.id, changes);
    await reject(m.editRefund(first.id, changes));
    await reject(m.editRefund(second.id, { ...await payload(t.id, 6), expectedUpdatedAt: second.updatedAt }));
    const deleted = await remove(second);
    const last = await save(t.id, 5);
    await reject(restore(deleted));
    await reject(save(t.id, 1));
    const full = async () => {
      const live = (await read(t.id)).refunds.history.filter(row => !row.deletedAt);
      for (const row of live) check(row.allocations.reduce((n, line) => n + line.amount, 0) === row.receivedAmount, "sum");
      items.forEach((item, i) => check(live.reduce((n, row) => n + row.allocations[i].amount, 0) === 3, "line cap"));
    };
    await full();
    await remove(last);
    const restored = await restore(deleted);
    const end = await save(t.id, 3);
    await full();
    check((await appointments.getAppointment(a.id)).transactionId === t.id, "appointment");
    await remove(end);
    await remove(restored);
    const archived = await remove(revised);
    const changed = await m.editIncome(t.id, edit);
    await reject(restore(archived));
    const trash = await remove(changed.transaction);
    await reject(save(t.id, 1));
    await reject(restore(archived));
    await restore(trash);

    const sale = await cards.sellCard({ customerId: other, businessDate, serviceId: "s",
      salePrice: 90, receivedAmount: 90, purchasedSessions: 3, bonusSessions: 0 });
    await reject(save(sale.transaction.id, 1));
    const cardId = sale.card.id;
    const free = await cards.useCard({ cardId, businessDate });
    await reject(save(free.transaction.id, 1));
    const use = await cards.useCard({ cardId, businessDate, ...link(await booking()), customerId: other,
      upgrade: { serviceId: "s" }, surcharge: 2, extras: [{ serviceId: "s", unitPrice: 3 }] });
    const original = use.transaction;
    const state = async () => JSON.stringify(await Promise.all(["cards", "cardUsages", "appointments",
      "transactionItems"].map(name => getAll(name))));
    const before = await state();
    const paid = await save(original.id, 5);
    check(paid.allocations.map(line => line.amount).join() === "0,2,3" && before === await state(), "card state");
    const march = (await readReport({ type: "day", date: businessDate })).current;
    // 8 edited + 1 left from pair + 90 sale + 0 free + (5 - 5) upgrade and extra
    check(march.finance.revenue === 99n && march.services.groups[0].revenue === 99n &&
      march.services.performed === 8n && march.customers.visits === 4 &&
      march.customers.receipts === 9n, "card and service report");
    await reject(cards.deleteUsage(original.id, original.updatedAt));
    await reject(cards.editUsage(original.id, { expectedUpdatedAt: original.updatedAt, businessDate }));
    await remove(paid);
    await cards.deleteUsage(original.id, original.updatedAt);
    // A refund in another month affects cash on its own date, never visits.
    await save(t.id, 8, "2020-04-01");
    const april = await readReport({ type: "month", date: "2020-04-01", compare: true });
    check(april.current.finance.revenue === -8n && april.current.services.groups[0].revenue === -8n &&
      april.current.customers.visits === 0 && april.previous.customers.receipts === 1n &&
      april.previous.customers.visits === 3, "cross-month report");
    const { renderLedger } = await import("/js/screens/ledger.js");
    const container = document.createElement("div");
    document.body.append(container);
    await renderLedger(container, { month: "2020-04", selectedDate: "2020-04-01" }, () => {});
    check(container.querySelector(".calendar-day.selected .calendar-day-income").textContent === "-8" &&
      container.querySelector(".summary-balance").textContent.includes("-8"), "negative month");
    container.remove();
    const count = async () => (await getAll("transactions")).length;
    const n = await count();
    const originalAdd = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === "auditLogs") throw Error("TEST rollback");
      return originalAdd.apply(this, args);
    };
    try { await reject(save(id, 1, refund.businessDate)); }
    finally { IDBObjectStore.prototype.add = originalAdd; }
    check(await count() === n, "rollback");
    await save(id, 1, refund.businessDate);
    const future = await createIncome({ businessDate: "2099-01-01", items: [{ serviceId: "s" }] });
    await save(pair.id, 4 - (await read(pair.id)).refunds.refunded);
    return [future.transaction.id, pair.id, free.transaction.id];
  }, ids);
  for (const [i, message] of ["Chưa thể hoàn tiền trước ngày giao dịch.", "Đã hoàn toàn bộ",
    "Không có thực thu nên không có số tiền để hoàn."].entries()) {
    await page.evaluate(async id => (await import("/js/screens/ledger.js")).renderLedgerEditor(
      document.querySelector("main"), { kind: "income", id }, () => {}, () => {}), states[i]);
    await main.getByText(message).waitFor();
    assert.equal(await main.getByRole("button", { name: "Hoàn tiền", exact: true }).count(), 0);
  }
  await page.setViewportSize({ width: 320, height: 812 });
  const sample = await page.evaluate(async () => {
    const { createBackup } = await import("/js/services/backup.js");
    const { readReport, saveMonthlyGoal } = await import("/js/services/reports.js");
    const { getAll } = await import("/js/db.js");
    const current = await readReport({kpiDate:"2017-01-01"});
    await saveMonthlyGoal("2017-01", 123456, current.goalRevision);
    const file = await createBackup();
    const text = await file.text();
    const { data } = JSON.parse(text);
    for (const name of ["cards", "cardUsages", "appointments", "transactions", "transactionItems", "monthlyGoals", "auditLogs"]) {
      if (!data[name].length || JSON.stringify(data[name]) !== JSON.stringify(await getAll(name)))
        throw Error("Invalid backup of " + name);
    }
    if (!data.transactions.some(row => row.type === "refund")) throw Error("Missing refund");
    await saveMonthlyGoal("2017-01", null, (await readReport({kpiDate:"2017-01-01"})).goalRevision);
    return { name: file.name, text };
  });
  if (process.env.BACKUP_OUTPUT) fs.writeFileSync(process.env.BACKUP_OUTPUT + "/" + sample.name, sample.text);
  const dump = () => page.evaluate(async () => {
    const { getAll, getStoreNames } = await import("/js/db.js");
    return JSON.stringify(await Promise.all(getStoreNames().map(getAll)));
  });
  const beforeValidation = await dump();
  await page.click("header [data-route=more]");
  await main.locator("[data-route=backup]").click();
  const picker = main.locator("[data-validate] input");
  await picker.setInputFiles({name:sample.name,mimeType:"application/json",buffer:Buffer.from(sample.text)});
  await main.getByText("File hợp lệ theo các quy tắc kiểm tra hiện tại. Chưa thực hiện khôi phục dữ liệu.",{exact:true}).waitFor();
  await picker.setInputFiles({name:"broken.json",mimeType:"application/json",buffer:Buffer.from("{")});
  await main.getByText(/File không hợp lệ/).waitFor();
  assert.equal(await dump(),beforeValidation);
  await quickCustomers(page);
  await nav("calendar");
  await main.locator(".month-summary").waitFor();
  await require("./financial-reports.cjs")(page);
  await require("./service-reports.cjs")(page);
  await require("./customer-reports.cjs")(page);
  await require("./kpi.cjs")(page);
  assert.deepEqual(errors, []);
  console.log("Allocation, conflict, restore, locks, appointments, cards, customer, audit and rollback OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await run(browser);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
