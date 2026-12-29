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
  await saveMonthlyGoal("2025-12", 1000000);
  return groupId;
}

async function checkMenu(page) {
  const main = page.locator("main");
  const menu = main.locator(".preferences");
  assert.doesNotMatch(await menu.innerText(), /Thao tác nhanh|Tiện ích|Mục tiêu/);
  assert.equal(await menu.locator("[data-route=add], [data-route=goals]").count(), 0);
  const about = menu.locator(".app-version");
  assert.deepEqual(await about.locator("strong, span:not(.brand), small").allTextContents(),
    ["Trợ lý quản lý salon cá nhân", "S1.01 · Vinhomes Ocean Park", "Phát triển bởi Giang Truong", "Phiên bản V0.9.21-dev"]);
  assert.doesNotMatch(await about.innerText(), /Hôm Beauty/);
  assert.match(await about.locator(".brand").evaluate(n => getComputedStyle(n, "::before").maskImage), /hom-beauty.png/);

  const [menuIndex, menuLength] = await page.evaluate(() => {
    window.trace = [];
    for (const name of ["back", "forward", "go", "pushState"]) {
      const method = history[name];
      history[name] = function (...args) {
        trace.push(name === "go" ? "go:" + args[0] : name);
        return method.apply(this, args);
      };
    }
    return [navigation.currentEntry.index, history.length];
  });
  const initial = await snapshot(page);
  for (const browserBack of [false, true]) {
    for (const route of ["service-catalog", "expense-catalog", "settings", "backup", "csv", "restore", "trash"]) {
      await menu.locator("[data-backup-status]:not(:empty)").waitFor();
      // Same starting offset for every route, without Playwright scrolling to the button.
      await menu.locator("[data-route=" + route + "]").evaluate(button => {
        trace.length = 0;
        scrollTo(0, 165);
        button.click();
      });
      const back = page.locator("header [data-workspace-back]");
      await back.waitFor();
      if (route === "service-catalog") await main.locator(".catalog-row").first().waitFor();
      if (route === "expense-catalog") await main.getByText("Sửa", {exact:true}).first().waitFor();
      assert.deepEqual(await page.evaluate(() => [history.state, navigation.currentEntry.index]),
        [{workspace: true, depth: 3}, menuIndex + 1], route);
      if (browserBack) await page.goBack();
      else await back.click();
      await menu.waitFor();
      await page.waitForFunction(() => history.state?.depth === 2);
      const result = await page.evaluate(() => {
        const y = scrollY;
        scrollBy(0, 35);
        return [y, scrollY, document.getElementById("app").inert, navigation.currentEntry.index, history.length, trace];
      });
      assert.deepEqual(result, [165, 200, false, menuIndex, menuLength + 1,
        browserBack ? ["pushState", "pop:2"] : ["pushState", "go:-1", "pop:2"]], route);

      if (browserBack) await page.goBack();
      else await page.click("header [data-route=more].active");
      await main.locator(".rp-services").waitFor();
      await page.waitForFunction(() => history.state?.depth === 1);
      assert.deepEqual(await page.evaluate(() => [navigation.currentEntry.index, trace]),
        [menuIndex - 1, [...result.at(-1), ...(browserBack ? [] : ["go:-1"]), "pop:1"]], route);
      await page.tap("header [data-route=more]");
    }
  }
  // Leave before the first catalog read resolves. Late results must not replace the menu.
  await page.evaluate(() => {
    scrollTo(0, 200);
    trace.length = 0;
    for (let i = 0; i < 8; i++) {
      document.querySelector("main [data-route=service-catalog]").click();
      document.querySelector("header [data-workspace-back]").click();
    }
  });
  await menu.locator("[data-backup-status]:not(:empty)").waitFor();
  await page.waitForFunction(() => history.state?.depth === 2);
  assert.deepEqual(await page.evaluate(() => [history.length, trace, scrollY]),
    [menuLength + 1, ["pushState", "go:-1", "pop:2"], 200]);
  // A single traversal skipping the menu still delegates just one level.
  await page.tap("main [data-route=backup]");
  await page.evaluate(() => { trace.length = 0; history.go(-2); });
  await menu.waitFor();
  await page.waitForFunction(() => history.state?.depth === 2);
  assert.deepEqual(await page.evaluate(() => trace), ["go:-2", "pop:1", "go:1", "pop:2"]);
  // A stale forward entry must not replay a discarded form or trigger Back.
  await page.goForward();
  await page.waitForFunction(() => history.state?.depth === 2);
  assert.ok(await menu.isVisible());

  for (const route of ["service-catalog", "expense-catalog"]) {
    await page.tap("main [data-route=" + route + "]");
    await main.getByText(route === "service-catalog" ? "+ Thêm nhóm dịch vụ" : "Sửa", {exact: true}).first().click();
    const depth = route === "service-catalog" ? 4 : 3;
    const name = main.locator("form input[name=name]");
    await name.fill("TEST draft");
    page.once("dialog", dialog => dialog.dismiss());
    await page.locator("header [data-workspace-back]").click();
    assert.equal(await name.inputValue(), "TEST draft");
    assert.equal(await page.evaluate(() => history.state.depth), depth);
    await page.evaluate(() => { trace.length = 0; });
    page.once("dialog", dialog => dialog.dismiss());
    await page.goBack();
    await page.waitForFunction(d => history.state?.depth === d, depth);
    assert.equal(await name.inputValue(), "TEST draft");
    assert.deepEqual(await page.evaluate(() => trace), ["pop:" + (depth - 1), "go:1", "pop:" + depth]);
    page.once("dialog", dialog => dialog.accept());
    await page.evaluate(() => history.back());
    if (route === "service-catalog") {
      await main.locator(".catalog-row").first().waitFor();
      await page.goBack();
    }
    await menu.waitFor();
    assert.equal(await page.evaluate(() => history.state.depth), 2);
  }
  assert.deepEqual(await snapshot(page), initial);
  console.log("Settings: all seven routes, Back button and popstate, scroll, rapid returns and unchanged data OK");
}

