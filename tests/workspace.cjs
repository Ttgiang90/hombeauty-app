const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");

const server = testServer("HomBeautyWorkspaceTEST");
const sizes = [
  // width, height, top and bottom insets in CSS px
  [320, 568, 20, 0], [375, 667, 20, 0], [375, 812, 44, 34],
  [390, 844, 47, 34], [430, 932, 59, 34], [768, 1024, 24, 20], [1024, 768, 24, 20]
];

async function seed() {
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { createIncome, createExpense } = await import("/js/services/finance.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { saveMonthlyGoal } = await import("/js/services/reports.js");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { cards } = await import("/js/services/cards.js");
  const { serviceGroups, expenseCategories } = await getCatalog();
  const { id: customerId } = await saveCustomer({ name: "Nguyễn Đào TEST", phone: "0912345678" });
  const groupId = serviceGroups[0].id;
  const { id: serviceId } = await saveCatalogItem("services", { name: "Gội TEST", groupId, defaultPrice: 1256789 });
  await saveCatalogItem("serviceVariants", { name: "Dài", serviceId, defaultPrice: 125500 });
  await saveCatalogItem("services", { name: "Khác TEST", groupId: serviceGroups[1].id, defaultPrice: 12345 });
  await cards.sellCard({ customerId, serviceId, businessDate: "2026-09-01", purchasedSessions: 3,
    bonusSessions: 0, salePrice: 250000, receivedAmount: 250000 });
  const { transaction } = await createIncome({businessDate: "2026-10-30", items: [{serviceId}]});
  const { refunds } = await maintenance.getRecord("income", transaction.id);
  await maintenance.saveRefund(transaction.id, {
    version: refunds.version, businessDate: "2026-11-18", receivedAmount: 12345
  });
  for (const n of ["01", "03", "10", "17", "24", "30"]) {
    const businessDate = "2026-11-" + n;
    await createIncome({businessDate, items: [{serviceId}]});
    await createExpense({businessDate, amount: 125500, categoryId: expenseCategories[0].id});
  }
  await saveMonthlyGoal("2026-11", 10000000);
  return groupId;
}

async function run(browser) {
  const page = await testPage(browser, {isMobile: true, hasTouch: true, locale: "vi-VN"});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const main = page.locator("main");
  const nav = key => page.click("nav [data-route=" + key + "]");
  const quick = key => page.click("[data-quick-finance=" + key + "]");
  const active = async key => assert.deepEqual(await page.locator("nav [aria-current=page]")
    .evaluateAll(nodes => nodes.map(n => n.dataset.route)), [key]);
  const click = text => main.getByText(text, {exact: true}).click();
  const date = main.getByLabel("Ngày giao dịch");
  const back = () => click("‹ Quay lại");
  const setSize = async ([width, height, top, bottom]) => {
    await page.setViewportSize({width, height});
    await page.evaluate(([top, bottom]) => {
      const style = document.documentElement.style;
      style.setProperty("--safe-top", top + "px");
      style.setProperty("--safe-bottom", bottom + "px");
    }, [top, bottom]);
  };

  // November 2026 starts on Sunday. Business date is in Vietnam even on a UTC host.
  await page.clock.setFixedTime(new Date("2026-11-17T18:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  const group = await page.evaluate(seed);
  await page.reload();
  await page.waitForSelector(".today-net");
  assert.deepEqual(await page.locator("nav button").allTextContents().then(rows => rows.map(s => s.trim())),
    ["Gói", "Khách hàng", "Thu chi", "Lịch hẹn", "Báo cáo"]);
  await active("calendar");
  assert.equal(await page.innerText("#header-date"), "18/11/2026");
  assert.equal(await page.innerText(".selected .calendar-day-income"), "-12,3K");
  assert.match(await page.innerText(".today-net"), /-12\.345/);
  assert.equal(await page.innerText(".ledger-kpi strong"), "50,1%");
  assert.match(await page.innerText(".summary-grid .summary-income"), /7\.528\.389/);
  for (const mode of ["light", "dark"]) {
    await page.evaluate(mode => document.documentElement.dataset.mode = mode, mode);
    for (const size of sizes) {
      await setSize(size);
      const measure = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        return {
          gap: rect("#ledger-actions").top - rect(".calendar-card").bottom,
          rows: new Set([...document.querySelectorAll(".calendar-day")].map(n => n.offsetTop)).size,
          small: [...document.querySelectorAll("button")].filter(n =>
            n.offsetWidth && (n.offsetWidth < 44 || n.offsetHeight < 44)).map(n => n.className),
          width: document.documentElement.scrollWidth, scrollY,
          dock: rect("nav").top - rect("#ledger-actions").bottom,
          columns: rect(".daily-section").left >= rect(".calendar-card").right
        };
      });
      console.log(mode, size.join("/"), "calendar clearance", measure.gap);
      assert.equal(measure.rows, 6);
      assert.equal(measure.scrollY, 0);
      assert.equal(measure.width, size[0]);
      assert.deepEqual(measure.small, []);
      assert.equal(measure.dock, 0);
      assert.equal(measure.columns, size[0] >= 760);
      assert.ok(measure.gap >= 0, "Calendar covered at " + size.join("/"));
    }
  }
  await setSize(sizes[3]);
  await page.click('[data-month="-1"]');
  await page.click('[data-date="2026-10-12"]');
  assert.match(await page.innerText(".today-net"), /-12\.345/);
  assert.equal(await page.locator(".ledger-kpi").count(), 0);
  await quick("expense");
  assert.equal(await date.inputValue(), "2026-10-12");
  assert.deepEqual(await main.locator(".finance-entry .form-label").allTextContents(),
    ["Số tiền chi (đ)", "Danh mục chi phí", "Ghi chú", "Ngày giao dịch"]);
  await main.locator("textarea").fill("nháp");
  // Simulate iOS keeping the layout viewport full-height and panning the visible viewport.
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {height:{value:490, configurable:true}, offsetTop:{value:25, configurable:true}});
    visualViewport.dispatchEvent(new Event("resize"));
  });
  assert.equal(await main.locator(".action-dock").evaluate(n => n.getBoundingClientRect().bottom), 515);
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  page.once("dialog", d => d.dismiss());
  await page.goBack();
  await page.waitForFunction(() => history.state?.workspace);
  assert.equal(await main.locator("textarea").inputValue(), "nháp");
  page.once("dialog", d => d.accept());
  await page.goBack();
  await page.waitForSelector('.selected[data-date="2026-10-12"]');
  await quick("income");
  assert.equal(await date.inputValue(), "2026-10-12");
  for (const size of sizes) {
    await setSize(size);
    assert.ok(await main.evaluate(n => {
      const dock = n.querySelector(".action-dock").getBoundingClientRect();
      return document.documentElement.scrollWidth === innerWidth &&
        dock.bottom === document.querySelector("nav").getBoundingClientRect().top &&
        [...n.querySelectorAll("button, input, select")].every(b => !b.offsetWidth ||
          (b.offsetHeight >= 44 && b.offsetWidth >= 44));
    }), "Income form " + size.join("/"));
  }
  await setSize(sizes[3]);
  const search = main.getByLabel("Tìm khách hàng");
  for (const key of ["Đào", "dao", "uyễn", "912345"]) {
    await search.fill(key);
    await main.getByText("Nguyễn Đào TEST", {exact:true}).waitFor();
  }
  await click("Nguyễn Đào TEST");
  await date.fill("2026-10-13");
  page.once("dialog", d => d.accept());
  await click("Bán gói");
  await active("calendar");
  assert.equal(await main.getByLabel("Ngày bán").inputValue(), "2026-10-13");
  await main.getByText("Nguyễn Đào TEST", {exact:true}).waitFor();
  await back();
  assert.equal(await date.inputValue(), "2026-10-13");
  await click("Sử dụng gói");
  await main.getByText(/Còn 3 lượt/).click();
  await main.locator(".card-use").waitFor();
  await active("calendar");
  assert.equal(await main.locator("input[type=date]").inputValue(), "2026-10-13");
  await back();
  await main.getByLabel("Nhóm dịch vụ").selectOption(group);
  assert.equal(await main.getByText("Khác TEST", {exact:true}).count(), 0);
  await main.getByLabel("Tìm dịch vụ").fill("dai");
  await click("Gội TEST · Dài");
  await click("+ Chọn thêm dịch vụ");
  await click("Gội TEST");
  assert.equal(await main.getByLabel("Thực thu (đ)").inputValue(), "1.382.289");
  await click("Lưu khoản thu");
  await page.waitForSelector('.selected[data-date="2026-10-13"]');
  await quick("income");
  await search.fill("dao");
  await click("Nguyễn Đào TEST");
  await click("Sử dụng gói");
  page.once("dialog", d => d.accept());
  await main.getByText(/Còn 3 lượt/).click();
  await click("Xác nhận sử dụng");
  await page.waitForSelector('.selected[data-date="2026-10-13"]');
  assert.equal((await snapshot(page)).cardUsages.length, 1);
  await nav("appointments");
  await active("appointments");
  await click("Đặt lịch");
  await back();
  await main.locator(".appointment-week").waitFor();

  await nav("cards");
  await active("cards");
  await main.getByLabel("Tìm gói").fill("091234");
  await main.locator(".service-card").click();
  await active("cards");
  await main.locator(".action-dock").waitFor();
  await page.goBack();
  assert.equal(await main.getByLabel("Tìm gói").inputValue(), "091234");
  await nav("reports");
  await active("reports");
  const points = await main.locator(".cumulative polyline").getAttribute("points");
  assert.equal(points.split(" ").length, 19);
  assert.equal(Number(points.split(" ").at(-1).split(",")[0]), 180);
  assert.doesNotMatch(await main.locator(".rp-kpi").innerText(), /Doanh thu sau hoàn tiền/);
  await main.locator("[data-tab='1']").click();
  await main.locator(".rp-services").waitFor();
  await page.click("header [data-route=more]");
  for (const route of ["service-catalog", "expense-catalog", "backup", "restore", "csv", "trash", "add", "settings", "goals"]) {
    await main.locator("[data-route=" + route + "]").click();
    if (route === "goals") {
      await main.locator(".rp-kpi > button").click();
      await main.locator(".rp-kpi form input").fill("777");
      page.once("dialog", dialog => dialog.dismiss());
      await page.goBack();
      await main.locator(".rp-kpi form").waitFor();
      page.once("dialog", dialog => dialog.accept());
    }
    await main.locator("[data-workspace-back], [data-route=more][aria-label]").first().click();
    await main.locator(".preferences").waitFor();
  }
  await page.goBack();
  await main.locator(".rp-services").waitFor();
  await active("reports");
  const settings = async () => { await page.click("header [data-route=more]"); await page.click("main [data-route=settings]"); };
  await settings();
  const baseline = await snapshot(page);
  const name = "TEST <img src=x>" + "Đ".repeat(64);
  await page.fill("#display-name", name);
  await page.selectOption("#display-font", "serif");
  await page.uncheck("#show-logo");
  await setSize(sizes[0]);
  assert.equal(await page.innerText("header .brand-name"), name);
  assert.equal(await page.innerText(".identity .brand-name"), name);
  assert.equal(await page.locator(".brand img").count(), 0);
  assert.equal(await page.locator("header").evaluate(n => n.offsetHeight), 68);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.equal(await page.title(), "Hôm Beauty");
  await page.reload();
  await page.waitForSelector('header .no-logo [data-font=serif]');
  assert.equal(await page.innerText("header .brand-name"), name);
  await settings();
  await page.uncheck("#show-name");
  assert.equal(await page.locator("header .brand-name").isVisible(), false);
  const gear = await page.locator("header [data-route=more]").boundingBox();
  assert.ok(gear.width >= 44 && gear.height >= 44 && gear.x + gear.width <= 320);
  await click("Khôi phục mặc định");
  assert.equal(await page.innerText("header .brand-name"), "Hôm Beauty");
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error("TEST"); }; });
  await page.selectOption("#display-font", "bold");
  await page.waitForSelector('header [data-font=bold]');
  await main.getByText(/Không thể lưu nhận diện/).waitFor();
  assert.deepEqual(await snapshot(page), baseline);
  await page.addInitScript(() => { Storage.prototype.getItem = () => { throw Error("TEST"); }; });
  await page.reload();
  await page.waitForSelector(".month-summary");
  assert.equal(await page.innerText("header .brand-name"), "Hôm Beauty");
  // Stress cases may scroll. Preserve every digit and keep the warnings reachable.
  await page.evaluate(async () => {
    const { createExpense } = await import("/js/services/finance.js");
    const { expenseCategories } = await (await import("/js/services/catalog.js")).getCatalog();
    await createExpense({businessDate: "2026-11-18", amount: Number.MAX_SAFE_INTEGER,
      categoryId: expenseCategories[0].id});
  });
  await nav("calendar");
  await page.waitForSelector(".selected .calendar-day-expense");
  assert.match(await page.innerText(".daily-section"), /9\.007\.199\.254\.740\.991/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.context().setOffline(true);
  await page.waitForSelector("#connection-status");
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("data-warning", {detail:"TEST cảnh báo"}));
    document.getElementById("update-banner").hidden = false;
    window.scrollTo(0, document.body.scrollHeight);
  });
  assert.ok(await page.evaluate(() => {
    const boxes = ["header", "#connection-status", "#data-warning", "#update-banner", "#ledger-actions"]
      .map(key => document.querySelector(key).getBoundingClientRect());
    return boxes.every((b,i) => b.height > 0 && (!i || b.top >= boxes[i-1].bottom));
  }));
  await page.reload();
  await page.waitForSelector(".today-net");
  await page.evaluate(async () => {
    const { getActiveCatalog, setCatalogItemActive } = await import("/js/services/catalog.js");
    const catalog = await getActiveCatalog();
    for (const store of ["services", "expenseCategories"]) {
      for (const row of catalog[store]) await setCatalogItemActive(store, row.id, false, row.updatedAt);
    }
  });
  await page.click('[data-date="2026-11-08"]');
  for (const kind of ["income", "expense"]) {
    await quick(kind);
    if (kind === "income") {
      await search.fill("dao");
      await click("Nguyễn Đào TEST");
      page.once("dialog", d => d.accept());
    }
    await click("Thiết lập danh mục " + (kind === "income" ? "dịch vụ" : "chi phí"));
    await main.locator(".screen-heading h2").filter({hasText: "Danh mục"}).waitFor();
    await active("calendar");
    await back();
    assert.equal(await date.inputValue(), "2026-11-08");
    if (kind === "income") await main.getByText("Nguyễn Đào TEST", {exact:true}).waitFor();
    await back();
  }
  assert.deepEqual(errors, []);
  console.log("Workspace navigation, date, card context, draft, keyboard and identity OK");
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
