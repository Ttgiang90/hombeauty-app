const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");

const server = testServer("HomWorkflowTEST");
async function seed() {
  if ((await (await import("/js/db.js")).openDB()).name !== "HomWorkflowTEST") throw Error("Wrong DB");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { cards } = await import("/js/services/cards.js");
  const { appointments } = await import("/js/services/appointments.js");
  const groupId = (await getCatalog()).serviceGroups[0].id;
  const items = [];
  for (const name of ["Gội dưỡng sinh", "Sấy tạo kiểu", "Chăm sóc tóc"]) {
    const service = await saveCatalogItem("services", { groupId, name, defaultPrice: 95000 });
    items.push({ serviceId: service.id });
  }
  const { id: customerId } = await saveCustomer({ name: "Lan TEST", reminder: "  Bạn anh Hưng  ",
    note: "EasySalon TEST\r\nNguồn cũ", faceRegistered: true, phone: "0900000001",
    channels: ["zalo", "facebook", "phone", "other"].map(type => ({ type, accountName: type === "zalo" ? "Mây" : "" })) });
  const businessDate = "2026-12-15";
  await createIncome({ customerId, businessDate, items });
  const { card } = await cards.sellCard({ ...items[0], businessDate: "2026-12-01", customerId,
    purchasedSessions: 8, salePrice: 900000 });
  await cards.useCard({ cardId: card.id, businessDate: "2026-12-10" });
  await appointments.createAppointment({ customerId, startTime: "10:00", businessDate });
  await appointments.createAppointment({ guestName: "Khách hẹn TEST", startTime: "11:00", businessDate });
  for (const [name, reminder] of [["Lan", "S101"], ["Hiếu", "S103"], ["Vân Anh", "San hô"], ["Bun", "Nail"]]) {
    await saveCustomer({ name: name + " TEST", reminder });
  }
  return customerId;
}

