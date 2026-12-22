// Run after npm run build with node tests/card-ui.cjs (Playwright + Chromium).
const assert = require("node:assert/strict");
const { testServer, testPage } = require("./server.cjs");
const { chromium } = require("playwright");

let offerUpdate = false;
const server = testServer("HomBeautyCardUITEST", { offerUpdate: () => offerUpdate, regression: true });

async function regression(browser, url) {
  const page = await testPage(browser);
  for (const [name, count] of Object.entries({
    db: 7, migration: 12, validation: 44, finance: 20, maintenance: 22,
    customers: 20, "customer-links": 18, "customer-history": 20, cards: 34, "card-usage": 33, "card-maintenance": 33, "card-sale-maintenance": 33, appointments: 33,
    "appointment-link": 31
  })) {
    await page.goto(url + "test-" + name + ".html");
    const success = name === "db" ? "TẤT CẢ KIỂM THỬ ĐẠT" :
      ["appointment-link", "appointments", "card-sale-maintenance", "card-maintenance", "card-usage", "cards"].includes(name) ? "PASS " + count : "HOÀN THÀNH: " + count + "/" + count;
    try {
      await page.waitForFunction(text => document.body.innerText.includes(text), success, { timeout: 6000 });
      if (name === "db") assert.equal((await page.locator("body").innerText()).split("✅").length - 1, count);
    } catch (error) {
      console.error(await page.locator("body").innerText());
      throw error;
    }
    console.log(name, count + "/" + count);
  }
  await page.close();
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    const url = "http://127.0.0.1:" + server.address().port + "/";
    await regression(browser, url);
    await updateChecks(browser, url);
    await cardUI(browser, url);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});

