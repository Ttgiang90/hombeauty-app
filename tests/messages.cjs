const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer, snapshot } = require("./server.cjs");
const server = testServer("HomMessagesTEST");

async function seed() {
  if ((await (await import("/js/db.js")).openDB()).name !== "HomMessagesTEST") throw Error("Wrong DB");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { saveAssistant, loadAssistant } = await import("/js/services/assistant.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { cards } = await import("/js/services/cards.js");
  const { today } = await import("/js/utils.js");
  const groupId = (await getCatalog()).serviceGroups[0].id;
  const services = [];
  for (const name of ["Gội dưỡng sinh", "Sấy tạo kiểu"]) {
    const { id } = await saveCatalogItem("services", { name, groupId, defaultPrice: 150000 });
    services.push({ serviceId: id });
  }
  const name = "Hà My TEST";
  const target = await saveCustomer({ name, reminder: "Tòa S101", phone: "0900000001" });
  const other = await saveCustomer({ name, reminder: "Tòa S102", phone: "0900000002" });
  const customerId = target.id;
  const businessDate = today();
  const linked = await appointments.createAppointment({ businessDate, startTime: "10:15", customerId, plannedServices: services });
  await appointments.createAppointment({ businessDate, startTime: "14:00", guestName: "Linh TEST" });
  const { card } = await cards.sellCard({ businessDate, customerId, ...services[0], purchasedSessions: 2, salePrice: 270000 });
  await cards.useCard({ businessDate, cardId: card.id, sessionsUsed: 1 });
  const { value } = await loadAssistant();
  const entry = (name, icon, text) => ({ name, id: crypto.randomUUID(), icon, text });
  value.posts.push(entry("Lịch trống trong tuần", "📅", "  Hẹn gặp bạn 🌸\n\nHôm Beauty\n"),
    entry("Chăm sóc tóc mùa đông", "🌿", "TEST"), entry("Bộ sưu tập màu mới", "🎨", "TEST"));
  for (const [name, code, icon] of [["Nhóm Cư dân", "#TEST01", "🌸"], ["Nhóm Làm đẹp", "", "💎"]]) {
    value.admins.push({ id: crypto.randomUUID(), name, code, icon });
  }
  value.personal.push(entry("Địa chỉ salon", "📍", "  Hôm TEST {địa chỉ}\n"),
    entry("Chăm sóc sau khi nhuộm", "🌿", "Chào {tên khách} ❤️\n\nMàu tóc mới của bạn thế nào rồi? Nếu cần tư vấn cách chăm sóc tóc tại nhà, cứ nhắn Hôm nhé!"),
    entry("Cảm ơn khách hàng", "💌", "Cảm ơn {tên khách}!"));
  value.business[0].text = "Chào {tên khách} 🌸\n\nHôm xác nhận lịch lúc {giờ} ngày {ngày}.\n✂️ {dịch vụ}\n\nHẹn gặp bạn tại Hôm!";
  value.business[1].text = "Hẹn {tên khách} lúc {giờ}\n✂️ {dịch vụ}";
  await saveAssistant(value, null);
  localStorage.setItem("hombeauty.assistant.tabs", JSON.stringify({ main: "setup", assistant: "posts", setup: "admins" }));
  return { target, other, linked, card, value };
}

async function run(page) {
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(require("./fixture-write.cjs"));
  await page.addInitScript(() => {
    window.copied = "TEST";
    navigator.clipboard.write = async ([item]) => {
      if (window.denied) throw Error("denied");
      window.copied = await (await item.getType("text/plain")).text();
    };
  });
  await page.clock.setFixedTime(new Date("2026-12-16T02:00:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const { target, other, linked, card, value } = await page.evaluate(seed);
  await page.reload();
  const main = page.locator("main");
  const modal = page.getByRole("dialog");
  const button = name => main.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const nav = route => page.click("nav [data-route=" + route + "]");
  const content = modal.getByLabel("Nội dung tin nhắn");
  const copy = async (expected, label = "Sao chép") => {
    await page.evaluate(() => window.copied = null);
    await click(label);
    await page.waitForFunction(() => window.copied !== null);
    assert.equal(await page.evaluate(() => window.copied), expected);
  };
  const close = async () => {
    await click("Đóng");
    await modal.waitFor({ state: "detached" });
  };
  const shot = async name => {
    if (process.env.SHOTS_098 && ["admin","detail"].includes(name)) {
      await page.locator(".toast").last().waitFor({ state: "hidden" });
      await page.evaluate(() => document.activeElement.blur());
      await page.screenshot({ path: "docs/v098/" + name + ".png" });
    }
    if (!process.env.MESSAGE_SHOTS) return;
    await page.locator(".toast").last().waitFor({ state: "hidden" });
    await page.evaluate(() => document.activeElement.blur());
    await page.screenshot({ path: "docs/v097/" + name + ".png" });
  };
  async function layout() {
    for (const width of [320, 375, 430, 768, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.evaluate(() => {
        for (const mode of ["dark", "light"]) {
          document.documentElement.dataset.mode = mode;
          for (const n of document.querySelectorAll("html, dialog, .customer-fields, .shortcut-settings, .record-actions")) {
            if (n.scrollWidth > n.clientWidth + 1) throw Error(n.className + " overflow " + innerWidth);
          }
          for (const n of document.querySelectorAll("dialog button, .assistant-tabs button, .shortcut-settings button, .record-actions button")) {
            if (n.offsetHeight && (n.offsetWidth < 44 || n.offsetHeight < 44)) throw Error("Small " + n.className);
          }
        }
      });
    }
  }

  const setup = "Thiết lập Trợ lý";
  const launch = "Mở phím tắt đăng bài";
  const names = ["🍑 Đăng nhóm & #1", "  Hôm + Mây  ", "✨ Chăm sóc ?2/3"];
  const input = main.getByLabel("Tên Phím tắt iPhone");
  const back = () => page.click("header [data-workspace-back]");
  const admin = i => main.locator(".assistant-open").nth(i).click();
  const links = () => page.evaluate(() => Object.keys(localStorage)
    .filter(k => k.startsWith("hombeauty.assistant.shortcut.v1.")).sort().map(k => [k.split(".").at(-1), JSON.parse(localStorage[k]).name]));
  const accept = () => page.once("dialog", d => d.accept());
  await page.evaluate(() => localStorage.setItem("hombeauty.assistant.shortcut",
    JSON.stringify({ name: "Cũ TEST", enabled: true })));
  await nav("assistant");
  await button(setup).waitFor();
  assert.equal(await button("Bài viết").getAttribute("aria-pressed"), "true");
  assert.equal(await button(launch).count(), 0);
  await click(setup);
  await layout();
  await shot("setup");
  assert.equal(await main.getByRole("switch").count(), 0);
  await admin(0);
  assert.equal(await input.inputValue(), "");
  assert.equal(await button("Chạy thử").isDisabled(), true);
  await input.fill(names[0]);
  await click("Chạy thử");
  await page.getByText(/Hãy mở Phím tắt trên iPhone/).waitFor();
  assert.equal(await page.evaluate(() => window.copied), "TEST");
  accept();
  await back();
  assert.deepEqual(await links(), []);
  for (let i = 0; i < names.length; i++) {
    if (i < 2) await admin(i);
    else {
      await click("Thêm Admin");
      await main.getByLabel("Tên Admin").fill("Mây TEST");
      await main.getByLabel(/Mã quảng cáo/).fill("#TEST03");
    }
    await input.fill(names[i]);
    await layout();
    if (!i) await shot("admin");
    await click("Lưu");
    await button("Admin").waitFor();
    assert.equal((await links()).length, i + 1);
  }
  await admin(0);
  await main.getByLabel("Tên Admin").fill("Cư dân TEST");
  await click("Lưu");
  await click("Sắp xếp");
  await click("Đưa xuống Cư dân TEST");
  await click("Lưu thứ tự");
  await button("Admin").waitFor();
  await page.reload();
  await nav("assistant");
  assert.equal(await button(launch).count(), 0);
  await shot("posts");
  await click(value.posts[0].name);
  await main.getByLabel("Sao chép cho Mây TEST").waitFor();
  assert.equal(await button(launch).count(), 0);
  await shot("detail");
  const admins = await page.evaluate(async () => (await (await import("/js/services/assistant.js")).loadAssistant()).value.admins);
  assert.deepEqual(admins.map(a => a.name), ["Nhóm Làm đẹp", "Cư dân TEST", "Mây TEST"]);
  for (const [i, item] of admins.entries()) {
    const text = (item.code ? item.code + "\n" : "") + value.posts[0].text;
    await copy(text, "Sao chép cho " + item.name);
    await click("Mở Phím tắt của " + item.name);
    assert.equal(await page.evaluate(() => window.copied), text);
    const request = await page.evaluate(async admin => {
      const { shortcutAction } = await import("/js/screens/shortcut.js");
      const urls = [];
      const open = shortcutAction(admin, () => {}, {
        navigator: { userAgent: "iPhone TEST" },
        location: { assign: url => urls.push(url) }
      });
      open();
      return [...urls];
    }, item);
    assert.deepEqual(request, ["shortcuts://run-shortcut?name=" + encodeURIComponent(names[[1,0,2][i]])]);
  }
  assert.equal(await page.evaluate(() => history.state.depth), 1);
  await back();
  await click(setup);
  await admin(0);
  assert.equal(await input.inputValue(), names[1]);
  await input.fill("");
  assert.equal(await button("Chạy thử").isDisabled(), true);
  await click("Lưu");
  await admin(2);
  accept();
  await click("Xóa");
  await button("Admin").waitFor();
  assert.deepEqual(await links(), [[value.admins[0].id, names[0]]]);
  await admin(1);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("hombeauty.assistant.shortcut.v1.")) throw Error("quota");
      set.call(this, key, value);
    };
  });
  await input.fill("TEST");
  await click("Lưu");
  await page.getByText(/Đã lưu Admin nhưng không lưu được Phím tắt/).waitFor();
  await back();
  await click(value.posts[0].name);
  assert.equal(await main.getByLabel(/Mở Phím tắt của/).count(), 0);
  await back();
  const start = await snapshot(page);
  await click("Tin nhắn");
  assert.equal(await button(launch).count(), 0);
  await shot("messages");
  await copy(value.personal[0].text, "Sao chép Địa chỉ salon");
  await click("Sao chép Cảm ơn khách hàng");
  const search = modal.getByLabel("Tìm khách hàng");
  await search.fill("toa s101");
  assert.equal(await modal.locator(".list-item").count(), 1);
  assert.equal(await modal.getByText("Tạo khách hàng mới").count(), 0);
  await search.fill("0900000002");
  await modal.getByText("Tòa S102").click();
  assert.equal(await content.inputValue(), "Cảm ơn Hà My TEST!");
  await content.fill("Xin chào 🌿\n".repeat(100));
  await page.evaluate(() => {
    const doc = document.documentElement;
    doc.style.setProperty("--keyboard", "310px");
    doc.style.setProperty("--editor-inset", "310px");
    if (document.querySelector(".message-dialog .btn-primary").getBoundingClientRect().bottom > innerHeight - 310) {
      throw Error("Composer behind keyboard");
    }
    doc.style.removeProperty("--keyboard");
    doc.style.removeProperty("--editor-inset");
  });
  await layout();
  await copy("Xin chào 🌿\n".repeat(100));
  await page.goBack();
  await modal.waitFor({ state: "detached" });
  await nav("customers");
  await main.locator("button.list-item").filter({ hasText: "S101" }).click();
  await click("Tin nhắn");
  await modal.getByText(/Chăm sóc sau khi nhuộm/).click();
  const expected = value.personal[1].text.replace("{tên khách}", target.name);
  assert.equal(await content.inputValue(), expected);
  await layout();
  await shot("profile");
  await content.fill(expected + " 💌");
  await copy(expected + " 💌");
  await close();
  await click("Tin nhắn");
  await modal.getByText(/Địa chỉ salon/).click();
  await page.evaluate(() => window.denied = true);
  await click("Sao chép");
  const manual = modal.getByLabel("Sao chép thủ công");
  assert.equal(await manual.inputValue(), value.personal[0].text);
  assert.equal(await manual.evaluate(n => n.readOnly), true);
  await page.evaluate(() => window.denied = false);
  await close();
  await nav("appointments");
  await main.locator("article.appointment-row.pending").last().locator(".appointment-open").click();
  await click("Tin nhắn");
  await click("Nhắc lịch hẹn");
  await copy("Hẹn Linh TEST lúc 14:00");
  await close();
  await page.locator("header [data-workspace-back]").click();
  await main.locator("article.appointment-row.pending").first().locator(".appointment-open").click();
  await main.getByText("Sử dụng gói", { exact: true }).waitFor();
  await shot("appointment-detail");
  await click("Tin nhắn");
  await click("Xác nhận lịch hẹn");
  const confirm = "Chào Hà My TEST 🌸\n\nHôm xác nhận lịch lúc 10:15 ngày 16/12/2026.\n✂️ Gội dưỡng sinh, Sấy tạo kiểu\n\nHẹn gặp bạn tại Hôm!";
  assert.equal(await content.inputValue(), confirm);
  await layout();
  await shot("appointment");
  await copy(confirm);
  await close();
  await nav("cards");
  await main.locator(".service-card").click();
  await click("Tin nhắn");
  const message = () => page.evaluate(async c => (await import("/js/services/cards.js")).cards.savedMessage(c.id, c.customerId), card);
  await content.waitFor();
  await layout();
  await shot("card");
  await copy(await message());
  assert.deepEqual(await snapshot(page), start);
  const blocked = async pattern => {
    await page.evaluate(() => window.copied = "guard");
    await click("Sao chép");
    await modal.getByText(pattern).waitFor();
    assert.equal(await page.evaluate(() => window.copied), "guard");
    await close();
  };
  await page.evaluate(async c => {
    const { cards } = await import("/js/services/cards.js");
    await cards.setLocked(c.saleTransactionId, true, (await cards.getCard(c.id)).updatedAt);
  }, card);
  await blocked(/đã thay đổi/);
  await click("Tin nhắn");
  assert.match(await content.inputValue(), /Đã khóa/);
  await copy(await message());
  await close();
  await page.evaluate(async c => {
    const { cards } = await import("/js/services/cards.js");
    await cards.setLocked(c.saleTransactionId, false, (await cards.getCard(c.id)).updatedAt);
    await cards.useCard({ businessDate: c.purchaseDate, cardId: c.id, sessionsUsed: 1 });
  }, card);
  await click("Tin nhắn");
  assert.match(await content.inputValue(), /Còn lại: 0 lượt/);
  await close();
  await nav("appointments");
  await main.locator("article.appointment-row.pending").first().locator(".appointment-open").click();
  await click("Tin nhắn");
  await click("Nhắc lịch hẹn");
  await content.waitFor();
  await page.evaluate(async row => (await import("/js/services/appointments.js")).appointments.cancelAppointment(row.id, row.updatedAt), linked);
  await blocked(/không còn chờ/);
  await nav("assistant");
  await click("Sao chép Cảm ơn khách hàng");
  await modal.getByText("Tòa S102").click();
  await content.waitFor();
  await page.evaluate(async c => {
    await (await import("/js/services/customers.js")).saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, name: "Mây {tên khách} $&" });
  }, other);
  await blocked(/đã thay đổi/);
  await click("Sao chép Cảm ơn khách hàng");
  await modal.getByText("Tòa S102").click();
  assert.equal(await content.inputValue(), "Cảm ơn Mây {tên khách} $&!");
  await page.evaluate(c => window.putFixture("customers", { ...c, deletedAt: new Date().toISOString() }), other);
  await blocked(/không còn khả dụng/);
  await page.evaluate(c => window.putFixture("customers", { ...c, deletedAt: new Date().toISOString() }), target);
  await click("Sao chép Cảm ơn khách hàng");
  await modal.getByText("Chưa có hồ sơ khách hàng").waitFor();
  assert.equal(await modal.locator(".list-item").count(), 0);
  await close();
  await click("Thêm tin nhắn");
  const editor = main.locator(".assistant-editor textarea");
  await editor.fill("Chào !");
  await editor.evaluate(n => n.setSelectionRange(5, 5));
  await click("Tên khách");
  assert.equal(await editor.inputValue(), "Chào {tên khách}!");
  assert.deepEqual(errors, []);
  console.log("Assistant TEST: shortcut, contextual previews, picker, drafts, stale data and 16 stores OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser, page;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    page = await testPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await run(page);
  } catch (error) {
    console.error(error);
    if (page) console.error((await page.locator("body").innerText()).slice(-600));
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