async function run(page) {
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(require("./fixture-write.cjs"));
  await page.clock.setFixedTime(new Date("2026-12-15T05:00:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const id = await page.evaluate(seed);
  await page.context().setOffline(true);
  await page.reload();
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.click("nav [data-route=" + route + "]");
  const back = () => page.click("header [data-workspace-back]");
  const edit = main.getByRole("button", { name: "Sửa hồ sơ khách hàng", exact: true });
  const modal = page.getByRole("dialog");
  const name = modal.getByLabel(/Tên khách hàng/);
  const hint = modal.getByLabel("Gợi nhớ");
  const submit = modal.locator("[type=submit]");
  const customer = async () => (await snapshot(page)).customers.find(c => c.id === id);
  const draft = () => main.locator("form:not(dialog form) :is(input, textarea, select, output)").evaluateAll(
    nodes => nodes.map(n => [n.value, n.checked, n.disabled, n.readOnly]));
  const shot = async file => {
    if (process.env.WORKFLOW_SHOTS) {
      await page.screenshot({ path: process.env.WORKFLOW_SHOTS + "/" + file + ".png" });
    }
  };
  async function layouts() {
    for (const width of [320, 375, 430, 768, 1024, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => {
        const root = document.documentElement;
        for (const theme of ["pink", "blue", "caramel", "teal", "lavender", "olive"]) {
          for (const mode of ["dark", "light"]) {
            Object.assign(root.dataset, { theme, mode });
            for (const n of document.querySelectorAll("html, .serving-customer, .last-visit, .customer-fields, dialog")) {
              if (n.scrollWidth > n.clientWidth + 1) throw Error(n.className + " overflow " + innerWidth);
            }
            for (const n of document.querySelectorAll(".edit-customer, dialog button, dialog label:not([hidden]), dialog summary")) {
              if (n.offsetWidth < 44 || n.offsetHeight < 44) throw Error("Small " + n.className);
            }
          }
        }
      });
    }
  }
  async function change(reminder) {
    await edit.waitFor();
    const before = await draft();
    const old = await customer();
    await edit.click();
    assert.equal(await name.inputValue(), old.name);
    assert.equal(await hint.inputValue(), old.reminder);
    await hint.fill(reminder);
    await submit.evaluate(b => { b.click(); b.click(); });
    await modal.waitFor({ state: "detached" });
    assert.deepEqual(await draft(), before);
    assert.equal((await customer()).reminder, reminder);
    assert.equal(await main.locator(".serving-customer .customer-reminder").innerText(), reminder);
  }

  const start = await snapshot(page);
  await nav("customers");
  await main.locator(".last-visit").waitFor();
  assert.equal(await main.locator(".last-visit time").innerText(), "15/12");
  assert.equal(await main.locator(".last-visit span").last().innerText(), "285K");
  assert.doesNotMatch(await main.innerText(), /EasySalon/);
  await layouts();
  await shot("customers");
  await main.locator("input[type=search]").fill("lan ban anh hung");
  await main.locator("button.list-item").filter({ hasText: "S101" }).waitFor({ state: "hidden" });
  await click("Bạn anh Hưng");
  await main.locator(".profile-history").waitFor();
  await shot("profile");
  await click("Sửa hồ sơ");
  assert.equal(await main.getByLabel("Gợi nhớ").inputValue(), "Bạn anh Hưng");
  await main.getByLabel("Gợi nhớ").fill("Bạn anh Hưng · S102");
  await click("Lưu hồ sơ");
  await click("Ghi thu");
  await click("Đổi khách");
  const search = main.getByLabel("Tìm khách hàng");
  await search.fill("lan ban anh hung");
  assert.equal(await main.locator("button.list-item:visible").count(), 1);
  await click("Bạn anh Hưng · S102");
  await main.getByLabel("Tìm dịch vụ").fill("goi");
  await main.locator("button.list-item").filter({ hasText: "Gội dưỡng sinh" }).click();
  await main.getByLabel("Đơn giá (đ)").fill("110000");
  const qty = main.getByLabel("Số lượng", { exact: true });
  await qty.fill("2");
  const actual = main.locator(".amount-input");
  await actual.fill("220000");
  await main.locator(".entry-notes summary").click();
  await main.locator("textarea").fill("Nháp lần phục vụ");
  const before = await draft();
  await edit.evaluate(b => { b.click(); b.click(); });
  await name.fill("Ngọc Lan TEST");
  await hint.fill("Bạn anh Hưng · S103");
  await modal.getByLabel("Số điện thoại").fill("0900000002");
  await modal.getByLabel("Tên tài khoản Zalo").fill("Mây Trắng");
  await modal.getByLabel("Khác", { exact: true }).uncheck();
  if (process.env.WORKFLOW_SHOTS) {
    await page.setViewportSize({ width: 1024, height: 900 });
    await shot("edit");
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await page.goBack();
  await page.waitForFunction(() => history.state?.workspace);
  assert.equal(await hint.inputValue(), "Bạn anh Hưng · S103");
  await submit.click();
  await modal.waitFor({ state: "detached" });
  assert.deepEqual(await draft(), before);
  assert.match(await main.locator(".serving-customer").innerText(), /Ngọc Lan TEST.*S103.*0900000002.*Mây Trắng/s);
  assert.equal(await main.locator(".serving-customer .identity-marks > span").count(), 4);
  assert.equal((await customer()).note, "EasySalon TEST\r\nNguồn cũ");
  await qty.fill("3");
  assert.equal(await actual.inputValue(), "220.000");
  await actual.fill("123000");
  await change("Người quen S103");
  await edit.click();
  await hint.fill("Hủy TEST");
  await click("Hủy");
  assert.equal((await customer()).reminder, "Người quen S103");
  page.once("dialog", d => d.accept());
  await back();
  await main.locator(".profile-link").filter({ hasText: "15/12/2026" }).click();
  await change("S104");
  await click("Sửa");
  await main.locator(".ledger-edit").waitFor();
  await change("S105");
  await back();
  await main.locator(".transaction-view").waitFor();
  await nav("appointments");
  await click("Khách hẹn TEST");
  assert.equal(await edit.count(), 0);
  await back();
  await main.locator("article.appointment-row").filter({ hasText: "Ngọc Lan" }).locator(".appointment-open").click();
  await change("S106");
  await click("Sửa lịch");
  await main.getByLabel("Giờ hẹn").fill("13:30");
  await change("S107");
  page.once("dialog", d => d.accept());
  await nav("cards");
  await main.locator(".service-card").click();
  await change("S108");
  await click("Sửa thông tin gói");
  await main.getByText(/Khóa chủ gói/).waitFor();
  await change("S109");
  await back();
  await click("Sửa / Xóa");
  await main.locator(".card-use").waitFor();
  await change("S110");
  await back();
  await click("Sử dụng gói");
  await main.getByLabel("Số lượt sử dụng").fill("2");
  await click("Nâng cấp dịch vụ dùng gói");
  await main.getByLabel("Tìm dịch vụ").first().fill("say");
  await main.locator("button.list-item:visible").filter({ hasText: "Sấy tạo kiểu" }).click();
  await main.getByLabel("Tổng tiền chênh lệch (đ)").fill("77000");
  await main.getByLabel("Thực thu (đ)").fill("66000");
  await change("S111");
  page.once("dialog", d => d.accept());
  await nav("calendar");

  await page.click("[data-quick-finance=income]");
  await search.fill("Hằng TEST");
  assert.equal(await edit.count(), 0);
  await page.getByRole("button", {name:"Khách mới", exact:true}).click();
  assert.equal(await name.inputValue(), "Hằng TEST");
  assert.equal(await modal.locator(":checked").count(), 0);
  await hint.fill("San hô");
  await modal.getByLabel(/Đã đăng ký/).check();
  for (const type of ["Zalo", "Facebook", "Điện thoại", "Khác"]) {
    await modal.getByLabel(type, { exact: true }).check();
  }
  const account = modal.getByLabel("Tên tài khoản Zalo");
  await account.fill("Hạ Vy");
  const zalo = modal.getByLabel("Zalo", { exact: true });
  await zalo.uncheck();
  assert.equal(await account.isHidden(), true);
  await zalo.check();
  assert.equal(await account.inputValue(), "Hạ Vy");
  await modal.getByLabel("Khác", { exact: true }).uncheck();
  await modal.getByLabel("Điện thoại", { exact: true }).uncheck();
  await layouts();
  await modal.locator(".customer-fields").evaluate(n => { n.scrollTop = 0; });
  await shot("create");
  await modal.getByLabel("Tên tài khoản Facebook").fill("Hằng TEST");
  for (const type of ["Điện thoại", "Khác"]) await modal.getByLabel(type, { exact: true }).check();
  await modal.evaluate(d => {
    const style = document.documentElement.style;
    style.setProperty("--editor-inset", "510px");
    style.setProperty("--keyboard", "460px");
    const body = d.querySelector(".customer-fields");
    body.scrollTop = body.scrollHeight;
    if (!body.scrollTop || d.getBoundingClientRect().top < 50) throw Error("Keyboard scroll");
    for (const b of d.querySelectorAll("button")) {
      if (b.getBoundingClientRect().bottom > innerHeight - 460) throw Error("Keyboard hides button");
    }
    style.removeProperty("--editor-inset");
    style.removeProperty("--keyboard");
  });
  await modal.getByLabel("Khác", { exact: true }).uncheck();
  await submit.evaluate(b => { b.click(); b.click(); });
  await modal.waitFor({ state: "detached" });
  const created = (await snapshot(page)).customers.filter(c => c.name === "Hằng TEST");
  assert.equal(created.length, 1);
  assert.deepEqual(created[0].channels, [{ type: "zalo", accountName: "Hạ Vy" },
    { type: "facebook", accountName: "" }, { type: "phone", accountName: "" }]);
  assert.equal(await main.locator(".identity-marks > span").count(), 4);
  assert.equal(await main.locator(".customer-reminder").innerText(), "San hô");
  await edit.click();
  await hint.fill("Xung đột");
  await page.evaluate(async c => {
    const { saveCustomer } = await import("/js/services/customers.js");
    await saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, name: "Đã sửa TEST" });
  }, created[0]);
  await submit.click();
  await modal.getByText(/Hồ sơ đã thay đổi/).waitFor();
  await click("Hủy");
  await edit.click();
  assert.equal(await name.inputValue(), "Đã sửa TEST");
  assert.equal(await hint.inputValue(), "San hô");
  await hint.fill("");
  await submit.click();
  await modal.waitFor({ state: "detached" });
  assert.equal(await main.locator(".customer-reminder").count(), 0);

  const end = await snapshot(page);
  for (const key of Object.keys(start)) {
    if (key === "localState") {
      const { capacityOf } = await import("../js/services/backup-capacity.js");
      assert.deepEqual(end.localState, [capacityOf(end), start.localState[1]]);
    } else if (!["customers", "auditLogs"].includes(key)) assert.deepEqual(end[key], start[key], key);
  }
  const latest = end.customers.find(c => c.id === created[0].id);
  assert.equal(latest.reminder, "");
  assert.equal(end.auditLogs.filter(a => a.entityId === latest.id).length, 3);
  assert.ok(end.auditLogs.some(a => a.entityId === latest.id && a.before?.reminder === "San hô" && a.after.reminder === ""));
  const restored = await page.evaluate(async c => {
    const { createBackup, readBackupData } = await import("/js/services/backup.js");
    const { prepareRestore } = await import("/js/services/restore.js");
    const { saveCustomer } = await import("/js/services/customers.js");
    const file = await createBackup();
    for (const reminder of ["x".repeat(81), "A\nB"]) {
      try {
        await saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, reminder });
        throw Error("Accepted invalid reminder");
      } catch (err) {
        if (!err.message.includes("Gợi nhớ")) throw err;
      }
    }
    await saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, reminder: "x".repeat(80) });
    await (await prepareRestore(file)).apply();
    return readBackupData();
  }, latest);
  for (const key of Object.keys(restored)) assert.deepEqual(restored[key], end[key], key);
  await page.reload();
  await page.evaluate(async () => {
    const { saveCustomer } = await import("/js/services/customers.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { getCatalog } = await import("/js/services/catalog.js");
    const customer = await saveCustomer({ name: "Tênrấtdài".repeat(18), reminder: "x".repeat(80),
      faceRegistered: true, channels: ["zalo", "facebook", "phone", "other"].map(type => ({ type })) });
    const items = (await getCatalog()).services.slice(0, 3).map(({ id }) => ({ serviceId: id }));
    await createIncome({ customerId: customer.id, businessDate: "2025-12-15",
      items, receivedAmount: 9007199254740991 });
  });
  await nav("customers");
  await main.getByText("15/12/2025", { exact: true }).waitFor();
  await layouts();
  await click("x".repeat(80));
  await click("Ghi thu");
  await edit.waitFor();
  await layouts();
  await click("Đổi khách");
  await search.fill("Đã sửa TEST");
  await click("Đã sửa TEST");
  await edit.click();
  await hint.fill("TEST");
  await page.evaluate(c => window.putFixture("customers", { ...c, deletedAt: new Date().toISOString() }), latest);
  await submit.click();
  await modal.getByText(/không còn hoạt động/).waitFor();
  await click("Hủy");
  assert.equal(await edit.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Offline quick profile, manual income, ledger, booking, package, stale, restore OK");
}

server.listen(0, "127.0.0.1", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    await run(await testPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  } finally {
    await browser.close();
    server.close();
  }
});
