// From repo root: node tests/customer-profile.cjs (Playwright + Chromium).
// Serve the accepted release, then switch to the checkout on the same test origin.
const assert = require("node:assert/strict");
const { testServer, testPage, currentCache } = require("./server.cjs");
const { chromium } = require("playwright");

const base = "c0438eedf37aef97ac743f0ae7a4abb2fcbde8e8";
let legacy = true;
const server = testServer("HomBeautyProfileTEST", { revision: () => legacy && base });

async function run(browser) {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const errors = [];
  const page = await testPage(browser, { viewport: { width: 375, height: 812 }, isMobile: true });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.locator('.bottom-nav [data-route="' + route + '"]').click();
  const date = main.locator('input[data-kind=date]');
  async function profile(name) {
    await nav("customers");
    await click(name);
    await main.locator(".profile-history").waitFor();
    assert.equal(await main.locator("h2.card-title > span").first().innerText(), name);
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
  const cachesAfterUpgrade = await page.evaluate(() => caches.keys());
  assert.equal(cachesAfterUpgrade.length, 1);
  assert.notEqual(oldCaches[0], cachesAfterUpgrade[0]);
  assert.equal(cachesAfterUpgrade[0], currentCache);
  console.log("Upgrade, offline, empty profile OK");
  const today = await page.evaluate(async () => (await import("/js/utils.js")).today());
  await click("Ghi thu");
  assert.equal(await date.inputValue(), today.split("-").reverse().join("/"));
  assert.match(await main.innerText(), /TEST An/);
  await main.locator(".entry-notes summary").click();
  await main.locator("textarea").fill("Chưa lưu");
  await main.locator(".quick-profile").first().click();
  await page.locator(".customer-preview .profile-history").waitFor();
  await page.click("header [data-workspace-back]");
  await page.locator(".customer-preview").waitFor({state:"detached"});
  assert.equal(await main.locator("textarea").inputValue(), "Chưa lưu");
  page.once("dialog", d => d.dismiss());
  await page.click("header [data-workspace-back]");
  assert.equal(await main.locator("textarea").inputValue(), "Chưa lưu");
  page.once("dialog", d => d.accept());
  await page.click("header [data-workspace-back]");
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator("h2.card-title > span").first().innerText(), "TEST An");

  await click("Ghi thu");
  await click("Đổi khách");
  const search=main.getByLabel("Tìm khách hàng",{exact:true});
  await search.fill("Bình");
  await main.locator(".customer-result").filter({hasText:"TEST Bình"}).locator(".quick-profile").click();
  await page.locator(".customer-preview .profile-history").waitFor();
  assert.match(await page.locator(".customer-preview").innerText(), /TEST Bình/);
  await page.goBack();
  await page.locator(".customer-preview").waitFor({state:"detached"});
  assert.equal(await search.inputValue(),"Bình");
  await click("TEST Bình");
  await main.getByLabel("Tìm dịch vụ").click();
  await main.locator("button.list-item").getByText("Gội TEST", { exact:true }).click();
  await main.getByLabel("Số lượng", {exact:true}).fill("2");
  assert.equal(await main.locator(".amount-input").inputValue(), "100.000");
  await main.locator(".amount-input").fill("80000");
  await main.locator(".entry-notes summary").click();
  await main.locator("textarea").fill("Tóc khô\nCông thức 7.1 <img> " + "x".repeat(500));
  await main.locator("form").evaluate(f => { f.requestSubmit(); f.requestSubmit(); });
  await main.locator(".profile-entry").waitFor();
  assert.equal(await main.locator("h2.card-title > span").first().innerText(), "TEST Bình");
  assert.equal(await main.locator(".profile-entry").count(), 1);
  assert.match(await main.innerText(), /Gội TEST × 2/);
  await main.locator(".source-note summary").click();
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
      const { transaction } = await maintenance.getRecord("income", id);
      await maintenance[action]("income", id, transaction.updatedAt);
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
      ["d", "use", "Dùng gói"]
    ]) {
      await addRecord("transactionItems", { id, transactionId, serviceId: "s",
        serviceNameSnapshot, variantNameSnapshot: "Tóc dài", quantity: 1,
        cardUsageId: id === "d" ? "usage" : null, deletedAt: id === "c" ? "2020-01-02" : null });
    }
  }, ids[0]);
  await profile("TEST An");
  assert.deepEqual(await stats(), ["540.000 ₫", "3"]);
  const history = await main.locator(".profile-history").innerText();
  assert.match(history, /Sử dụng gói.*Hoàn tiền.*Bán gói.*Miễn phí.*Gội cũ · Tóc dài.*Sấy/s);
  assert.doesNotMatch(history, /Đã xóa/);
  const dates = await main.locator(".customer-stat").allInnerTexts();
  assert.ok(dates[2].endsWith("01/01/2020"));
  assert.ok(dates[3].endsWith(today.split("-").reverse().join("/")));
  await click("Ghi thu");
  await main.getByLabel("Tìm dịch vụ").click();
  await main.locator("button.list-item").getByText("Gội TEST", { exact:true }).click();
  await main.getByLabel("Tìm dịch vụ").click();
  await main.locator("button.list-item").filter({hasText: "Gội TEST"}).click();
  assert.equal(await main.locator(".entry-counter input").inputValue(), "2");
  await click("Lưu khoản thu");
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator("h2.card-title > span").first().innerText(), "TEST An");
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
  await main.getByLabel("Tìm dịch vụ").click();
  await main.locator("button.list-item").getByText("Gội TEST", { exact:true }).click();
  await click("Lưu khoản thu");
  await page.waitForSelector('.calendar-day.selected[data-date="2025-04-05"]');
  await page.click('[data-date="2025-04-09"]');
  for (const kind of ["income", "expense"]) {
    await page.click('[data-quick-finance="' + kind + '"]');
    assert.equal(await date.inputValue(), "09/04/2025");
    await page.click("header [data-workspace-back]");
  }
  await page.reload();
  await page.click("[data-quick-finance=income]");
  assert.equal(await date.inputValue(), today.split("-").reverse().join("/"));
  assert.equal(await main.getByText("Khách lẻ", {exact:true}).count(), 1);
  await page.evaluate(async ([customerId,businessDate])=>{
    const {cards}=await import("/js/services/cards.js");
    const {createIncome}=await import("/js/services/finance.js");
    await cards.sellCard({customerId,businessDate,serviceId:"s",purchasedSessions:3,salePrice:120000});
    await createIncome({customerId,businessDate,items:[{serviceId:"s"}]});
  },[ids[1],today]);
  await page.setViewportSize({width:375,height:520});
  await main.locator(".entry-notes summary").click();
  await main.locator("textarea").fill("Bản nháp nhiều cấp");
  await search.fill("An");
  await click("TEST An");
  await click("Đổi khách");
  await search.fill("Bình");
  const preview=page.locator(".customer-preview");
  const back=()=>page.click("header [data-workspace-back]");
  const scroll=()=>page.evaluate(()=>window.scrollY);
  const shortcut=main.locator(".customer-result .quick-profile");
  await shortcut.scrollIntoViewIfNeeded();
  const draftY=await scroll();
  await shortcut.click();
  const transaction=preview.locator(".profile-link").filter({hasText:"Phục vụ"});
  await transaction.scrollIntoViewIfNeeded();
  const profileY=await scroll();
  await transaction.click();
  await preview.locator(".transaction-view").waitFor();
  await page.goBack();
  await transaction.waitFor();
  assert.equal(await scroll(),profileY);
  await preview.getByRole("button",{name:"Gói",exact:true}).click();
  await preview.locator(".service-card").click();
  await preview.locator(".card-detail").waitFor();
  await back();
  await preview.locator(".service-card").waitFor();
  await back();
  await preview.waitFor({state:"detached"});
  assert.equal(await scroll(),draftY);
  assert.equal(await search.inputValue(),"Bình");
  await main.getByRole("button",{name:"Thu gọn",exact:true}).click();
  assert.match(await main.locator(".picked-customer").innerText(),/TEST An/);
  assert.equal(await main.locator("textarea").inputValue(),"Bản nháp nhiều cấp");
  assert.deepEqual(errors, []);
  console.log("Guest, quick dates, ordinary income OK");
  await page.context().close();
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
