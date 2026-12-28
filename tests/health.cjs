const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");
const server = testServer("HomHealthTEST");

async function seed() {
  const { openDB } = await import("/js/db.js");
  if ((await openDB()).name !== "HomHealthTEST") throw Error("TEST only");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { createIncome, createExpense } = await import("/js/services/finance.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { cards } = await import("/js/services/cards.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { serviceGroups, expenseCategories } = await getCatalog();
  const { id: serviceId } = await saveCatalogItem("services", { name: "Gội dưỡng sinh TEST",
    groupId: serviceGroups[0].id, defaultPrice: 150000 });
  const { id: customerId } = await saveCustomer({ name: "Hà My TEST", reminder: "Tòa S101", faceRegistered: true });
  const { id: other } = await saveCustomer({ name: "Mai Lan TEST", reminder: "Tòa S102" });
  const businessDate = "2026-12-16";
  await appointments.createAppointment({ customerId, businessDate, startTime: "10:15", plannedServices: [{ serviceId }] });
  await appointments.createAppointment({ customerId: other, businessDate, startTime: "14:30" });
  const { transaction } = await createIncome({ customerId, businessDate: "2026-10-10", items: [{serviceId}] });
  const { refunds } = await maintenance.getRecord("income", transaction.id);
  await maintenance.saveRefund(transaction.id, { version: refunds.version, receivedAmount: 150000, businessDate: "2026-11-03" });
  const { card } = await cards.sellCard({ customerId, serviceId, businessDate: "2026-12-01",
    purchasedSessions: 10, salePrice: 1250000 });
  await cards.useCard({ cardId: card.id, sessionsUsed: 1, businessDate });
  for (const id of [customerId, other, null]) await createIncome({ customerId: id, businessDate, items: [{serviceId}] });
  await createExpense({ categoryId: expenseCategories[0].id, amount: 300000, businessDate });
  window.beforeFile = await (await import("/js/services/backup.js")).createBackup();
}

async function run(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date("2026-12-16T02:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(seed);
  const nav = key => page.click("nav [data-route=" + key + "]");
  const reports = () => page.click(".header-actions [data-route=reports]");
  const settings = () => page.click(".header-actions [data-route=more]");
  const back = () => page.click("#context-bar button");
  const accept = () => page.once("dialog", d => d.accept());
  const dismiss = () => page.once("dialog", d => d.dismiss());
  const main = page.locator("main");
  const click = name => main.getByRole("button", { name, exact: true }).click();
  const title = async text => {
    assert.equal(await page.locator("[data-workspace-back]").count(), Number(!!text));
    assert.equal(await page.locator(".header-actions").isVisible(), !text);
    assert.equal(await page.locator("header .brand").isVisible(), !text);
    assert.equal(await page.locator("#header-date").isVisible(), !text);
    if (text) {
      assert.equal(await page.innerText("#context-bar h2"), text);
      assert.equal(await page.getAttribute("#context-bar button", "aria-label"), "Quay lại");
    }
  };
  async function shot(name) {
    for (const width of [320, 375, 430, 768, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.evaluate(() => {
        const doc = document.documentElement;
        for (const mode of ["dark", "light"]) {
          doc.dataset.mode = mode;
          if (doc.scrollWidth > innerWidth || document.querySelector("header").offsetHeight !== 48) throw Error("Overflow " + innerWidth);
          for (const b of document.querySelectorAll("header button, .health button, .rp-filter button, .customer-search button, .ledger-kpi")) {
            if (b.offsetWidth && (b.offsetWidth < 44 || b.offsetHeight < 44)) throw Error("Touch " + b.outerHTML);
          }
        }
      });
    }
    if (name && process.env.SHOTS_098) {
      await page.locator(".toast").last().waitFor({state:"hidden"});
      await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
      await page.screenshot({ path: "docs/v098/" + name + ".png" });
    }
  }
  const original = await snapshot(page);
  const preference = "hombeauty.reports.v1";
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({
    type: "week", tab: 1, date: "2026-11-15", start: "2026-11-15", end: "2026-11-15"
  })), preference);
  await reports();
  assert.equal(await page.inputValue("[name=period]"), "month");
  assert.equal(await main.locator("[data-tab][aria-pressed=true]").innerText(), "Tài chính");
  await page.selectOption("[name=period]", "day");
  await page.fill("[name=date]", "2026-12-03");
  await click("Dịch vụ");
  await reports();
  await reports();
  assert.equal(await page.inputValue("[name=period]"), "day");
  assert.equal(await page.inputValue("[name=date]"), "2026-12-03");
  assert.equal(await main.locator("[data-tab][aria-pressed=true]").innerText(), "Dịch vụ");
  await click("Tài chính");
  await page.selectOption("[name=period]", "month");
  await click("Hiện tại");
  await reports();
  for (const [route, ready] of [["customers", ".list-item"], ["appointments", ".agenda-stats"], ["cards", ".service-card"]]) {
    await nav(route);
    await main.locator(ready).first().waitFor();
    await title("");
    if (route === "customers") {
      assert.equal(await page.innerText(".customer-search p"), "2 KH");
      const search = main.getByLabel(/Tìm khách hàng/);
      await search.fill("S102");
      await main.getByText("1 KH").waitFor();
      await search.fill("");
      await main.getByText("2 KH").waitFor();
      await click("Bộ lọc");
      const order = main.getByLabel("Sắp xếp");
      const metrics = main.locator(".customer-metric");
      assert.equal(await order.inputValue(),"recent");
      await order.selectOption("spent");
      await metrics.first().waitFor();
      // Refunded service nets to zero, package sale counts once, redemption is a visit.
      assert.deepEqual(await metrics.allInnerTexts(), ["1.400.000 ₫","150.000 ₫"]);
      await order.selectOption("visits");
      await metrics.filter({hasText:"3 lượt"}).waitFor();
      assert.deepEqual(await metrics.allInnerTexts(), ["3 lượt","1 lượt"]);
      await search.fill("S102");
      await main.getByText("1 KH").waitFor();
      assert.deepEqual(await metrics.allInnerTexts(), ["1 lượt"]);
      await search.fill("");
      await main.getByText("2 KH").waitFor();
      await main.getByLabel("Còn gói").check();
      await main.getByText("1 KH").waitFor();
      assert.deepEqual(await metrics.allInnerTexts(), ["3 lượt"]);
      await click("Xóa lọc");
      await order.selectOption("name");
      await main.getByText("2 KH").waitFor();
      assert.equal(await metrics.count(),0);
      await click("Xóa lọc");
      await click("Bộ lọc");
    }
    await shot(route);
  }
  await click("+ Bán gói");
  await main.locator("form").waitFor();
  await title("Bán gói");
  await shot("sale");
  // Keep testing saved navigation state when a route is requested programmatically.
  await page.locator(".header-actions [data-route=more]").dispatchEvent("click");
  await main.locator("[data-route=backup]").click();
  await page.locator(".header-actions [data-route=reports]").dispatchEvent("click");
  await title("");
  await reports();
  await title("Sao lưu dữ liệu");
  await page.goBack();
  await title("");
  await settings();
  await title("Bán gói");
  await back();
  await nav("calendar");
  await page.click(".ledger-kpi");
  await main.locator(".rp-kpi").waitFor();
  await title("KPI");
  await shot("kpi-empty");
  assert.deepEqual(await snapshot(page), original);
  await click("Đặt mục tiêu");
  await page.locator(".header-actions [data-route=reports]").dispatchEvent("click");
  await reports();
  await main.locator(".rp-kpi form").waitFor();
  await page.fill(".rp-kpi input", "18000000");
  await title("Đặt mục tiêu KPI");
  await click("Lưu");
  await main.getByText("Sửa mục tiêu").waitFor();
  await shot("kpi");
  await back();
  assert.equal(await page.innerText(".ledger-kpi strong"), "9,4%");
  await reports();
  await main.locator(".health-link").waitFor();
  await shot("reports");
  const before = await snapshot(page);
  await page.context().setOffline(true);
  await page.selectOption("[name=period]", "day");
  await page.fill("[name=date]", "2025-01-01");
  assert.match(await page.innerText(".health-link"), /Tháng 12\/2026/);
  assert.doesNotMatch(await page.innerText(".health-link"), /thiết lập|%/);
  await page.click(".health-link");
  await main.locator(".projection").waitFor();
  await title("Sức khỏe kinh doanh");
  await shot("health-empty");
  assert.match(await main.innerText(), /1\.700\.000[\s\S]*300\.000[\s\S]*1\.400\.000[\s\S]*112\.500[\s\S]*1\/2 · 50,0%/);
  await click("Cẩm nang");
  await title("Cẩm nang");
  await main.locator("summary").nth(4).click();
  await shot("guide");
  await page.locator(".header-actions [data-route=more]").dispatchEvent("click");
  await settings();
  await title("Cẩm nang");
  assert.equal(await main.locator("details").nth(4).evaluate(topic => topic.open), true);
  await page.goBack();
  await click("Thiết lập kinh doanh");
  await main.locator(".plan-editor").waitFor();
  await shot();
  const rate = main.getByLabel(/Chi biến đổi/);
  await rate.fill("15");
  dismiss();
  await page.goBack();
  await page.waitForFunction(() => history.state?.depth === 3);
  dismiss();
  await nav("calendar");
  assert.equal(await rate.inputValue(), "15");
  assert.deepEqual(await snapshot(page), before);
  await main.getByLabel("Khoản chi").fill("Thuê TEST");
  await main.locator(".plan-cost [data-money]").fill("8000000");
  await main.getByLabel(/Công chủ/).fill("7000000");
  await main.getByLabel(/Doanh thu dự kiến/).fill("100000");
  await click("Lưu");
  const projection = main.locator(".projection");
  assert.match(await projection.innerText(), /9\.411\.765[\s\S]*95[\s\S]*17\.647\.059[\s\S]*177[\s\S]*85%/);
  await shot("health");
  const after = await snapshot(page);
  for (const key of Object.keys(before)) if (!["localState","settings"].includes(key)) assert.deepEqual(after[key], before[key]);
  await back();
  assert.equal(await page.inputValue("[name=date]"), "2025-01-01");
  await page.selectOption("[name=period]", "month");
  await click("Hiện tại");
  assert.match(await page.innerText(".health-link"), /18,1%/);
  await page.click(".health-link");
  await click("Tháng sau");
  await main.getByText("Tháng chưa diễn ra").waitFor();
  await click("Thiết lập kinh doanh");
  await title("Thiết lập kinh doanh");
  assert.equal(await rate.inputValue(), "15");
  assert.doesNotMatch(await main.innerText(), /Dùng dự toán tháng trước|Tháng 01\/2027/);
  assert.deepEqual(await snapshot(page), after);
  await rate.fill("0");
  accept();
  await click("Lưu");
  assert.match(await projection.innerText(), /8\.000\.000/);
  assert.equal(await projection.locator("progress").count(), 0);
  await click("Thiết lập kinh doanh");
  await rate.fill("12,35");
  accept();
  await click("Lưu");
  await main.getByText("12,35%").waitFor();
  await click("Tháng trước");
  await main.getByText("12,35%").waitFor();
  await click("Thiết lập kinh doanh");
  accept();
  await click("Xóa thiết lập");
  await main.getByText("Chưa thiết lập").waitFor();
  const checked = await page.evaluate(async () => {
    const { savePlan, planState } = await import("/js/services/plans.js");
    const { createBackup } = await import("/js/services/backup.js");
    const { openDB, updateRecord, deleteRecord } = await import("/js/db.js");
    const deleted = await planState();
    if (deleted.row || !deleted.revision) throw Error("Missing delete revision");
    // Simulate the settings store left by 0.9.8.1, with an older month edited last.
    const tx = (await openDB()).transaction("settings", "readwrite");
    const store = tx.objectStore("settings");
    store.delete("businessSettings");
    const legacy = ["2026-12", "2026-11"].map((month, i) => ({
      key: "businessPlan:" + month, revision: crypto.randomUUID(), updatedAt: new Date(1000 + i).toISOString(),
      value: { version: 1, month, fixed: [{ id: crypto.randomUUID(), label: "Thuê TEST", amount: 8000000 }],
        rate: i ? 1500 : 0, owner: 7000000, average: 100000 }
    }));
    legacy.forEach(row => store.put(row));
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    const { row, revision } = await planState();
    const plan = row.value;
    if (plan.rate !== 1500 || "month" in plan) throw Error("Migration");
    await savePlan(null, revision);
    const cleared = await planState();
    if (cleared.row) throw Error("Legacy plan resurfaced");
    const writes = await Promise.allSettled([savePlan(plan, cleared.revision), savePlan(plan, cleared.revision)]);
    if (writes.filter(r => r.status === "fulfilled").length !== 1) throw Error("Race");
    for (const op of [() => updateRecord("settings", row), () => deleteRecord("settings", row.key),
      () => savePlan(null, revision), () => savePlan(plan, null)]) {
      let rejected = false;
      try { await op(); } catch { rejected = true; }
      if (!rejected) throw Error("Bypass");
    }
    window.full = await createBackup();
    const data = JSON.parse(await full.text()).data;
    for (const old of legacy) {
      if (!data.settings.some(item => JSON.stringify(item) === JSON.stringify(old))) throw Error("Lost legacy data");
    }
    return data;
  });
  await click("Tháng trước");
  assert.match(await projection.innerText(), /-1,6%/);
  assert.equal(await projection.locator("progress").getAttribute("value"), "0");
  assert.match(await main.innerText(), /-150\.000/);
  assert.doesNotMatch(await main.innerText(), /Lãi thực tế|Infinity|NaN/);
  const restore = async file => page.evaluate(async name => {
    const { prepareRestore, createRecoveryBackup } = await import("/js/services/restore.js");
    const { readBackupData } = await import("/js/services/backup.js");
    await (await prepareRestore(window[name])).apply();
    return [await readBackupData(), JSON.parse(await (await createRecoveryBackup()).text()).data];
  }, file);
  const full = await page.evaluate(async () => full.text());
  const [old, recovery] = await restore("beforeFile");
  assert.deepEqual(recovery, checked);
  assert.deepEqual(old, JSON.parse(await page.evaluate(() => beforeFile.text())).data);
  await page.reload();
  await page.locator(".ledger-kpi").waitFor();
  await page.evaluate(text => window.full = new File([text], "plans.json"), full);
  assert.deepEqual(await restore("full"), [checked, old]);
  await page.reload();
  await page.locator(".ledger-kpi").waitFor();
  const stores = await snapshot(page);
  await nav("personal");
  await click("Dòng tiền");
  await click("Thiết lập quỹ chung");
  await page.getByLabel("Số dư chung thực tế").fill("8200000");
  await click("Lưu");
  await click("Chi tiêu");
  await click("Thiết lập ví");
  await main.locator("summary").filter({hasText:"Khoản cần thanh toán"}).click();
  await click("Đặt hạn · Thuê TEST");
  await page.getByLabel("Ngày đến hạn").fill("2026-12-20");
  await page.getByLabel("Lặp hàng tháng").uncheck();
  await click("Lưu");
  await main.locator(".wallet-settings").waitFor();
  assert.equal(await main.getByText("Đặt hạn · Thuê TEST").count(),0);
  await back();
  const amount = main.locator(".fund-hero > strong");
  assert.match(await amount.innerText(),/^200\.000/);
  await main.locator(".wallet-obligations summary").first().click();
  await main.locator(".pay-item").click();
  await main.getByLabel("Giao dịch cửa hàng").selectOption({index:1});
  await click("Lưu");
  assert.match(await amount.innerText(),/^500\.000/);
  await click("Dòng tiền");
  assert.match(await main.locator(".fund-hero").innerText(),/8\.200\.000/);
  await click("Chi tiêu");
  await click("Ghi chi");
  await main.locator(".wallet-entry [data-money]").fill("600000");
  await main.getByText(/Thiếu tiền cần giữ/).waitFor();
  dismiss();
  await click("Lưu");
  assert.equal(await main.locator(".wallet-entry [data-money]").inputValue(),"600.000");
  accept();
  await back();
  assert.match(await amount.innerText(),/^500\.000/);
  const entries = await snapshot(page);
  for (const key of Object.keys(stores)) if (!["localState","settings"].includes(key)) assert.deepEqual(entries[key],stores[key]);
  await page.evaluate(async () => {
    const {createBackup} = await import("/js/services/backup.js");
    const {prepareRestore} = await import("/js/services/restore.js");
    const {loadPersonal,savePersonal} = await import("/js/services/personal.js");
    const file = await createBackup();
    const row = await loadPersonal();
    await savePersonal(row,{...row.value,links:[]});
    await (await prepareRestore(file)).apply();
    if ((await loadPersonal()).value.links.length !== 1) throw Error("Missing shop link");
  });
  assert.deepEqual(errors, []);
  console.log("Health TEST: shared settings, cutoffs, cards, refunds, distinct profiles, drafts, race, snapshots and offline restore OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser, page;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    page = await testPage(browser, { isMobile:true, hasTouch:true, viewport:{ width:390, height:844 } });
    await run(page);
  } catch (e) {
    console.error(e, await page?.locator("body").innerText());
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
