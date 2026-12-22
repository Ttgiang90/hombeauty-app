// Run after npm run build with node tests/appointment-ui.cjs (Playwright + Chromium).
const assert = require("node:assert/strict");
const { testServer, testPage } = require("./server.cjs");
const { chromium } = require("playwright");

let offerUpdate = false;
const server = testServer("HomBeautyAppointmentUITEST", { offerUpdate: () => offerUpdate });

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    const url = "http://127.0.0.1:" + server.address().port + "/";
    await appointmentUI(browser, url);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});

async function appointmentUI(browser, url) {
  const page = await testPage(browser, { viewport: { width: 320, height: 812 }, isMobile: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.locator('.bottom-nav [data-route="' + route + '"]').click();
  const label = text => main.getByLabel(text, { exact: true });
  async function widths() {
    for (const width of [320, 360, 375, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 812 });
      for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
        const overflow = await page.evaluate(theme => {
          document.documentElement.dataset.theme = theme;
          const row = document.querySelector(".appointment-row");
          if (row) {
            const name = row.querySelector(".appointment-open strong");
            const suffix = document.createTextNode(" Nguyễn Thị Mai Anh tên khách rất dài");
            name.append(suffix);
            const root = document.documentElement;
            const previous = root.dataset.mode;
            for (const mode of ["light","dark"]) {
              root.dataset.mode = mode;
              const box = selector => row.querySelector(selector).getBoundingClientRect();
              const heading = box(".screen-heading"), time = box(".appointment-time");
              const status = box(".appointment-status"), pill = box(".status-pill");
              if (time.left !== heading.left || status.right !== heading.right ||
                  time.bottom < status.top || time.top > status.bottom ||
                  status.height < 44 || pill.height > 30 ||
                  box(".appointment-copy").top < status.bottom || row.scrollWidth > row.clientWidth)
                throw Error("Appointment layout " + mode + " " + innerWidth);
            }
            if (previous == null) delete root.dataset.mode;
            else root.dataset.mode = previous;
            suffix.remove();
          }
          return [...document.querySelectorAll("html, main, main *")]
            .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
            .map(n => n.tagName + "." + n.className);
        }, theme);
        assert.deepEqual(overflow, [], theme + " " + width + " " + overflow);
      }
    }
  }
  await page.addInitScript(require("./fixture-write.cjs"));
  await page.goto(url);
  const old = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const { openDB, addRecord } = await import("/js/db.js");
    const db = await openDB();
    if (db.name !== "HomBeautyAppointmentUITEST" || db.version !== 3 || db.objectStoreNames.length !== 16)
      throw Error("Wrong test database");
    const { saveCustomer } = await import("/js/services/customers.js");
    await saveCustomer({ name: "TEST An" });
    const customer = await saveCustomer({ name: "TEST Đào", note: "TEST cũ" });
    await addRecord("serviceGroups", { id: "g", name: "TEST", isActive: true });
    await addRecord("services", { id: "s", groupId: "g", name: "Gội TEST", defaultPrice: 50000, isActive: true });
    await addRecord("serviceVariants", { id: "v", serviceId: "s", name: "Dài", defaultPrice: 60000, isActive: true });
    return customer;
  });
  await page.reload();
  offerUpdate = true;
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await page.locator("#update-button").waitFor();
  await page.context().setOffline(true);
  const today = await page.evaluate(async () => (await import("/js/utils.js")).today());
  const records = store => page.evaluate(async name => (await import("/js/db.js")).getAll(name), store);
  const day = label("Ngày hẹn");
  const time = label("Giờ hẹn");
  const guest = main.getByLabel(/Hoặc nhập/);
  const back = () => page.click("header [data-workspace-back]");
  const rows = main.locator("article.appointment-row");
  const dots = main.locator(".has-booking");
  const save = () => click("Lưu lịch hẹn");
  const open = async () => {
    await nav("appointments");
  };
  await open();
  await main.getByText(/Chưa có lịch/).waitFor();
  assert.equal(await dots.count(), 0);
  await click("Đặt lịch");
  assert.equal(await day.inputValue(), today.split("-").reverse().join("/"));
  assert.equal(await time.inputValue(), "");
  await save();
  assert.equal(await guest.evaluate(n => n.validity.valueMissing), true);
  await label("Tìm khách hàng").fill("dao");
  await click("TEST Đào");
  await save();
  assert.equal(await time.evaluate(n => n.validity.valueMissing), true);
  await day.fill("31122030");
  await time.fill("14");
  await label("Tìm dịch vụ").fill("dai");
  assert.equal(await main.locator(".money").count(), 0);
  await click("Gội TEST · Dài");
  await click("+ Chọn thêm dịch vụ");
  await click("Gội TEST");
  await main.locator(".appointment-services button").last().click();
  await label("Tìm dịch vụ").fill("goi");
  await click("Gội TEST");
  await main.locator("summary").filter({hasText:"Ghi chú"}).click();
  await main.locator("textarea").fill("<img src=x> " + "a".repeat(100));
  await widths();
  page.once("dialog", d => d.dismiss());
  await nav("customers");
  page.once("dialog", d => d.dismiss());
  await page.click("#update-button");
  assert.equal(await day.inputValue(), "31/12/2030");
  await main.locator("form").evaluate(form => {
    form.requestSubmit();
    form.requestSubmit();
    document.querySelector("header [data-route=more]").click();
  });
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.locator("img").count(), 0);
  assert.doesNotMatch(await rows.innerText(), /TEST · Gội TEST/);
  assert.equal(await dots.count(), 1);
  const [first] = await records("appointments");
  assert.equal(first.customerId, old.id);
  assert.equal(first.plannedServices.length, 2);
  await widths();
  await label("Thu gọn lịch tháng").click();
  const days = main.locator(".appointment-day");
  assert.deepEqual(await days.locator("strong").allTextContents(), ["30", "31", "01", "02", "03", "04", "05"]);
  await days.nth(2).click();
  await main.getByText(/Chưa có lịch/).waitFor();
  await main.getByText("Tháng 01/2031").waitFor();
  await days.nth(1).click();
  await click("Tuần");
  await label("Tuần sau").click();
  await main.getByText("06/01 – 12/01/2031").waitFor();
  await label("Tuần trước").click();
  await rows.first().waitFor();
  await widths();
  await click("Ngày");
  await rows.first().locator(".appointment-open").click();
  await page.evaluate(async () => {
    const db = await import("/js/db.js");
    await window.putFixture("services", { ...await db.getById("services", "s"), name: "Mới", isActive: false });
  });
  await click("Ghi thu");
  await main.getByText(/không còn khả dụng/).first().waitFor();
  assert.equal(await main.getByRole("button", { name: "Bỏ dịch vụ" }).count(), 0);
  await back();
  await rows.first().locator(".appointment-open").click();
  await click("Sửa lịch");
  assert.equal(await day.inputValue(), first.businessDate.split("-").reverse().join("/"));
  assert.equal(await time.inputValue(), first.startTime);
  assert.equal(await main.locator("textarea").inputValue(), first.note);
  await day.fill("2031-02-01");
  await time.fill("07:00");
  await save();
  await rows.first().waitFor();
  assert.match(await rows.innerText(), /07:00.*Gội TEST/s);
  assert.deepEqual((await records("appointments"))[0].plannedServices, first.plannedServices);
  await click("Đặt lịch");
  assert.equal(await day.inputValue(), "01/02/2031");
  await day.fill("2031-03-01");
  page.once("dialog", d => d.accept());
  await back();
  await rows.first().locator(".appointment-open").click();
  page.once("dialog", d => d.dismiss());
  await click("Hủy lịch");
  page.once("dialog", d => d.accept());
  await click("Hủy lịch");
  await main.locator(".cancelled").waitFor();
  assert.ok(await rows.locator(".appointment-status").isDisabled());
  assert.equal(await dots.count(), 0);
  await rows.locator(".appointment-open").click();
  assert.equal(await main.getByText(/Sửa lịch|Hủy lịch/).count(), 0);
  await back();
  await click("Hôm nay");
  await main.locator('[aria-current=date][aria-pressed=true]').waitFor();
  console.log("Offline week, validation, guards, snapshots, edit, cancel and mobile layout OK");

  await open();
  await click("Đặt lịch");
  assert.equal(await day.inputValue(), today.split("-").reverse().join("/"));
  await main.locator("summary").filter({hasText:"Hoặc nhập"}).click();
  await guest.fill("<b>Mai</b>");
  await time.fill("09:00");
  await day.fill("2031-02-01");
  await save();
  await rows.filter({ hasText: "Mai" }).waitFor();
  assert.equal(await rows.locator("b").count(), 0);
  await nav("customers");
  await click("TEST Đào");
  await click("Đặt lịch");
  assert.equal(await day.inputValue(), today.split("-").reverse().join("/"));
  await click("Đổi khách");
  await click("Nhập tên khách");
  assert.equal(await guest.isVisible(), true);
  await label("Tìm khách hàng").fill("an");
  await click("TEST An");
  await day.fill("2031-02-01");
  await time.fill("09:00");
  await save();
  await rows.filter({ hasText: "TEST An" }).waitFor();
  await back();
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator("h2.card-title > span").first().innerText(), "TEST Đào");
  await page.reload();
  await open();
  await click("Đặt lịch");
  await main.locator("summary").filter({hasText:"Hoặc nhập"}).click();
  await guest.fill("Linh");
  await day.fill("2031-02-01");
  await time.fill("08:00");
  await save();
  await rows.filter({ hasText: "Linh" }).waitFor();
  assert.deepEqual(await rows.locator(".screen-heading strong").allTextContents(),
    ["08:00", "09:00", "09:00", "07:00"]);
  await rows.first().locator(".appointment-open").click();
  await click("Sửa lịch");
  await time.fill("08:30");
  await page.evaluate(async () => {
    const db = await import("/js/db.js");
    const row = (await db.getAll("appointments")).find(r => r.guestName === "Linh");
    await window.putFixture("appointments", { ...row, status: "completed", updatedAt: "changed" });
  });
  await save();
  await page.getByText(/Lịch hẹn đã thay đổi/).waitFor();
  page.once("dialog", d => d.accept());
  await back();
  await main.locator(".completed").locator(".appointment-open").click();
  assert.equal(await main.getByText(/Sửa lịch|Hủy lịch|Ghi thu/).count(), 0);
  assert.equal((await records("appointments")).length, 4);
  assert.deepEqual(await records("transactions"), []);
  const customers = await records("customers");
  assert.equal(customers.length, 2);
  assert.deepEqual(customers.find(c => c.id === old.id), old);
  assert.deepEqual(errors, []);
  console.log("Guest, profile return, offline reload, ordering, conflict, completed and old data OK");

  await page.evaluate(async id => {
    const db = await import("/js/db.js");
    await window.putFixture("services", { ...await db.getById("services", "s"), isActive: true });
    const { appointments } = await import("/js/services/appointments.js");
    const { cards } = await import("/js/services/cards.js");
    await cards.sellCard({ customerId: id, businessDate: "2030-01-01", serviceId: "s",
      salePrice: 90000, receivedAmount: 90000, purchasedSessions: 2, bonusSessions: 0 });
    for (const startTime of ["10:00", "11:00"]) await appointments.createAppointment({
      customerId: id, businessDate: "2031-02-01", startTime, plannedServices: [{ serviceId: "s" }]
    });
  }, old.id);
  await back();
  const at = time => rows.filter({ hasText: time });
  await at("10:00").getByRole("button",{name:"Chờ phục vụ"}).click();
  const actual = label("Thực thu (đ)");
  assert.equal(await actual.inputValue(), "50.000");
  assert.equal(await main.locator("input[data-kind=date]").inputValue(), "01/02/2031");
  await actual.fill("40000");
  page.once("dialog", d => d.dismiss());
  await page.click("#update-button");
  assert.equal(await actual.inputValue(), "40.000");
  page.once("dialog", d => d.accept());
  await back();
  await at("10:00").getByText("Chờ phục vụ").waitFor();
  await at("10:00").locator(".appointment-open").click();
  await click("Chờ phục vụ");
  await actual.fill("40000");
  await main.locator("form").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await at("10:00").getByText("Hoàn thành").waitFor();
  await at("10:00").getByRole("button",{name:"Hoàn thành"}).click();
  await main.getByText(/Thực thu 40/).waitFor();
  await back();
  await back();
  await at("11:00").locator(".appointment-open").click();
  await click("Sử dụng gói");
  await main.getByText(/TEST Đào.*Còn 2 lượt/).click();
  assert.equal(await actual.inputValue(), "0");
  await click("Xác nhận sử dụng");
  await at("11:00").getByText("Hoàn thành").waitFor();
  const visits = (await records("transactions")).filter(t => t.isVisit);
  assert.equal(visits.length, 2);
  assert.ok(visits.every(t => t.appointmentId && t.customerId === old.id));
  assert.deepEqual(errors, []);
  console.log("Offline appointment income, unavailable services, update guard, double save and card use OK");

  await page.evaluate(async id => {
    const db = await import("/js/db.js");
    const { appointments } = await import("/js/services/appointments.js");
    const { cards } = await import("/js/services/cards.js");
    await db.addRecord("services", { id: "other", name: "Uốn TEST", groupId: "g",
      isActive: true, defaultPrice: 80000 });
    await cards.sellCard({ customerId: id, businessDate: "2030-02-01", serviceId: "s",
      salePrice: 120000, receivedAmount: 120000, purchasedSessions: 3, bonusSessions: 0 });
    for (const [startTime, planned] of [["12:00", { serviceId: "other" }],
      ["13:00", { serviceId: "s", variantId: "v" }]]) {
      await appointments.createAppointment({ customerId: id, businessDate: "2031-02-01",
        startTime, plannedServices: [planned] });
    }
  }, old.id);
  await at("11:00").locator(".appointment-open").click();
  await back();
  const confirmUse = main.getByText("Xác nhận sử dụng", { exact: true });
  for (const [time, remaining, amount] of [["12:00", 3, 0], ["13:00", 2, 60000]]) {
    const booking = (await records("appointments")).find(a => a.startTime === time);
    const before = await records("cardUsages");
    await at(time).locator(".appointment-open").click();
    await click("Sử dụng gói");
    await main.getByText(new RegExp("TEST Đào.*Còn " + remaining + " lượt")).click();
    await main.getByText(/Dịch vụ dự kiến không trùng gói/).waitFor();
    assert.ok(await confirmUse.isDisabled());
    assert.equal(await main.getByText(/^Nâng cấp ·/).count(), 0);
    await main.locator("form").evaluate(form => form.requestSubmit());
    assert.deepEqual(await records("cardUsages"), before);
    assert.deepEqual((await records("appointments")).find(a => a.id === booking.id), booking);
    const select = amount ? "Tính ngoài gói" : "Chọn nâng cấp";
    await click(select);
    assert.ok(await confirmUse.isEnabled());
    await click(amount ? "Bỏ dịch vụ" : "Bỏ nâng cấp");
    assert.ok(await confirmUse.isDisabled());
    await click(select);
    assert.equal(await actual.inputValue(), amount.toLocaleString("vi-VN"));
    await confirmUse.click();
    await at(time).getByText("Hoàn thành").waitFor();
    const transaction = (await records("transactions")).find(t => t.appointmentId === booking.id);
    assert.equal(transaction.receivedAmount, amount);
    const items = (await records("transactionItems")).filter(i => i.transactionId === transaction.id);
    assert.equal(items.length, amount ? 2 : 1);
    const covered = items.find(i => i.cardUsageId);
    assert.equal(covered.serviceId, amount ? "s" : "other");
    assert.equal(covered.variantId, null);
    if (amount) assert.equal(items.find(i => !i.cardUsageId).variantId, "v");
    assert.equal((await records("cardUsages")).length, before.length + 1);
  }
  assert.deepEqual(errors, []);
  console.log("Mismatched service and variant require explicit free upgrade or paid extra OK");
}