async function updateChecks(browser, url) {
  const page = await testPage(browser);
  await page.addInitScript(() => {
    window.checks = 0;
    ServiceWorkerRegistration.prototype.update = async function () {
      window.checks++;
      if (window.checks === 2) await new Promise(resolve => { window.release = resolve; });
      throw Error("Network unavailable");
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.checks === 1);
  assert.deepEqual(await page.evaluate(async () => {
    const times = [];
    const foreground = () => document.dispatchEvent(new Event("visibilitychange"));
    const online = () => window.dispatchEvent(new Event("online"));
    const start = Date.now();
    foreground();
    online();
    times.push(window.checks);
    Date.now = () => start + 61000;
    foreground();
    times.push(window.checks);
    Date.now = () => start + 122000;
    online();
    times.push(window.checks);
    window.release();
    await new Promise(resolve => setTimeout(resolve, 0));
    online();
    times.push(window.checks);
    return times;
  }), [1, 2, 2, 3]);
  await page.close();
  console.log("Startup, foreground, reconnect, throttle and concurrent checks OK");
}

async function cardUI(browser, url) {
  const page = await testPage(browser, { viewport: { width: 320, height: 812 }, isMobile: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  const main = page.locator("main");
  const click = text => main.getByText(text, { exact: true }).click();
  const nav = route => page.locator('.bottom-nav [data-route="' + route + '"]').click();
  const label = text => main.getByLabel(text, { exact: true });
  const rows = main.locator(".service-card");
  const detail = main.locator(".card-detail");
  const back = () => page.click("header [data-workspace-back]");
  const list = async () => {
    await nav("cards");
    await main.locator(".card-results").waitFor();
  };
  async function widths() {
    for (const width of [320, 360, 375, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 812 });
      for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
        const overflow = await page.evaluate(theme => {
          document.documentElement.dataset.theme = theme;
          return [...document.querySelectorAll("html, main, main *")]
            .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
            .map(n => n.tagName + "." + n.className);
        }, theme);
        assert.deepEqual(overflow, [], theme + " " + width + " " + overflow);
      }
    }
  }
  async function chooseCustomer(name) {
    await label("Tìm khách hàng").fill(name);
    await click(name);
    assert.equal(await label("Tìm khách hàng").count(), 0);
  }
  async function chooseService(variant = false) {
    await label("Tìm dịch vụ").fill(variant ? "dai" : "goi");
    await click(variant ? "Gội TEST · Dài" : "Gội TEST");
    assert.ok(await label("Tìm dịch vụ").isHidden());
    assert.equal(await label("Giá bán (đ)").inputValue(), "");
  }
  async function values() {
    await label("Lượt mua").fill("5");
    assert.equal(await label("Lượt tặng").inputValue(), "0");
    await label("Giá bán (đ)").fill("100000");
    assert.equal(await label("Thực thu (đ)").inputValue(), "100.000");
  }

  await page.addInitScript(require("./fixture-write.cjs"));
  await page.goto(url);
  const old = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const { openDB, addRecord } = await import("/js/db.js");
    const db = await openDB();
    if (db.name !== "HomBeautyCardUITEST" || db.version !== 3 || db.objectStoreNames.length !== 16)
      throw Error("Wrong test database");
    const { saveCustomer } = await import("/js/services/customers.js");
    await saveCustomer({ name: "TEST An", phone: "0901245678" });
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
  await page.click("#update-later");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await page.locator("#update-banner").isHidden(), true);
  await page.context().setOffline(true);
  await list();
  assert.match(await main.innerText(), /Chưa có gói/);
  await click("+ Bán gói");
  await label("Lượt mua").waitFor();
  assert.doesNotMatch(await main.textContent(), /Khách lẻ/);
  assert.ok(await label("Ngày hết hạn").isHidden());
  const today = await page.evaluate(async () => (await import("/js/utils.js")).today());
  assert.equal(await label("Ngày bán").inputValue(), today.split("-").reverse().join("/"));
  await values();
  page.once("dialog", dialog => dialog.dismiss());
  await page.evaluate(() => document.querySelector("#update-button").click());
  assert.equal(await page.locator("#app").evaluate(node => node.inert), false);
  assert.equal(await label("Lượt mua").inputValue(), "5");
  await click("Lưu gói");
  await page.getByText("Vui lòng chọn khách hàng").waitFor();
  await label("Giá bán (đ)").fill("");
  await chooseCustomer("TEST An");
  await click("Đổi khách");
  await chooseCustomer("TEST Đào");
  await values();
  await click("Lưu gói");
  await page.getByText("Vui lòng chọn dịch vụ").waitFor();
  await label("Giá bán (đ)").fill("");
  await chooseService();
  await click("Gội TEST · Đổi");
  await chooseService(true);
  await values();
  await label("Tăng lượt tặng").click();
  assert.equal(await label("Lượt tặng").inputValue(), "1");
  assert.equal(await main.locator("output").innerText(), "Tổng lượt: 6");
  await label("Thực thu (đ)").fill("85000");
  await label("Giá bán (đ)").fill("110000");
  await main.locator(".entry-notes summary").click();
  await label("Ghi chú").fill("<img> " + "x".repeat(150));
  page.once("dialog", d => d.dismiss());
  await back();
  assert.equal(await label("Thực thu (đ)").inputValue(), "85.000");
  await label("Thời hạn").selectOption("20");
  await label("Thời hạn").selectOption("custom");
  const daysToExpiry = (Date.parse("2099-01-01")-Date.parse((await label("Ngày bán").inputValue()).split("/").reverse().join("-")))/86400000;
  await label("Số ngày").fill(String(daysToExpiry));
  await main.getByText(/Hết hạn cuối ngày 01.01.2099/).waitFor();
  await widths();
  await main.locator("form").evaluate(f => {
    f.requestSubmit();
    f.requestSubmit();
    document.querySelector('header [data-route=more]').click();
    const update = document.querySelector("#update-button");
    update.click();
    if (update.disabled) throw Error("Update accepted during save");
    if (!f.isConnected || !f.inert) throw Error("Left during save");
  });
  await detail.waitFor();
  await detail.locator(".source-note summary").click();
  assert.match(await detail.innerText(), /TEST Đào.*Gội TEST · Dài.*6\/6.*110.000.*85.000.*01\/01\/2099.*<img>/s);
  assert.equal(await detail.locator("img").count(), 0);
  assert.doesNotMatch(await detail.innerText(), /Lịch sử sử dụng/);
  await widths();
  await back();
  await main.getByText("+ Bán gói", {exact:true}).waitFor();
  await nav("calendar");
  assert.equal(await main.locator(".month-summary .summary-income").innerText(), "85.000 ₫");
  await click("Xem gói");
  await detail.waitFor();
  await back();
  await main.locator(".daily-section").waitFor();
  console.log("Offline sale, validation, double submit, actual revenue and ledger OK");

  await nav("customers");
  await main.getByText("TEST Đào").waitFor();
  await widths();
  await page.click('.customer-search [aria-label^="Bộ lọc"]');
  await label("Còn gói").check();
  await main.getByText("TEST An").waitFor({ state: "hidden" });
  assert.match(await main.innerText(), /Gội TEST · Dài · còn 6 lượt/);
  await click("TEST Đào");
  await main.locator(".profile-history").waitFor();
  assert.deepEqual(await main.locator(".customer-stat-value").allInnerTexts(), ["85.000 ₫", "0"]);
  await click("Gói");
  await rows.first().waitFor();
  await widths();
  await click("+ Bán gói");
  await label("Lượt mua").waitFor();
  assert.match(await main.innerText(), /TEST Đào/);
  await chooseService();
  await values();
  await label("Ngày bán").fill("01022020");
  await click("Lưu gói");
  await detail.waitFor();
  assert.match(await detail.innerText(), /Không giới hạn/);
  await back();
  await rows.nth(1).waitFor();
  assert.match(await rows.first().innerText(), /01\/02\/2020/);
  await rows.first().click();
  await detail.waitFor();
  await back();
  await rows.nth(1).waitFor();
  await list();
  await click("+ Bán gói");
  await chooseCustomer("TEST An");
  await chooseService();
  await values();
  await label("Ngày bán").fill("01022020");
  await click("Lưu gói");
  await detail.waitFor();
  await back();
  await rows.nth(2).waitFor();
  assert.deepEqual(await rows.locator(".customer-name > span:first-child").allTextContents(),
    ["TEST Đào", "TEST An", "TEST Đào"]);
  assert.deepEqual(await rows.locator(".rank-tag").allTextContents(), Array(3).fill("Chưa phân hạng"));
  await widths();
  assert.equal(await main.locator(".action-dock").count(), 0);
  await label("Tìm gói").fill("0901245678");
  assert.equal(await rows.count(), 1);
  assert.match(await rows.innerText(), /TEST An/);
  await click("Hoạt động (1)");
  await label("Tìm gói").fill("DAO GOI dai");
  assert.equal(await rows.count(), 1);
  await rows.first().click();
  await detail.waitFor();
  await back();
  assert.equal(await label("Tìm gói").inputValue(), "DAO GOI dai");
  assert.equal(await main.locator(".package-tabs [aria-pressed=true]").innerText(), "Hoạt động (1)");
  console.log("Profile and list sales, sorting, search, six themes and mobile widths OK");

  await rows.first().click();
  await click("Sửa thông tin gói");
  assert.equal(await label("Lượt mua").inputValue(), "5");
  assert.equal(await label("Ngày hết hạn").inputValue(), "01/01/2099");
  await main.getByText("Gội TEST · Dài · Đổi").waitFor();
  await label("Thực thu (đ)").fill("82000");
  await main.locator(".entry-notes summary").click();
  await label("Ghi chú").fill("Sửa bán ngoại tuyến");
  await widths();
  page.once("dialog", d => d.dismiss());
  await back();
  await main.locator("form").evaluate(f => {
    f.requestSubmit();
    f.requestSubmit();
    document.querySelector('header [data-route=more]').click();
    document.querySelector("#update-button").click();
    if (!f.isConnected || !f.inert || document.querySelector("#update-button").disabled)
      throw Error("Left during edit");
  });
  await detail.getByText(/Sửa bán ngoại tuyến/).waitFor();
  page.once("dialog", d => {
    assert.match(d.message(), /82.000/);
    d.accept();
  });
  await click("Xóa gói");
  await main.locator(".card-results").waitFor();
  assert.equal(await rows.count(), 0);
  await nav("calendar");
  assert.equal(await main.locator(".month-summary .summary-income").innerText(), "0 ₫");
  await page.click("header [data-route=more]");
  await main.locator("[data-route=trash]").click();
  await main.getByText("Khôi phục").waitFor();
  await widths();
  page.once("dialog", d => d.accept());
  await click("Khôi phục");
  await main.getByText("Thùng rác trống").waitFor();
  await nav("calendar");
  assert.equal(await main.locator(".month-summary .summary-income").innerText(), "82.000 ₫");
  await click("Xem gói");
  await click("Sửa thông tin gói");
  await label("Thực thu (đ)").fill("85000");
  await click("Lưu thay đổi");
  await detail.waitFor();
  await list();
  await rows.nth(2).waitFor();
  console.log("Offline sale edit, deletion and trash restore OK");

  const preserved = await page.evaluate(async id => {
    const { getById, getAll, addRecord } = await import("/js/db.js");
    const cards = await getAll("cards");
    const transactions = await getAll("transactions");
    if (cards.length !== 3 || transactions.length !== 3 || transactions.some(t => t.isVisit))
      throw Error("Duplicate or visit");
    const exhausted = cards.find(c => c.customerId !== id);
    await addRecord("cardUsages", { id: "test", cardId: exhausted.id, sessionsUsed: 5, businessDate: "2020-02-02" });
    await addRecord("cardUsages", { id: "deleted", cardId: exhausted.id, sessionsUsed: 1,
      businessDate: "2020-02-03", deletedAt: "2020-02-04" });
    const expired = cards.find(c => c.customerId === id && !c.variantId);
    await window.putFixture("cards", { ...expired, expiryDate: "2020-03-01" });
    return getById("customers", id);
  }, old.id);
  assert.deepEqual(preserved, old);
  await page.reload();
  await page.click("#update-later");
  await list();
  assert.equal(await rows.getAttribute("data-status"), "active");
  await click("Ngừng / Hết (2)");
  assert.deepEqual(await rows.evaluateAll(nodes => nodes.map(n => n.dataset.status)), ["expired", "exhausted"]);
  await page.setViewportSize({ width: 320, height: 420 });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const offset = await page.evaluate(() => scrollY);
  assert.ok(offset > 0);
  await rows.last().click();
  await detail.waitFor();
  await back();
  await rows.last().waitFor();
  assert.equal(await page.evaluate(() => scrollY), offset);
  await page.setViewportSize({ width: 390, height: 844 });
  await rows.last().click();
  await detail.waitFor();
  assert.match(await detail.innerText(), /Hết lượt.*02\/02\/2020/s);
  assert.doesNotMatch(await detail.innerText(), /03\/02\/2020/);
  assert.equal(await main.getByText("Sử dụng gói", { exact: true }).count(), 0);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async () => { throw Error("Denied"); } }
  }));
  await click("Sao chép gửi khách");
  await label("Nội dung gửi khách").waitFor();
  assert.match(await label("Nội dung gửi khách").inputValue(), /2\/2 \(×5\)/);
  await list();
  await rows.first().click();
  await click("Sử dụng gói");
  assert.equal(await label("Số lượt sử dụng").inputValue(), "1");
  assert.equal(await label("Ngày sử dụng").inputValue(), today.split("-").reverse().join("/"));
  assert.equal(await label("Thực thu (đ)").inputValue(), "0");
  await widths();
  await main.getByRole("button", { name: "+", exact: true }).click();
  assert.match(await main.innerText(), /Sau khi dùng còn 4 lượt/);
  await main.locator(".entry-notes summary").click();
  await label("Ghi chú").fill("Dùng chung");
  page.once("dialog", d => d.dismiss());
  await back();
  await main.locator("form").evaluate(f => {
    f.requestSubmit();
    f.requestSubmit();
    document.querySelector('header [data-route=more]').click();
    const update = document.querySelector("#update-button");
    update.click();
    if (update.disabled || !f.isConnected || !f.inert) throw Error("Left during save");
  });
  await detail.waitFor();
  assert.match(await detail.innerText(), /Còn 4\/6.*2 lượt.*Dùng chung/s);
  assert.equal(await detail.getByText("Xóa gói").count(), 0);
  await click("Sửa thông tin gói");
  for (const field of ["Lượt mua", "Lượt tặng", "Có ngày hết hạn", "Ngày hết hạn"])
    assert.ok(await label(field).isDisabled());
  assert.equal(await main.getByText("Đổi khách").count(), 0);
  await widths();
  await back();
  await detail.waitFor();
  await page.evaluate(() => { delete navigator.clipboard; });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await click("Sao chép gửi khách");
  await page.getByText("Đã sao chép", { exact: true }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied.split("\n").length, 5);
  assert.match(copied, /Đã dùng: 2\/6 lượt\nCòn lại: 4 lượt\nLịch sử: .*\(×2\)/);
  await nav("calendar");
  await main.getByText(/Sử dụng gói · Gội TEST · Dài · 2 lượt/).waitFor();
  assert.doesNotMatch(await main.innerText(), /Sửa \/ Xóa/);
  await main.getByText(/Sử dụng gói · Gội TEST · Dài · 2 lượt/).locator("..")
    .getByText("Xem gói").click();
  await detail.waitFor();
  await nav("customers");
  await click("TEST Đào");
  await click("Gói");
  await rows.first().click();
  await click("Sử dụng gói");
  await click("Nâng cấp dịch vụ dùng gói");
  const panels = main.locator("details:not(.entry-notes):not(.gift-picker)");
  await panels.first().getByLabel("Tìm dịch vụ").fill("goi");
  await panels.first().getByText("Gội TEST", { exact: true }).click();
  await label("Tổng tiền chênh lệch (đ)").fill("15000");
  assert.equal(await label("Tổng tiền chênh lệch (đ)").inputValue(), "15.000");
  await click("Thêm dịch vụ ngoài gói");
  await panels.last().getByText("Gội TEST · Dài", { exact: true }).click();
  await label("Số lượng").fill("2");
  assert.equal(await label("Thực thu (đ)").inputValue(), "135.000");
  await label("Thực thu (đ)").fill("120000");
  await widths();
  await click("Xác nhận sử dụng");
  await detail.waitFor();
  assert.match(await detail.innerText(), /Còn 3\/6.*1 lượt.*Nâng cấp · Gội TEST/s);
  assert.match(await detail.innerText(), /Thu thêm 120\.000/);
  assert.doesNotMatch(await detail.locator(".profile-entry").innerText(), /Còn [0-9]+ lượt/);
  await widths();
  await nav("customers");
  await click("TEST Đào");
  await main.locator(".profile-history").waitFor();
  assert.deepEqual(await main.locator(".customer-stat-value").allInnerTexts(), ["305.000 ₫", "2"]);
  assert.match(await main.locator(".profile-history").innerText(), /Sử dụng gói/);
  console.log("Offline card usage, guards, copy, upgrade, extras, profile and ledger OK");
  await nav("calendar");
  await main.getByText(/Sử dụng gói · Gội TEST · 1 lượt/).locator("..")
    .getByText("Sửa lượt").click();
  assert.equal(await label("Thực thu (đ)").inputValue(), "120.000");
  await label("Số lượt sử dụng").fill("3");
  await main.locator(".entry-notes summary").click();
  await label("Ghi chú").fill("Sửa ngoại tuyến");
  await widths();
  page.once("dialog", d => d.dismiss());
  await back();
  await click("Lưu thay đổi");
  await main.getByText("Sửa ngoại tuyến").waitFor();
  await list();
  await rows.first().click();
  await detail.waitFor();
  assert.match(await detail.innerText(), /Còn 1\/6/);
  await detail.getByText("Sửa ngoại tuyến").locator("xpath=following-sibling::button[1]").click();
  await label("Số lượt sử dụng").waitFor();
  page.once("dialog", d => {
    assert.match(d.message(), /3 lượt.*120.000/);
    d.accept();
  });
  await click("Xóa giao dịch");
  await detail.waitFor();
  assert.match(await detail.innerText(), /Còn 4\/6/);
  await nav("cards");
  await page.click("header [data-route=more]");
  await main.locator("[data-route=trash]").click();
  await main.getByText("Sửa ngoại tuyến").waitFor();
  await widths();
  page.once("dialog", d => d.accept());
  await click("Khôi phục");
  await main.getByText("Thùng rác trống").waitFor();
  await list();
  await rows.first().click();
  await detail.waitFor();
  await click("Sao chép gửi khách");
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).endsWith("(×5)"));
  assert.match(await detail.innerText(), /Còn 1\/6.*Sửa ngoại tuyến/s);
  console.log("Offline usage edit, trash, restore, copy and mobile themes OK");
  for (const note of ["Sửa ngoại tuyến", "Dùng chung"]) {
    await detail.getByText(note).locator("xpath=following-sibling::button[1]").click();
    await label("Số lượt sử dụng").waitFor();
    page.once("dialog", d => d.accept());
    await click("Xóa giao dịch");
    await detail.waitFor();
  }
  assert.match(await detail.innerText(), /Còn 6\/6/);
  assert.ok(await detail.getByText("Xóa gói").isVisible());
  await click("Sửa thông tin gói");
  await main.getByText("Gội TEST · Dài · Đổi").waitFor();
  for (const field of ["Lượt mua", "Lượt tặng", "Có ngày hết hạn", "Ngày hết hạn"])
    assert.ok(await label(field).isEnabled());
  assert.ok(await main.getByText("Đổi khách").isVisible());
  await back();
  console.log("Last usage deleted, full edit and delete available offline OK");
  await nav("customers");
  await click("TEST An");
  await click("Gói");
  await rows.first().waitFor();
  assert.match(await rows.innerText(), /Hết lượt/);
  await page.evaluate(async () => {
    const { getAll } = await import("/js/db.js");
    const card = (await getAll("cards")).find(c => c.variantId);
    await window.putFixture("cards", { ...card, status: "cancelled" });
  });
  await list();
  await click("Ngừng / Hết (3)");
  await rows.getByText("Đã hủy").click();
  await detail.waitFor();
  assert.match(await detail.innerText(), /Đã hủy/);
  await page.evaluate(async () => {
    const { getAll } = await import("/js/db.js");
    const card = (await getAll("cards")).find(c => c.variantId);
    await window.putFixture("cards", { ...card, saleTransactionId: "missing" });
  });
  await back();
  await rows.getByText("Đã hủy").click();
  await main.getByText(/Không thể đọc dữ liệu gói/).waitFor();
  assert.equal(await detail.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Existing records, expired and exhausted cards, usage history OK");
}
