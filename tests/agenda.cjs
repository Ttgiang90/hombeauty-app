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
    await nav("more");
    await main.locator("[data-route=appointments]").click();
    await main.locator(".appointment-row").first().waitFor();
    await shot("agenda");
    assert.equal(await main.locator(".appointment-row .badge:visible").innerText(), "Sắp tới");
    assert.match(await main.locator(".appointment-row:has(.badge:visible)").innerText(), /10:32/);
    await click("Tuần");
    await main.getByLabel("Tuần sau").click();
    await main.getByText(/Chưa có lịch hẹn trong tuần/).waitFor();
    await main.getByLabel("Tuần trước").click();
    await main.locator(".appointment-day").nth(2).click();
    await main.locator(".appointment-row").nth(1).click();
    await click("Ghi thu");
    assert.equal(await main.locator("[type=date]").inputValue(), "2026-12-14");
    await click("‹ Quay lại");
    assert.equal(await main.getByText("Tuần", { exact: true }).getAttribute("aria-pressed"), "true");
    await click("Đặt lịch");
    assert.equal(await main.getByLabel("Ngày hẹn").inputValue(), "2026-12-16");
    await main.getByLabel("Ngày hẹn").fill("2026-12-14");
    await main.getByLabel("Giờ hẹn").fill("10:32");
    await main.getByText(/Trùng giờ/).waitFor();
    await main.getByLabel(/Hoặc nhập/).fill("Lan Anh");
    await click("Lưu lịch hẹn");
    await main.getByText("Lan Anh", { exact: true }).waitFor();
    assert.equal(await main.locator(".appointment-row").count(), 4);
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
    await click("Bộ lọc");
    await main.getByLabel("Kênh liên hệ").selectOption("zalo");
    await click("Mai Lan");
    await click("Thẻ dịch vụ");
    await click("Đặt lịch");
    await main.getByText("Mai Lan", { exact: true }).waitFor();
    await click("‹ Quay lại");
    assert.equal(await main.getByText("Thẻ dịch vụ", { exact: true }).getAttribute("aria-pressed"), "true");
    await click("‹ Quay lại");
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
    await click("‹ Quay lại");
    await titles.nth(4).waitFor();
    assert.equal(await page.evaluate(() => window.scrollY), position);
    console.log("Customer search, filters, profile tab, weekly context and overlapping appointments OK");
  } finally {
    await browser.close();
    server.close();
  }
});