async function run(browser) {
  const page = await testPage(browser, {isMobile: true, hasTouch: true, locale: "vi-VN"});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const main = page.locator("main");
  const nav = key => page.click("nav [data-route=" + key + "]");
  const quick = key => page.click("[data-quick-finance=" + key + "]");
  const active = async key => assert.deepEqual(await page.locator("nav [aria-current=page], header [aria-current=page]")
    .evaluateAll(nodes => nodes.map(n => n.dataset.route)), [key]);
  const click = text => main.getByText(text, {exact: true}).click();
  const date = main.getByLabel("Ngày giao dịch");
  const back = () => page.click("header [data-workspace-back]");
  const setSize = async ([width, height, top, bottom]) => {
    await page.setViewportSize({width, height});
    await page.evaluate(([top, bottom]) => {
      const style = document.documentElement.style;
      style.setProperty("--safe-top", top + "px");
      style.setProperty("--safe-bottom", bottom + "px");
    }, [top, bottom]);
  };

  // November 2026 starts on Sunday. Business date is in Vietnam even on a UTC host.
  // Observe the destination before the app responds to a traversal.
  await page.addInitScript(() => {
    addEventListener("popstate", e => window.trace?.push("pop:" + (e.state?.depth ?? 0)));
  });
  await page.clock.setFixedTime(new Date("2026-11-17T18:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  const group = await page.evaluate(seed);
  await page.reload();
  await page.waitForSelector(".today-net");
  assert.deepEqual(await page.locator("nav button").evaluateAll(nodes => nodes.map(n => n.ariaLabel)),
    ["Trợ lý", "Lịch hẹn", "Thu chi", "Ví cá nhân", "Khách hàng", "Gói"]);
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
  await page.click(".ledger-kpi");
  await active("calendar");
  assert.equal(await page.inputValue("[name=kpiMonth]"), "2026-11");
  await main.locator(".rp-kpi").waitFor();
  // Preserve a business boundary below the two Settings entries.
  // Exercise nested resume independently of the hidden root shortcuts.
  assert.equal(await page.locator(".header-actions").isVisible(), false);
  await page.locator("header [data-route=more]").dispatchEvent("click");
  await page.tap("main [data-route=settings]");
  assert.deepEqual(await page.evaluate(() => history.state), {workspace:true, depth:3});
  await page.goBack();
  await main.locator(".preferences").waitFor();
  await page.goBack();
  await main.locator(".rp-kpi").waitFor();
  assert.equal(await page.evaluate(() => history.state.depth), 1);
  assert.equal(await page.inputValue("[name=kpiMonth]"), "2026-11");
  await page.goBack();
  await page.waitForSelector('.selected[data-date="2026-11-18"]');
  for (let i = 0; i < 11; i++) await page.click('[data-month="-1"]');
  await page.click('[data-date="2025-12-23"]');
  await page.click(".ledger-kpi");
  assert.equal(await main.locator(".rp-kpi h3").innerText(), "KPI tháng 12/2025");
  assert.equal(await main.locator("[data-type]").count(), 0);
  await page.click("[data-action=next]");
  assert.equal(await page.inputValue("[name=kpiMonth]"), "2026-01");
  await page.click("[data-action=back]");
  await page.locator("header [data-route=reports]").dispatchEvent("click");
  await page.selectOption("[name=period]", "week");
  await page.click("[data-action=compare]");
  await page.click("header [data-route=more]");
  await page.click("header [data-route=more]");
  assert.equal(await page.inputValue("[name=period]"), "week");
  await main.locator("[data-action=compare][aria-pressed=true]").waitFor();
  await page.click("header [data-route=reports]");
  assert.equal(await page.inputValue("[name=kpiMonth]"), "2025-12");
  await page.click("[data-action=now]");
  assert.equal(await page.inputValue("[name=kpiMonth]"), "2026-11");
  await back();
  await page.waitForSelector('.selected[data-date="2025-12-23"]');
  await page.waitForFunction(() => !history.state?.workspace);
  for (let i = 0; i < 10; i++) await page.click('[data-month="1"]');
  await page.click('[data-date="2026-10-12"]');
  assert.match(await page.innerText(".today-net"), /-12\.345/);
  assert.equal(await page.innerText(".ledger-kpi strong"), "Đặt mục tiêu");
  await quick("expense");
  assert.equal(await date.inputValue(), "12/10/2026");
  assert.deepEqual(await main.locator(".finance-entry .form-label").allTextContents(),
    ["Số tiền chi (đ)", "Danh mục chi phí", "Ghi chú"]);
  await main.locator(".entry-notes summary").click();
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
  await nav("calendar");
  await page.waitForSelector('.selected[data-date="2026-10-12"]');
  await quick("income");
  assert.equal(await date.inputValue(), "12/10/2026");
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
  await date.fill("1310");
  page.once("dialog", d => d.accept());
  await click("Bán gói");
  await active("calendar");
  assert.equal(await main.getByLabel("Ngày bán").inputValue(), "13/10/2026");
  await main.getByText("Nguyễn Đào TEST", {exact:true}).waitFor();
  await back();
  assert.equal(await date.inputValue(), "13/10/2026");
  await click("Sử dụng gói");
  await main.getByRole("button",{name:/Còn 3 lượt/}).click();
  await main.locator(".card-use").waitFor();
  await active("calendar");
  assert.equal(await main.locator("input[data-kind=date]").inputValue(), "13/10/2026");
  await back();
  await main.getByLabel("Tìm dịch vụ").click();
  await main.getByLabel("Nhóm dịch vụ").selectOption(group);
  assert.equal(await main.getByText("Khác TEST", {exact:true}).count(), 0);
  await main.getByLabel("Tìm dịch vụ").fill("dai");
  await click("Gội TEST · Dài");
  assert.ok(await main.getByLabel("Nhóm dịch vụ").isHidden());
  const lines = main.locator(".entry-line");
  await setSize(sizes[0]);
  assert.ok(await lines.evaluate(row => document.documentElement.scrollWidth === innerWidth &&
    [...row.querySelectorAll("input, button")].every(n => n.offsetWidth >= 44 && n.offsetHeight >= 44)));
  await main.getByLabel("Thực thu (đ)").fill("90000");
  await main.getByLabel("Đơn giá (đ)").fill("100000");
  await main.getByLabel("Tìm dịch vụ").fill("dai");
  await main.locator("button.list-item").filter({hasText: "Gội TEST · Dài"}).click();
  assert.equal(await lines.count(), 2);
  await lines.first().getByLabel("Tăng số lượng").click();
  assert.equal(await lines.first().locator(".entry-counter input").inputValue(), "2");
  await lines.first().getByLabel("Giảm số lượng").click();
  await lines.first().getByLabel("Bỏ dịch vụ").click();
  assert.equal(await main.getByLabel("Thực thu (đ)").inputValue(), "90.000");
  await click("Dùng tổng giá dịch vụ");
  const notes = main.locator(".entry-notes summary");
  await notes.click();
  await main.locator("textarea").fill("Ghi chú TEST");
  await notes.click();
  await notes.click();
  assert.equal(await main.locator("textarea").inputValue(), "Ghi chú TEST");
  await notes.click();
  await setSize(sizes[3]);
  await main.getByLabel("Tìm dịch vụ").click();
  await main.locator("button.list-item").getByText("Gội TEST", { exact:true }).click();
  assert.equal(await main.getByLabel("Thực thu (đ)").inputValue(), "1.382.289");
  await click("Lưu khoản thu");
  await page.waitForSelector('.selected[data-date="2026-10-13"]');
  await quick("income");
  await search.fill("dao");
  await click("Nguyễn Đào TEST");
  await click("Sử dụng gói");
  page.once("dialog", d => d.accept());
  await main.getByRole("button",{name:/Còn 3 lượt/}).click();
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
  await page.click("header [data-route=reports]");
  await active("reports");
  await main.locator(".rp-summary").waitFor();
  assert.equal(await main.locator(".rp-kpi").count(), 0);
  assert.deepEqual(await main.locator("[data-tab]").allTextContents(), ["Tài chính", "Dịch vụ", "Khách hàng"]);
  await page.selectOption("[name=period]", "month");
  await nav("calendar");
  await page.click("[data-month='1']");
  await page.click(".ledger-kpi");
  const points = await main.locator(".cumulative polyline").getAttribute("points");
  assert.equal(points.split(" ").length, 19);
  assert.equal(Number(points.split(" ").at(-1).split(",")[0]), 180);
  assert.match(await main.locator(".rp-kpi").innerText(), /Doanh thu sau hoàn tiền/);
  await main.locator(".rp-kpi > button").click();
  await main.locator(".rp-kpi form input").fill("777");
  page.once("dialog", dialog => dialog.dismiss());
  await page.goBack();
  await main.locator(".rp-kpi form").waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.goBack();
  await main.locator(".rp-kpi > button").waitFor();
  await back();
  await page.click("header [data-route=reports]");
  await main.locator("[data-tab='2']").click();
  await main.locator(".rp-services").waitFor();
  await page.click("header [data-route=more]");
  await setSize(sizes[0]);
  await checkMenu(page);
  await page.goBack();
  await main.locator(".rp-services").waitFor();
  await active("reports");
  await page.click("[data-tab='0']");
  await main.locator(".rp-chart button").first().waitFor();
  await page.evaluate(() => scrollTo(0, 440));
  assert.equal(await page.evaluate(() => scrollY), 440);
  // A locator click scrolls the sticky header into view, changing the test offset.
  const gearBox = await page.locator("header [data-route=more]").boundingBox();
  await page.touchscreen.tap(gearBox.x + 22, gearBox.y + 22);
  await page.tap("main [data-route=csv]");
  await page.goBack();
  await main.locator(".preferences").waitFor();
  await page.click("header .active");
  await main.locator(".rp-chart button").first().waitFor();
  await page.waitForFunction(() => scrollY === 440 && history.state?.depth === 1);
  await page.touchscreen.tap(gearBox.x + 22, gearBox.y + 22);
  await page.tap("main [data-route=restore]");
  await page.tap("main [data-route=backup]");
  assert.equal(await page.evaluate(() => history.state.depth), 3);
  await page.goBack();
  await main.locator(".preferences").waitFor();
  await page.goBack();
  await page.waitForFunction(() => scrollY === 440 && history.state?.depth === 1);
  await page.mouse.move(130, 260);
  await page.mouse.wheel(0, -90);
  await page.waitForFunction(() => scrollY < 440);
  await setSize(sizes[3]);
  const settings = async () => { await page.click("header [data-route=more]"); await page.click("main [data-route=settings]"); await page.click(".studio-advanced summary"); };
  await settings();
  const baseline = await snapshot(page);
  const name = "TEST <img src=x>" + "Đ".repeat(64);
  await page.fill("#display-name", name);
  await page.selectOption("#display-font", "serif");
  await page.uncheck("#show-logo");
  await page.click("[data-apply]");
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
  const gear = await page.locator("header [data-workspace-back]").boundingBox();
  assert.ok(gear.width >= 44 && gear.height >= 44 && gear.x + gear.width <= 320);
  await click("Khôi phục nhận diện");
  assert.equal(await page.innerText("header .brand-name"), "Hôm Beauty");
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error("TEST"); }; });
  await page.selectOption("#display-font", "bold");
  await page.waitForSelector('header [data-font=bold]', {state:'attached'});
  await page.click("[data-apply]");
  await main.getByText(/Không thể lưu chế độ/).waitFor();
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
    await page.locator("#context-bar h2").filter({hasText: "Danh mục"}).waitFor();
    await active("calendar");
    await back();
    assert.equal(await date.inputValue(), "08/11/2026");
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
