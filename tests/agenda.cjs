const { testServer, testPage } = require("./server.cjs");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const server = testServer("HomAgendaTEST");
server.listen(0, "127.0.0.1", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const page = await testPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true });
    page.setDefaultTimeout(4000);
    await page.addInitScript(require("./fixture-write.cjs"));
    await page.clock.setFixedTime(new Date("2026-12-14T03:00:00Z"));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => {
      const { saveCustomer } = await import("/js/services/customers.js");
      const { createAppointment } = (await import("/js/services/appointments.js")).appointments;
      const c = await saveCustomer({
        name: "Mai Lan",
        phone: "0901234567",
        note: "Ưu tiên lịch buổi sáng",
        channels: [{ type: "zalo", accountName: "Làn Mây" }],
      });
      for (const name of ["Minh Lan", "Phong Lan", "Đào Ánh", "Ngọc Hà"]) await saveCustomer({ name });
      for (const [i, startTime] of ["09:15", "10:32", "14:05"].entries())
        await createAppointment({
          operationId: crypto.randomUUID(),
          businessDate: "2026-12-14",
          startTime,
          customerId: i === 1 ? c.id : null,
          guestName: i === 1 ? null : ["Hà", null, "An"][i],
          plannedServices: [],
          note: i === 1 ? "Chăm sóc tóc" : "",
        });
      await createAppointment({businessDate:"2026-12-17",startTime:"08:30",guestName:"Thử tuần",plannedServices:[]});
      await putFixture("transactions", {
        id: "tx",
        customerId: c.id,
        type: "service",
        isVisit: true,
        businessDate: "2026-12-14",
        receivedAmount: 180000,
      });
      await putFixture("transactionItems", {
        id: "it",
        transactionId: "tx",
        serviceNameSnapshot: "Gội dưỡng sinh",
        quantity: 1,
      });
    });
    await page.reload();
    const main = page.locator("main");
    const nav = (r) => page.locator(".bottom-nav [data-route=" + r + "]").click();
    const click = (t) => main.getByText(t, { exact: true }).click();
    const shot = async (name) => {
      await page.waitForTimeout(250);
      if (process.env.SHOT)
        await page.screenshot({ path: "docs/v0822/" + process.env.SHOT + "-" + name + ".png" });
      for (const [width, height] of [
        [320, 568],
        [430, 932],
        [768, 1024],
        [1024, 768],
      ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => {
          const doc = document.documentElement;
          for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
            for (const mode of ["light", "dark"]) {
              Object.assign(doc.dataset, { theme, mode });
              const docks = document.querySelectorAll(".action-dock:not([hidden])");
              const bar = document.querySelector(".customer-search .customer-inline");
              if (bar) {
                const [search, add] = bar.children;
                if (docks.length || doc.scrollWidth > innerWidth || add.offsetWidth < 44 || add.offsetHeight < 44 ||
                    add.getBoundingClientRect().left < search.getBoundingClientRect().right)
                  throw Error("Customer search layout");
                continue;
              }
              if (docks.length !== 1 || doc.scrollWidth > innerWidth)
                throw Error("Layout " + theme + " " + mode);
              const dock = docks[0];
              const box = dock.getBoundingClientRect();
              if (
                box.bottom !== document.querySelector("nav").getBoundingClientRect().top ||
                [...dock.children].some((button) => button.offsetHeight < 44)
              )
                throw Error("Dock geometry");
              scrollTo(0, doc.scrollHeight);
              const last = document.querySelector(
                "main .list-item:last-child, main .profile-history, main .appointment-row:last-child",
              );
              if (last && last.getBoundingClientRect().bottom > box.top + 1) throw Error("Covered content");
            }
          }
          scrollTo(0, 0);
          Object.assign(doc.dataset, { theme: "olive", mode: "light" });
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
    };
    await main.locator(".daily-section").waitFor();
    await shot("ledger");
    await nav("customers");
    await main.getByText("Mai Lan", { exact: true }).waitFor();
    await shot("customers");
    await click("Mai Lan");
    await main.locator(".profile-entry").waitFor();
    await shot("profile");
    await nav("appointments");
    await main.locator(".appointment-row").first().waitFor();
    await shot("agenda");
    const toggle = main.locator("[data-month-toggle]");
    const book = main.locator(".action-dock button");
    const selected = main.locator(".appointment-day[aria-pressed=true] strong");
    const month = main.getByLabel("Chọn tháng");
    await main.locator(".month-grid .has-booking[aria-current=date]").waitFor();
    assert.equal(await main.locator(".month-grid button").count(),31);
    await main.locator(".month-grid button").nth(20).click();
    await main.getByLabel("Ngày trước").click();
    assert.equal(await selected.innerText(),"20");
    await main.getByLabel("Ngày sau").click();
    assert.equal(await selected.innerText(),"21");
    await main.locator(".month-grid button").last().click();
    await main.getByLabel("Ngày sau").click();
    assert.equal(await month.inputValue(),"2027-01");
    assert.equal(await selected.innerText(),"01");
    await click("Tuần");
    assert.equal(await main.locator(".agenda-range").innerText(),"28/12/2026 – 03/01/2027");
    await main.getByLabel("Tuần trước").click();
    assert.equal(await selected.innerText(),"25");
    await main.getByLabel("24/12/2026").click();
    await main.getByLabel("Tuần sau").click();
    assert.equal(await selected.innerText(),"31");
    assert.equal(await main.locator(".agenda-range").innerText(),"28/12/2026 – 03/01/2027");
    await main.getByLabel("Tuần trước").click();
    assert.equal(await selected.innerText(),"24");
    await main.getByLabel("25/12/2026").click();
    await click("Ngày");
    assert.equal(await selected.innerText(),"25");
    await click("Tuần");
    await click("Hôm nay");
    assert.equal(await selected.innerText(),"14");
    assert.equal(await main.locator(".agenda-range").innerText(),"14/12 – 20/12/2026");
    await click("Ngày");
    await main.getByLabel("Ngày trước").click();
    assert.equal(await selected.innerText(),"13");
    await click("Hôm nay");
    await toggle.click();
    await book.click();
    assert.equal(await main.getByLabel("Ngày hẹn").inputValue(), "14/12/2026");
    await page.click("header [data-workspace-back]");
    assert.equal(await main.locator(".appointment-day").count(), 7);
    assert.equal(await main.locator(".appointment-day[aria-pressed=true]").innerText().then(t => t.endsWith("14")), true);
    assert.equal(await main.locator(".appointment-row .badge:visible").innerText(), "Sắp tới");
    assert.match(await main.locator(".appointment-row:has(.badge:visible)").innerText(), /10:32/);
    await click("Tuần");
    await main.getByLabel("Tuần sau").click();
    await main.getByText(/Chưa có lịch hẹn trong tuần/).waitFor();
    await main.getByLabel("Tuần trước").click();
    await main.locator(".agenda-group").nth(1).waitFor();
    assert.deepEqual(await main.locator(".agenda-group").allTextContents(),["Thứ Hai, 14/12 · 3 lịch","Thứ Năm, 17/12 · 1 lịch"]);
    assert.deepEqual(await main.locator(".agenda-count").allTextContents(),["3","","","1","","",""]);
    assert.equal(await main.locator(".appointment-time small").count(),0);
    await shot("weekly");
    await page.setViewportSize({width:320,height:568});
    await main.locator(".appointment-day").nth(3).click();
    const groupScroll = await page.evaluate(() => window.scrollY);
    assert.ok(groupScroll > 0);
    await main.locator(".appointment-open").last().click();
    await page.click("header [data-workspace-back]");
    await main.locator(".agenda-group").nth(1).waitFor();
    assert.equal(await selected.innerText(),"17");
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - groupScroll) < 2);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await main.locator(".appointment-row").count(),4);
    await main.locator(".appointment-day").nth(2).click();
    await main.locator(".appointment-row").nth(1).locator(".appointment-open").click();
    await click("Ghi thu");
    assert.equal(await main.locator("[data-kind=date]").inputValue(), "14/12/2026");
    await page.click("header [data-workspace-back]");
    assert.equal(await main.getByText("Tuần", { exact: true }).getAttribute("aria-pressed"), "true");
    await click("Đặt lịch");
    assert.equal(await main.getByLabel("Ngày hẹn").inputValue(), "16/12/2026");
    await main.getByLabel("Ngày hẹn").fill("2026-12-14");
    await main.getByLabel("Giờ hẹn").fill("10:32");
    await main.getByText(/Trùng giờ/).waitFor();
    await main.locator("summary").filter({hasText:"Hoặc nhập"}).click();
    await main.getByLabel(/Hoặc nhập/).fill("Lan Anh");
    await click("Lưu lịch hẹn");
    await main.getByText("Lan Anh", { exact: true }).waitFor();
    assert.equal(await main.locator(".appointment-row").count(), 5);
    await nav("customers");
    const search = main.getByLabel("Tìm khách hàng");
    const titles = main.locator(".list-item-title");
    for (const [query, expected] of [
      ["LAN", 3],
      ["anh dao", 1],
      ["Đào ÁNH", 1],
      ["mây mai", 1],
      ["090 123 4567", 1],
    ]) {
      await search.fill(query);
      await page.waitForFunction(
        (n) => document.querySelectorAll("main .list-item-title").length === n,
        expected,
      );
      assert.equal(await titles.count(), expected);
    }
    await search.fill("Lan");
    await page.click('.customer-search [aria-label^="Bộ lọc"]');
    await main.getByLabel("Kênh liên hệ").selectOption("zalo");
    await click("Mai Lan");
    await click("Gói");
    await click("Đặt lịch");
    await main.getByText("Mai Lan", { exact: true }).waitFor();
    await page.click("header [data-workspace-back]");
    assert.equal(await main.getByText("Gói", { exact: true }).getAttribute("aria-pressed"), "true");
    await page.click("header [data-workspace-back]");
    await titles.first().waitFor();
    assert.equal(await search.inputValue(), "Lan");
    assert.equal(await main.getByLabel("Kênh liên hệ").inputValue(), "zalo");
    assert.equal(await titles.count(), 1);
    await click("Xóa lọc");
    await titles.nth(2).waitFor();
    const result = await page.evaluate(async () => {
      const { filterCustomers } = await import("/js/services/customers.js");
      return filterCustomers(
        [
          { name: "A", phone: "09012345" },
          { name: "B", phone: "090-123" },
        ],
        { keyword: "090123", sortBy: "name" },
      )[0].name;
    });
    assert.equal(result, "B");
    await page.setViewportSize({ width: 320, height: 568 });
    await search.fill("");
    await titles.nth(4).waitFor();
    await titles.last().scrollIntoViewIfNeeded();
    const position = await page.evaluate(() => window.scrollY);
    assert.ok(position > 0);
    await titles.last().click();
    await main.locator(".profile-history").waitFor();
    await page.click("header [data-workspace-back]");
    await titles.nth(4).waitFor();
    assert.equal(await page.evaluate(() => window.scrollY), position);
    await nav("appointments");
    await month.fill("2027-01");
    await main.locator(".month-grid .appointment-day").first().click();
    await book.click();
    assert.equal(await main.getByLabel("Ngày hẹn").inputValue(), "01/01/2027");
    await page.click("header [data-workspace-back]");
    for (const [day, count] of [["2027-02-10", 28], ["2028-02-10", 29], ["2026-11-10", 30], ["2026-08-10", 31]]) {
      await page.clock.setFixedTime(new Date(day + "T04:00Z"));
      await nav("appointments");
      await click("Ngày");
      const dates = main.locator(".month-grid .appointment-day");
      assert.equal(await dates.count(), count);
      if (day === "2026-11-10") {
        assert.equal(await main.locator(".month-grid").evaluate(n =>
          new Set([...n.querySelectorAll("button")].map(b => b.offsetTop)).size), 6);
      }
      await dates.last().click();
      await click("Tuần");
      assert.equal(await main.locator(".appointment-day").count(), 7);
      assert.match(await main.locator(".appointment-day[aria-pressed=true]").innerText(), new RegExp(count + "$"));
      assert.equal(await main.getByText("Tuần", { exact: true }).getAttribute("aria-pressed"), "true");
      await main.locator(".action-dock button").click();
      assert.equal(await main.getByLabel("Ngày hẹn").inputValue(), (day.slice(0, 8) + count).split("-").reverse().join("/"));
      await page.click("header [data-workspace-back]");
    }
    // Friday 24 + 7 is valid, but Saturday 25 + 7 exceeds year 9999.
    await click("Ngày");
    await month.fill("9999-12");
    await main.getByLabel("24/12/9999").click();
    await click("Tuần");
    const nextWeek = main.getByLabel("Tuần sau");
    assert.ok(await nextWeek.isEnabled());
    await main.getByLabel("25/12/9999").click();
    assert.ok(await nextWeek.isDisabled());
    await main.getByLabel("24/12/9999").click();
    assert.ok(await nextWeek.isEnabled());
    console.log("Customer search, filters, profile tab, weekly context and overlapping appointments OK");
  } finally {
    await browser.close();
    server.close();
  }
});
