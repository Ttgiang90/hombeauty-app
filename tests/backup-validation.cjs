// From repo root: node tests/backup-validation.cjs (Playwright + Chromium).
// Serve the accepted release, then switch to the checkout on the same test origin.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const base = "5b01ee7";
let legacy = true;
const server = http.createServer((req, res) => {
  const file = req.url === "/" ? "index.html" : req.url.slice(1);
  const type = { html: "text/html", js: "text/javascript", css: "text/css",
    json: "application/json" }[file.split(".").pop()];
  if (!type || !/^(?:(?:js|css|js\/services|js\/screens)\/)?[\w-]+\.\w+$/.test(file)
      || !fs.existsSync(file)) return res.writeHead(404).end();
  let body = legacy ? execFileSync("git", ["show", base + ":" + file], {
    encoding: "utf8"
  }) : fs.readFileSync(file, "utf8");
  if (file === "js/config.js") {
    body = body.replace('"HomBeautyApp"', '"HomBeautyValidationTEST"');
  }
  res.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
});

async function seed() {
  const { openDB, updateRecord, addRecord } = await import("/js/db.js");
  if ((await openDB()).name !== "HomBeautyValidationTEST") throw Error("Wrong DB");
  const { createBackup } = await import("/js/services/backup.js");
  const empty = await (await createBackup()).text();
  const { saveCustomer } = await import("/js/services/customers.js");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveMonthlyGoal } = await import("/js/services/reports.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { cards } = await import("/js/services/cards.js");
  const { createIncome, createExpense } = await import("/js/services/finance.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { serviceGroups, expenseCategories } = await getCatalog();
  const { id: customerId } = await saveCustomer({ name: "TEST Đặng 🌷", channels: [{ type: "zalo" }] });
  const other = await saveCustomer({ name: "TEST B" });
  const { id: serviceId } = await saveCatalogItem("services", {
    groupId: serviceGroups[0].id, defaultPrice: 100, name: "TEST" });
  const { id: variantId } = await saveCatalogItem("serviceVariants", { serviceId, defaultPrice: 50, name: "TEST" });
  const businessDate = "2021-03-20";
  const items = [{ serviceId }, { serviceId, variantId }];
  const input = { businessDate, customerId, items };
  const appointment = () => appointments.createAppointment({ businessDate, customerId,
    plannedServices: items, startTime: "10:15" });
  for (const remove of [true, false]) {
    const appt = await appointment();
    const { transaction } = await createIncome({ ...input, appointmentId: appt.id,
      expectedAppointmentUpdatedAt: appt.updatedAt });
    if (remove) await maintenance.deleteRecord("income", transaction.id, transaction.updatedAt);
  }
  await createIncome({ ...input, businessDate: "2099-01-01" });
  const { transaction } = await createIncome(input);
  async function refund(receivedAmount) {
    const { refunds } = await maintenance.getRecord("income", transaction.id);
    return maintenance.saveRefund(transaction.id, { businessDate, receivedAmount, version: refunds.version });
  }
  const old = await refund(150);
  await maintenance.deleteRecord("income", old.id, old.updatedAt);
  await maintenance.editIncome(transaction.id, { ...input, receivedAmount: 120, expectedUpdatedAt: transaction.updatedAt });
  await refund(60);
  await refund(60);
  await createExpense({ categoryId: expenseCategories[0].id, businessDate, amount: 50 });
  const sale = await cards.sellCard({ ...input, serviceId, salePrice: 200,
    purchasedSessions: 1, expiryDate: "2021-04-01" });
  const use = () => cards.useCard({ cardId: sale.card.id, businessDate });
  const visit = await use();
  await cards.deleteUsage(visit.transaction.id, visit.transaction.updatedAt);
  await cards.editSale(sale.transaction.id, { customerId: other.id, expectedUpdatedAt: sale.transaction.updatedAt });
  await use();
  await saveCatalogItem("services", { id: serviceId, name: "TEST mới", isActive: false });
  await saveMonthlyGoal("2021-03", 100);
  await saveMonthlyGoal("2021-04", 100);
  await saveMonthlyGoal("2021-04", null);
  await updateRecord("settings", { key: "lastBackupAt", value: new Date(0).toISOString() });
  await addRecord("restoreSnapshots", { id: "TEST" });
  return { empty, full: await (await createBackup()).text() };
}

async function verify({ empty, full }) {
  const { validateBackup } = await import("/js/services/backup-validation.js");
  const { checksum } = await import("/js/services/backup.js");
  const { openDB, getAll } = await import("/js/db.js");
  const db = await openDB();
  window.dump = async () => JSON.stringify(await Promise.all(Array.from(db.objectStoreNames, n => getAll(n))));
  window.before = await window.dump();
  const file = text => new File([text], "TEST.bin");
  async function expect(text, ok, label) {
    const result = await validateBackup(file(text));
    if (result.ok !== ok) throw Error(label + " " + result.message);
  }
  await expect(empty, true, "empty");
  await expect(empty.replace("{", '{"appId":"other",'), false, "duplicate key");
  await expect(empty.replace(/"checksum":"[^"]+"/, '"checksum":"bad"'), false, "format");
  if ((await validateBackup({ size: 1, arrayBuffer: async () => { throw Error(); } })).ok) throw Error("read");
  await expect(full, true, "full");
  const original = JSON.parse(full);
  if (original.appVersion !== "0.7.1-dev" || Object.values(original.data).some(a => !a.length)) throw Error("fixture");
  for (const value of ["", "{", "[".repeat(50), '{"__proto__":{}}', full.replace("Đặng", "TEST"),
    " ".repeat(16 * 1024 * 1024 + 1)]) await expect(value, false, "malformed");
  const active = data => data.transactions.find(t => t.type === "refund" && !t.deletedAt);
  const mutations = [
    (_, e) => e.appId = "other", (_, e) => e.backupVersion++, (_, e) => e.dbVersion++,
    (_, e) => e.exportedAt = "2021-02-31T00:00:00.000Z", (_, e) => e.appVersion = "bad",
    d => delete d.cards, d => d.extra = [], d => d.restoreSnapshots = [], d => d.settings = {},
    d => d.customers.push(d.customers[0]), d => d.customers[0].isKnownCustomer = 1,
    d => d.services[0].groupId = "gone", d => d.serviceVariants[0].serviceId = "gone",
    d => d.expenses[0].amount = 0.1, d => d.expenses[0].categoryId = "gone",
    d => d.transactionItems[0].lineTotal++, d => d.transactionItems.find(i => !i.deletedAt).allocatedRevenue++,
    d => d.transactions[0].customerId = "gone", d => d.cards[0].saleTransactionId = "gone",
    d => d.cards[0].purchasedSessions = 0, d => d.cardUsages[0].cardId = "gone",
    d => d.cardUsages.find(u => !u.deletedAt).sessionsUsed++,
    d => d.appointments.find(a => a.status === "completed").transactionId = null,
    d => d.appointments[0].startTime = "25:00", d => active(d).receivedAmount = 121,
    d => { const a = active(d).allocations; a[0].amount++; a[1].amount--; },
    d => active(d).refundBasis.items[0].serviceNameSnapshot = "bad",
    d => d.monthlyGoals.push({ ...d.monthlyGoals[0], id: "copy" }),
    d => d.monthlyGoals[0].targetAmount = 0, d => d.auditLogs[0].after = 1,
    d => delete d.settings[0].value,
    d => d.transactions.find(t => t.type === "card_sale").deletedAt = new Date().toISOString(),
    d => d.cardUsages.find(u => !u.deletedAt).deletedAt = new Date().toISOString(),
    d => d.expenses[0].amount = Number.MAX_SAFE_INTEGER + 1,
    d => d.appointments.find(a => a.status === "completed").status = "pending",
    d => { const r = active(d); r.receivedAmount++; r.allocations[0].amount++; },
    d => {
      const u = d.cardUsages.find(u => !u.deletedAt);
      u.sessionsUsed++;
      d.transactionItems.find(i => i.cardUsageId === u.id).quantity++;
    },
    d => d.transactions.find(t => t.type === "service" && !t.deletedAt).subtotal++
  ];
  for (const mutate of mutations) {
    const e = structuredClone(original);
    mutate(e.data, e);
    e.checksum = await checksum(e);
    await expect(JSON.stringify(e), false, String(mutate));
    if (String(mutate).includes("subtotal")) window.invalid = JSON.stringify(e);
  }
  const large = structuredClone(original);
  for (let i = 0; i < 5000; i++) large.data.customers.push({ ...large.data.customers[0], id: String(i) });
  large.checksum = await checksum(large);
  await expect(JSON.stringify(large), true, "large");
  return mutations.length;
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
    const page = await browser.newPage({ viewport: { width: 390, height: 980 }, isMobile: true });
    page.setDefaultTimeout(10000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    const fixtures = await page.evaluate(seed);
    legacy = false;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.locator("#update-button").waitFor({ timeout: 45000 });
    await Promise.all([page.waitForEvent("load"), page.click("#update-button")]);
    await page.context().setOffline(true);
    await page.reload();
    console.log("Rejected rehashed mutations", await page.evaluate(verify, fixtures));
    await page.click('.bottom-nav [data-route="more"]');
    await page.click('[data-route="backup"]');
    const picker = page.locator('input[type=file]');
    const result = page.locator("[data-result]");
    const select = (text, name = "hombeauty-TEST.json") =>
      picker.setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) });
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        if (this.name === "slow") return new Promise(resolve => window.finish = () => resolve(read.call(this)));
        return read.call(this);
      };
    });
    await select("bad", "slow");
    await select(fixtures.full);
    await result.locator("dl").waitFor();
    await page.evaluate(() => window.finish());
    for (const theme of ["pink", "lavender", "blue", "teal", "caramel", "olive"]) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await result.locator("dd").count(), 14);
    const shot = async name => {
      await result.locator("..").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      if (process.env.BACKUP_OUTPUT) await result.locator("..").screenshot({
        path: process.env.BACKUP_OUTPUT + "/" + name + ".png" });
    };
    await shot("valid");
    await select(fixtures.full, "<img onerror=alert()>.txt");
    await result.locator("dl").waitFor();
    assert.equal(await result.locator("img").count(), 0);
    await picker.dispatchEvent("cancel");
    assert.ok(await result.isHidden());
    await select(await page.evaluate(() => window.invalid));
    await result.locator(".backup-warning").waitFor();
    assert.doesNotMatch(await result.innerText(), /Đặng/);
    await shot("invalid");
    assert.ok(await page.evaluate(async () => window.before === await window.dump()));
    console.log("V0.7.1 export, PWA upgrade, offline, history, race, cancel, six themes, 15 stores unchanged OK");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
