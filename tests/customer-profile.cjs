// From repo root: node tests/customer-profile.cjs (Playwright + Chromium).
// Serve the accepted release, then switch to the checkout on the same test origin.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const base = "c0438eedf37aef97ac743f0ae7a4abb2fcbde8e8";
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
    body = body.replace('"HomBeautyApp"', '"HomBeautyProfileTEST"');
  }
  res.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
});

async function run(browser) {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.locator('.bottom-nav [data-route="' + route + '"]').click();
  const date = main.locator('input[type=date]');
  async function profile(name) {
    await nav("customers");
    await click(name);
    await main.locator(".profile-history").waitFor();
    assert.equal(await main.locator("h2.card-title").innerText(), name);
  }
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const oldCaches = await page.evaluate(() => caches.keys());
  assert.equal(oldCaches.length, 1);
  const ids = await page.evaluate(async () => {
    const { openDB, addRecord } = await import("/js/db.js");
    if ((await openDB()).name !== "HomBeautyProfileTEST") throw Error("Wrong DB");
    const { saveCustomer } = await import("/js/services/customers.js");
    const a = await saveCustomer({ name: "TEST An", note: "Ghi chú chung TEST" });
    const b = await saveCustomer({ name: "TEST Bình" });
    await addRecord("serviceGroups", { id: "g", name: "TEST", isActive: true });
    await addRecord("services", { id: "s", groupId: "g", name: "Gội TEST",
      defaultPrice: 50000, isActive: true });
    return [a.id, b.id];
  });
  legacy = false;
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await Promise.all([page.waitForEvent("load"), page.click("#update-button")]);
  await page.context().setOffline(true);
  await page.reload();
  await profile("TEST An");
  assert.match(await main.innerText(), /Chưa có giao dịch/);
  assert.match(await main.innerText(), /Ghi chú chung TEST/);
  const version = fs.readFileSync("js/config.js", "utf8").match(/APP_VERSION: "([0-9.]+)(?:-dev)?"/)[1];
  const cachesAfterUpgrade = await page.evaluate(() => caches.keys());
  assert.equal(cachesAfterUpgrade.length, 1);
  assert.notEqual(oldCaches[0], cachesAfterUpgrade[0]);
  assert.equal(cachesAfterUpgrade[0].replace(/-b\d+(?:-r\d+)?$/, ""), "hombeauty-app-v" + version);
  console.log("Upgrade, offline, empty profile OK");
  const today = await page.evaluate(async () => (await import("/js/utils.js")).today());
  await click("Ghi thu");
  assert.equal(await date.inputValue(), today);
  assert.match(await main.innerText(), /TEST An/);
  await main.locator("textarea").fill("Chưa lưu");
  page.once("dialog", d => d.dismiss());
  await click("‹ Quay lại");
  assert.equal(await main.locator("textarea").inputValue(), "Chưa lưu");
  page.once("dialog", d => d.accept());
  await click("‹ Quay lại");
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator("h2.card-title").innerText(), "TEST An");

  await click("Ghi thu");
  await click("Đổi khách");
  await click("TEST Bình");
  await click("Gội TEST");
  await main.getByLabel("Số lượng").fill("2");
  assert.equal(await main.locator(".amount-input").inputValue(), "100000");
  await main.locator(".amount-input").fill("80000");
  await main.locator("textarea").fill("Tóc khô\nCông thức 7.1 <img> " + "x".repeat(500));
  await main.locator("form").evaluate(f => { f.requestSubmit(); f.requestSubmit(); });
  await main.locator(".profile-entry").waitFor();
  assert.equal(await main.locator("h2.card-title").innerText(), "TEST Bình");
  assert.equal(await main.locator(".profile-entry").count(), 1);
  assert.match(await main.innerText(), /Gội TEST × 2/);
  assert.match(await main.innerText(), /Công thức 7.1 <img>/);
  assert.equal(await main.locator("img").count(), 0);
  const stats = () => main.locator(".customer-stat-value").allInnerTexts();
  assert.deepEqual(await stats(), ["80.000 ₫", "1"]);
  const id = await page.evaluate(async () => (await (await import("/js/db.js")).getAll("transactions"))[0].id);
  await page.evaluate(async ([id, customerId]) => {
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const { transaction, items } = await maintenance.getRecord("income", id);
    await maintenance.editIncome(id, { expectedUpdatedAt: transaction.updatedAt,
      businessDate: transaction.businessDate, customerId, receivedAmount: 70000,
      note: transaction.note, items: items.map(({ id, quantity, unitPrice }) => ({ id, quantity, unitPrice })) });
  }, [id, ids[0]]);
  await profile("TEST Bình");
  assert.deepEqual(await stats(), ["0 ₫", "0"]);
  await profile("TEST An");
  assert.deepEqual(await stats(), ["70.000 ₫", "1"]);
  for (const action of ["deleteRecord", "restoreRecord"]) {
    await page.evaluate(async ([action, id]) => {
      const { maintenance } = await import("/js/services/finance-maintenance.js");
      await maintenance[action]("income", id);
    }, [action, id]);
    await profile("TEST An");
    assert.equal(await main.locator(".profile-entry").count(), action === "deleteRecord" ? 0 : 1);
  }
  console.log("Cancel, change customer, double submit, edit, move, delete, restore OK");
  await page.evaluate(async customerId => {
    const { addRecord } = await import("/js/db.js");
    for (const [id, type, receivedAmount, day] of [
      ["free", "service", 0, "01"], ["sale", "card_sale", 500000, "02"],
      ["refund", "refund", 30000, "03"], ["use", "service", 0, "04"]
    ]) {
      await addRecord("transactions", { id, customerId, businessDate: "2020-01-" + day,
        receivedAmount, type, isVisit: type === "service" });
    }
    for (const [id, transactionId, serviceNameSnapshot] of [
      ["a", "free", "Gội cũ"], ["b", "free", "Sấy"], ["c", "free", "Đã xóa"],
      ["d", "use", "Dùng thẻ"]
    ]) {
      await addRecord("transactionItems", { id, transactionId, serviceId: "s",
        serviceNameSnapshot, variantNameSnapshot: "Tóc dài", quantity: 1,
        cardUsageId: id === "d" ? "usage" : null, deletedAt: id === "c" ? "2020-01-02" : null });
    }
  }, ids[0]);
  await profile("TEST An");
  assert.deepEqual(await stats(), ["540.000 ₫", "3"]);
  const history = await main.locator(".profile-history").innerText();
  assert.match(history, /Sử dụng thẻ.*Hoàn tiền.*Bán thẻ.*Miễn phí.*Gội cũ · Tóc dài.*Sấy/s);
  assert.doesNotMatch(history, /Đã xóa/);
  const dates = await main.locator(".customer-stat").allInnerTexts();
  assert.ok(dates[2].endsWith("01/01/2020"));
  assert.ok(dates[3].endsWith(today.split("-").reverse().join("/")));
  await click("Ghi thu");
  await click("Gội TEST");
  await click("+ Chọn thêm dịch vụ");
  await click("Gội TEST");
  await click("Lưu khoản thu");
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator("h2.card-title").innerText(), "TEST An");
  assert.deepEqual(await stats(), ["640.000 ₫", "4"]);
  await page.evaluate(async customerId => {
    const { addRecord } = await import("/js/db.js");
    await addRecord("transactions", {
      id: "large", customerId, type: "card_sale", isVisit: false,
      businessDate: "2019-01-01", receivedAmount: Number.MAX_SAFE_INTEGER
    });
  }, ids[0]);
  await profile("TEST An");
  assert.deepEqual(await stats(), ["9.007.199.255.380.991 ₫", "4"]);
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 812 });
    for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
      assert.ok(await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        return [...document.querySelectorAll("html, main, .profile-view *")]
          .every(n => !n.clientWidth || n.scrollWidth <= n.clientWidth + 1);
      }, theme), theme + " " + width);
    }
  }
  console.log("History, snapshots, totals, six themes and mobile widths OK");
  await click("Ghi thu");
  await click("Đổi khách");
  await click("Khách lẻ");
  await date.fill("2025-04-05");
  await click("Gội TEST");
  await click("Lưu khoản thu");
  await page.waitForSelector('.calendar-day.selected[data-date="2025-04-05"]');
  await page.click('[data-date="2025-04-09"]');
  for (const kind of ["income", "expense"]) {
    await page.click('[data-quick-finance="' + kind + '"]');
    assert.equal(await date.inputValue(), "2025-04-09");
    await click("‹ Quay lại");
  }
  await nav("add");
  await main.locator('[data-route="income"]').click();
  assert.equal(await date.inputValue(), today);
  assert.match(await main.innerText(), /Đang chọn: Khách lẻ/);
  assert.deepEqual(errors, []);
  console.log("Guest, quick dates, ordinary income OK");
  await page.context().close();
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
    await run(browser);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
