const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");

const server = testServer("HomErgonomicsTEST");
async function seed() {
  const { saveCustomer } = await import("/js/services/customers.js");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { createIncome, createExpense } = await import("/js/services/finance.js");
  const { saveMonthlyGoal } = await import("/js/services/reports.js");
  const { cards } = await import("/js/services/cards.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { serviceGroups, expenseCategories } = await getCatalog();
  const { id: customerId } = await saveCustomer({ name: "Nguyễn Hà My", isKnownCustomer: true });
  const { id: other } = await saveCustomer({ name: "Trần Lan Anh" });
  const service = async (name, defaultPrice) => (await saveCatalogItem("services", {
    name, groupId: serviceGroups[0].id, defaultPrice
  })).id;
  const serviceId = await service("Gội đầu thư giãn", 80000);
  const care = await service("Chăm sóc da", 120000);
  const businessDate = "2026-12-12";
  const items = [{ serviceId }, { serviceId: care }];
  await saveMonthlyGoal("2026-12", 1000000);
  const { transaction } = await createIncome({ customerId, businessDate, items, note: "Da nhạy cảm\nDùng dầu gội thảo mộc" });
  const { card } = await cards.sellCard({ customerId: other, businessDate, serviceId,
    purchasedSessions: 5, bonusSessions: 0, salePrice: 350000, receivedAmount: 350000 });
  await cards.useCard({ cardId: card.id, businessDate });
  const expense = await createExpense({ businessDate, amount: 60000, categoryId: expenseCategories[0].id, note: "Khăn mặt" });
  const { refunds } = await maintenance.getRecord("income", transaction.id);
  await maintenance.saveRefund(transaction.id, { version: refunds.version, businessDate, receivedAmount: 50000 });
  await createIncome({ businessDate, items: [{ serviceId: care }] });
  return { expense, card, serviceId };
}

async function run(page) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.addInitScript(require("./fixture-write.cjs"));
  await page.clock.setFixedTime(new Date("2026-12-12T03:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const data = await page.evaluate(seed);
  await page.reload();
  const main = page.locator("main");
  const nav = route => page.click("nav [data-route=" + route + "]");
  const header = async route => {
    const box = await page.locator("header [data-route=" + route + "]").boundingBox();
    await page.mouse.click(box.x + 22, box.y + 22);
  };
  const row = text => main.locator(".daily-record").filter({ hasText: text });
  const actions = text => row(text).locator(".record-actions button").allInnerTexts();
  const remove = text => row(text).getByText("Xóa", { exact: true });
  const accept = () => page.once("dialog", d => d.accept());
  const counts = expected => main.locator(".daily-counts").filter({ hasText: expected }).waitFor();
  const shot = async name => {
    if (process.env.SHOT) await page.screenshot({ path: "docs/v0841/" + name + ".png" });
  };
  await counts("4 thu · 1 hoàn · 1 chi");
  for (const [name, title] of [["Khăn mặt", "Sửa khoản chi"], ["Hoàn tiền", "Sửa khoản hoàn"]]) {
    await row(name).getByText("Chi tiết").click();
    await main.getByRole("button", { name: "Sửa", exact: true }).click();
    await main.locator("form [data-money]").waitFor();
    assert.equal(await page.locator(".header-actions").isVisible(), false);
    await page.locator("header [data-route=reports]").dispatchEvent("click");
    await main.locator(".rp-summary").waitFor();
    await header("reports");
    await main.locator("form [data-money]").waitFor();
    assert.equal(await page.innerText("#context-bar h2"), title);
    await page.waitForFunction(() => history.state?.depth === 2);
    await page.goBack();
    await main.locator(".transaction-view").waitFor();
    assert.equal(await page.innerText("#context-bar h2"), "Chi tiết giao dịch");
    await page.goBack();
    await counts("4 thu · 1 hoàn · 1 chi");
  }
  assert.match(await main.locator(".today-net").innerText(), /620\.000/);
  assert.equal(await main.locator(".ledger-kpi strong").innerText(), "62,0%");
  assert.deepEqual(await actions("Khách lẻ"), ["Chi tiết", "Xóa"]);
  assert.equal(await row("Khách lẻ").locator(".quick-profile").count(),0);
  assert.equal(await row("Da nhạy").getByRole("button",{name:"Xem hồ sơ khách hàng"}).count(),1);
  assert.deepEqual(await actions("Da nhạy"), ["Chi tiết"]);
  assert.deepEqual(await actions("Hoàn tiền"), ["Chi tiết", "Xóa"]);
  assert.deepEqual(await actions("Khăn mặt"), ["Chi tiết", "Xóa"]);
  assert.deepEqual(await actions("Sử dụng"), ["Chi tiết", "Sửa lượt", "Xem gói"]);
  assert.deepEqual(await actions("Bán gói"), ["Xem gói"]);
  assert.equal(await row("Sử dụng").locator(".record-amount.text-secondary").innerText(), "0 ₫");
  assert.equal(await main.locator(".record-amount.summary-expense").count(), 2);
  assert.equal(await main.locator(".record-amount.summary-income").count(), 3);
  assert.doesNotMatch(await row("Da nhạy").innerText(), /Khách quen/);
  assert.match(await row("Da nhạy").innerText(), /Nguyễn Hà My.*\n[\s\S]*Da nhạy cảm\nDùng dầu/);
  for (const [width, height] of [[390,844],[320,568],[360,740],[375,812],[768,1024],[1024,768],[430,932]]) {
    await page.setViewportSize({width, height});
    await page.evaluate(() => {
      const root = document.documentElement;
      const box = s => document.querySelector(s).getBoundingClientRect();
      for (const theme of ["olive","pink","lavender","blue","teal","caramel"]) {
        for (const mode of ["light","dark"]) {
          Object.assign(root.dataset, {theme, mode});
          const nav = box("nav");
          const buttons = [...document.querySelectorAll("nav button")];
          if (buttons.length !== 6) throw Error("Navigation count");
          buttons.forEach((button, i) => {
            const target = button.getBoundingClientRect();
            const icon = button.querySelector("svg").getBoundingClientRect();
            if (button.textContent.trim() || !button.ariaLabel || icon.width !== 24 || icon.height !== 24 ||
                target.width < 44 || target.height < 44 || Math.abs(target.width - nav.width / 6) > 1 ||
                Math.abs(target.left - nav.left - i * nav.width / 6) > 1 ||
                target.top < nav.top || target.bottom > nav.bottom)
              throw Error("Navigation " + button.dataset.route + " " + innerWidth);
          });
          if (box("#ledger-actions").bottom > box("nav").top || root.scrollWidth > innerWidth ||
              box(".daily-counts").left < box(".daily-title").right) throw Error("Shell " + innerWidth);
          for (const row of document.querySelectorAll(".record-actions")) {
            if (row.offsetHeight !== 45 || [...row.children].some(b => b.offsetHeight < 44 || b.offsetWidth < 44 ||
                b.scrollWidth > b.clientWidth + 1)) throw Error("Actions " + innerWidth);
          }
          scrollTo(0, root.scrollHeight);
          if (box(".daily-section").bottom > box("#ledger-actions").top) throw Error("End of list");
        }
      }
      scrollTo(0, 0);
      Object.assign(root.dataset, {theme: innerWidth >= 768 ? "lavender" : "pink", mode: innerWidth === 1024 ? "dark" : "light"});
    });
    await shot("ledger-" + width);
  }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));

  const scroll = await page.evaluate(() => scrollY);
  await header("reports");
  await main.locator(".rp-summary").waitFor();
  await shot("reports");
  assert.equal(await page.evaluate(() => history.state.depth), 1);
  await header("reports");
  await page.waitForFunction(() => !history.state?.workspace);
  await counts("4 thu · 1 hoàn · 1 chi");
  assert.equal(await page.evaluate(() => scrollY), scroll);
  await page.click('[data-date="2026-12-11"]');
  await counts("0 thu · 0 hoàn · 0 chi");
  await page.click('[data-date="2026-12-12"]');
  const before = await snapshot(page);
  page.once("dialog", d => d.dismiss());
  await remove("Khách lẻ").click();
  assert.deepEqual(await snapshot(page), before);
  // Abort the audit write and verify the entire delete rolls back.
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name !== "auditLogs") return add.apply(this, args);
      IDBObjectStore.prototype.add = add;
      throw Error("TEST audit");
    };
  });
  accept();
  await remove("Khách lẻ").click();
  await page.locator(".toast-error").waitFor();
  assert.deepEqual(await snapshot(page), before);
  assert.equal(await page.locator(".toast-success").count(), 0);
  let prompts = 0;
  const repeat = d => { prompts++; return d.accept(); };
  page.on("dialog", repeat);
  await remove("Khách lẻ").evaluate(b => { b.click(); b.click(); });
  await row("Khách lẻ").waitFor({state:"detached"});
  await counts("3 thu · 1 hoàn · 1 chi");
  page.off("dialog", repeat);
  if (process.env.SHOT) {
    await page.locator(".toast").last().waitFor({state:"hidden"});
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await shot("daily");
  }
  assert.equal(prompts, 1);
  assert.equal(await main.locator(".ledger-kpi strong").innerText(), "50,0%");
  await header("more");
  await main.locator("[data-route=trash]").click();
  accept();
  await main.getByText("Khôi phục", { exact: true }).click();
  await main.getByText("Thùng rác trống").waitFor();
  await nav("calendar");
  await counts("4 thu · 1 hoàn · 1 chi");
  assert.equal(await main.locator(".ledger-kpi strong").innerText(), "62,0%");
  await page.evaluate(async expense => {
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    await maintenance.editExpense(expense.id, {...expense, amount: 70000, expectedUpdatedAt: expense.updatedAt});
  }, data.expense);
  accept();
  await remove("Khăn mặt").click();
  await page.getByText(/Giao dịch đã thay đổi/).waitFor();
  assert.equal((await snapshot(page)).expenses[0].deletedAt, null);
  await nav("calendar");
  accept();
  await remove("Khăn mặt").click();
  await counts("4 thu · 1 hoàn · 0 chi");
  assert.equal(await main.locator(".summary-grid .summary-expense").innerText(), "0 ₫");
  accept();
  await remove("Hoàn tiền").click();
  await counts("4 thu · 0 hoàn · 0 chi");
  assert.equal(await main.locator(".ledger-kpi strong").innerText(), "67,0%");
  assert.equal(await row("Khách lẻ").locator(".quick-profile").count(),0);
  assert.equal(await row("Da nhạy").getByRole("button",{name:"Xem hồ sơ khách hàng"}).count(),1);
  assert.deepEqual(await actions("Da nhạy"), ["Chi tiết", "Xóa"]);
  const deleted = (await snapshot(page)).transactions.find(t => t.type === "refund");
  assert.ok(deleted.deletedAt && deleted.relatedTransactionId);
  await page.evaluate(async ({card, serviceId}) => {
    const { cards } = await import("/js/services/cards.js");
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const { transaction } = await cards.useCard({ cardId: card.id, businessDate: "2026-12-12",
      extras: [{serviceId}], note: "Có phụ thu" });
    const { refunds } = await maintenance.getRecord("income", transaction.id);
    await maintenance.saveRefund(transaction.id, { version: refunds.version, businessDate: "2026-12-12", receivedAmount: 50000 });
  }, data);
  await nav("calendar");
  await counts("5 thu · 1 hoàn · 0 chi");
  assert.deepEqual(await actions("Có phụ thu"), ["Chi tiết", "Xem gói"]);
  await page.evaluate(card => putFixture("cards", {...card, saleTransactionId: crypto.randomUUID()}), data.card);
  await nav("calendar");
  await counts("5 thu · 1 hoàn · 0 chi");
  assert.deepEqual(await actions("Bán gói"), []);
  assert.deepEqual(await actions("Sử dụng"), []);
  assert.deepEqual(await actions("Hoàn tiền"), []);
  // The source was rendered before the refund was entered on a later day.
  const id = await page.evaluate(async () => {
    const { saveCustomer } = await import("/js/services/customers.js");
    const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { id: customerId } = await saveCustomer({ name: "Nguyễn".repeat(15), isKnownCustomer: true });
    const { serviceGroups } = await getCatalog();
    const { id: serviceId } = await saveCatalogItem("services", {
      name: "Gội".repeat(50), groupId: serviceGroups[0].id, defaultPrice: 100000
    });
    const { transaction } = await createIncome({ customerId, businessDate: "2026-11-30",
      items: [{serviceId}], note: "Tháng trước\n" + "a".repeat(500) });
    return transaction.id;
  });
  await page.setViewportSize({width:320, height:568});
  await page.click('[data-month="-1"]');
  await page.click('[data-date="2026-11-30"]');
  await counts("1 thu · 0 hoàn · 0 chi");
  assert.equal(await main.locator(".record-service").textContent(), "Gội".repeat(50));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.evaluate(async id => {
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const { refunds } = await maintenance.getRecord("income", id);
    await maintenance.saveRefund(id, { version: refunds.version, businessDate: "2026-12-10", receivedAmount: 1000 });
  }, id);
  accept();
  await remove("Tháng trước").click();
  await page.getByText(/liên kết đặc biệt/).waitFor();
  assert.equal((await snapshot(page)).transactions.find(t => t.id === id).deletedAt, null);
  await nav("calendar");
  await counts("1 thu · 0 hoàn · 0 chi");
  assert.deepEqual(await actions("Tháng trước"), ["Chi tiết"]);
  await page.evaluate(async expense => {
    const db = await (await import("/js/db.js")).openDB();
    if (!db.name.endsWith("TEST")) throw Error("TEST only");
    const tx = db.transaction("expenses", "readwrite");
    for (let i = 0; i < 1000; i++) {
      tx.objectStore("expenses").add({ ...expense, id: crypto.randomUUID(), businessDate: "2026-11-29",
        amount: i ? 1000 : Number.MAX_SAFE_INTEGER });
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
  }, data.expense);
  await page.click('[data-date="2026-11-29"]');
  await counts("0 thu · 0 hoàn · 1000 chi");
  assert.equal(await main.locator(".daily-record").count(), 1000);
  assert.equal(await main.locator(".record-amount").filter({hasText:"9.007.199.254.740.991"}).count(), 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === 320 &&
    document.querySelector(".daily-counts").offsetHeight <= document.querySelector(".daily-title").offsetHeight));
  assert.deepEqual(errors, []);
  console.log("Daily ledger: 12 palettes, Dock, actions, rollback, stale/repeat, trash, refund locks, broken links OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await run(await testPage(browser, { isMobile: true, viewport: { width: 390, height: 844 } }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
