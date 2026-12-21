const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");

const server = testServer("HomAssistantTEST");
const viewport = { width: 390, height: 844 };
const example = "  Chào bạn ❤️\n\nHẹn gặp lại!  \n";
async function seed() {
  const { saveCustomer } = await import("/js/services/customers.js");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { today } = await import("/js/utils.js");
  const customerId = (await saveCustomer({ name: "Mai Anh" })).id;
  const groupId = (await getCatalog()).serviceGroups[0].id;
  const plannedServices = [];
  for (const name of ["Gội đầu", "Chăm sóc tóc"]) {
    const { id } = await saveCatalogItem("services", { groupId, name, defaultPrice: 50000 });
    plannedServices.push({ serviceId: id });
  }
  const businessDate = today();
  for (const [i, startTime] of ["08:00", "10:30", "14:00", "16:30", "18:00"].entries()) {
    const appointment = await appointments.createAppointment({ businessDate, startTime,
      ...(!i || i === 1 ? { customerId } : { guestName: ["", "", "Hà My", "Thảo", "Phương"][i] }),
      plannedServices: i === 1 ? plannedServices : [] });
    if (!i) await createIncome({ businessDate, customerId, items: [plannedServices[0]],
      appointmentId: appointment.id, expectedAppointmentUpdatedAt: appointment.updatedAt });
    if (i === 4) await appointments.cancelAppointment(appointment.id, appointment.updatedAt);
  }
}

// Chromium has no iOS keyboard. Exercise the app's actual viewport event
// handlers while varying height independently from vertical viewport panning.
async function typing(page, personal) {
  await page.setViewportSize({ width: 375, height: 667 });
  const body = page.locator(".assistant-editor textarea");
  const viewport = (inset, offset = 0) => page.evaluate(([inset, offset]) => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: innerHeight - inset },
      offsetTop: { configurable: true, value: offset }
    });
    visualViewport.dispatchEvent(new Event(offset ? "scroll" : "resize"));
    const dock = document.querySelector("main .action-dock").getBoundingClientRect();
    if (inset && dock.bottom !== innerHeight - inset + offset) throw Error("Dock position");
  }, [inset, offset]);
  for (const value of ["Chào bạn", "Một dòng dài có dấu ❤️\n".repeat(100)]) {
    await body.fill(value);
    await viewport(310);
    const before = await body.evaluate(node => {
      window.editorBody = node;
      node.setSelectionRange(node.value.length - 3, node.value.length - 3);
      node.scrollTop = node.scrollHeight;
      scrollTo(0, document.body.scrollHeight);
      return [node.offsetHeight, node.selectionStart, document.body.scrollHeight, scrollY];
    });
    await viewport(310, 60);
    if (personal) assert.deepEqual(await page.evaluate(() => [document.body.scrollHeight, scrollY]), before.slice(2));
    await page.keyboard.insertText("ừ");
    await viewport(0);
    assert.deepEqual(await body.evaluate(node => [
      node === window.editorBody && document.activeElement === node,
      node.offsetHeight, node.selectionStart, node.selectionEnd, node.value
    ]), [true, before[0], before[1] + 1, before[1] + 1, value.slice(0, -3) + "ừ" + value.slice(-3)]);
  }
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
    delete window.editorBody;
  });
  await page.setViewportSize({width:390, height:844});
}

async function run(page, url) {
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-14T02:00:00Z"));
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(seed);
  await page.reload();
  await page.locator(".month-summary").waitFor();
  const main = page.locator("main");
  const click = name => main.getByRole("button", { name, exact: true }).click();
  const open = async () => {
    await page.locator("nav [data-route=assistant]").click();
    await main.locator(".assistant-tabs").waitFor();
  };
  const back = () => page.click("header [data-workspace-back]");
  const nav = route => page.locator("nav [data-route=" + route + "]").click();
  const names = () => main.locator(".assistant-open > span:nth-child(2)").allTextContents();
  const answer = accept => page.once("dialog", d => accept ? d.accept() : d.dismiss());
  async function shot(name) {
    if (!process.env.SHOT) return;
    await page.locator(".toast").last().waitFor({ state: "hidden" });
    await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
    await page.screenshot({ path: "docs/v0841/" + name + ".png" });
    if (name === "personal") {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.evaluate(() => Object.assign(document.documentElement.dataset, { theme: "pink", mode: "dark" }));
      await page.screenshot({ path: "docs/v0841/tablet.png" });
      await page.evaluate(() => Object.assign(document.documentElement.dataset, { theme: "olive", mode: "light" }));
      await page.setViewportSize(viewport);
    }
  }
  async function copy(button, expected) {
    await page.evaluate(() => { window.copied = null; });
    await button.click();
    await page.waitForFunction(() => window.copied !== null);
    assert.equal(await page.evaluate(() => window.copied), expected);
  }
  // Capture the actual ClipboardItem, including its asynchronous Blob.
  await page.evaluate(() => {
    navigator.clipboard.write = async ([item]) => {
      window.copied = await (await item.getType("text/plain")).text();
    };
  });
  await open();
  assert.deepEqual(await names(), []);
  assert.deepEqual(await main.locator(".assistant-tabs button").allInnerTexts(),
    ["Bài viết", "Tin nhắn", "Kỹ thuật", ""]);
  assert.equal(await main.locator(".assistant-tabs > button").getAttribute("aria-label"), "Thiết lập Trợ lý");
  assert.equal(await main.locator("[aria-pressed=true]").last().innerText(), "Bài viết");
  assert.equal(await page.locator("header [data-workspace-back]").count(), 0);
  await nav("appointments");
  await click("Tuần");
  await page.click("header [data-route=reports]");
  await page.goBack();
  assert.equal(await main.getByText("Tuần", { exact: true }).getAttribute("aria-pressed"), "true");
  await click("Ngày");
  await main.locator(".appointment-row.completed").waitFor();
  await open();
  await click("Tin nhắn");
  const save = async () => {
    await click("Lưu");
    await main.locator(".assistant-editor").waitFor({ state: "detached" });
  };
  async function add(label, name, value, emoji) {
    await click("Thêm " + label);
    await main.getByLabel("Tên " + label).fill(name);
    assert.equal(await main.locator(".assistant-symbols").isVisible(), false);
    await click("Đổi biểu tượng");
    await click(emoji);
    await main.locator(label === "Admin" ? ".assistant-editor > label input" : "textarea").fill(value);
    await save();
  }
  async function sort() {
    const labels = await names();
    await click("Sắp xếp");
    await main.locator(".assistant-row").first().getByLabel(/Đưa xuống/).click();
    await click("Lưu thứ tự");
    await main.locator(".assistant-tabs").waitFor();
    assert.deepEqual((await names()).slice(0, 2).map(n => n.slice(0, 5)), labels.slice(0, 2).reverse().map(n => n.slice(0, 5)));
  }
  await add("tin nhắn", "Địa chỉ salon", example, "📍");
  await add("tin nhắn", "Lời chào", example, "💌");
  await sort();
  for (const [name, emoji] of [["Hướng dẫn chăm sóc tóc", "🌿"], ["Cảm ơn khách hàng", "❤️"], ["Giờ mở cửa", "🕒"]])
    await add("tin nhắn", name, example, emoji);
  await shot("personal");
  await copy(main.getByLabel("Sao chép Lời chào"), example);
  await click("Lời chào");
  await typing(page, true);
  await main.locator("textarea").fill("Sửa");
  answer(false);
  await nav("calendar");
  assert.equal(await main.locator("textarea").inputValue(), "Sửa");
  answer(false);
  await nav("cards");
  assert.equal(await main.locator("textarea").inputValue(), "Sửa");
  await click("Đổi biểu tượng");
  await main.getByLabel("Emoji khác").fill("🫶🏻");
  await save();
  await copy(main.getByLabel("Sao chép Lời chào"), "Sửa");
  await click("Lời chào");
  answer(true);
  await click("Xóa");
  await main.locator(".assistant-tabs").waitFor();
  await click("Thiết lập Trợ lý");
  assert.deepEqual(await main.locator(".assistant-secondary button").allTextContents(), ["Admin", "Nghiệp vụ"]);
  await click("Nghiệp vụ");
  assert.deepEqual(await names(), ["Xác nhận lịch hẹn", "Nhắc lịch hẹn", "Thông báo Gói","Chăm sóc sau dịch vụ hóa chất","Nhắc sử dụng quà tặng","Nhắc quyền lợi sắp hết hạn"]);
  await shot("business");
  await click("Xác nhận lịch hẹn");
  await shot("editor");
  const text = main.locator("textarea");
  const original = await text.inputValue();
  await text.fill("{sai}");
  await click("Lưu");
  await page.getByText(/Trường không hợp lệ/).last().waitFor();
  assert.equal(await text.inputValue(), "{sai}");
  await text.fill("Chào ");
  await click("Tên khách");
  assert.match(await main.locator(".assistant-preview").innerText(), /Chào An/);
  await text.fill("Chào {tên khách} lúc {giờ}\n✂️ {dịch vụ}");
  await save();
  await back();
  await click("Bài viết");
  await add("bài viết", "Chăm sóc tóc", example, "🌿");
  await add("bài viết", "Lịch trống trong tuần", example, "📅");
  await sort();
  await add("bài viết", "Bộ sưu tập mới", example, "📸");
  await shot("posts");
  await click("Thiết lập Trợ lý");
  await click("Admin");
  for (const [name, code, glyph] of [["Nhóm Hoa Mai", "", "🌸"], ["Nhóm Lá", "#TEST01", "🍀"], ["Nhóm Sao", "#TEST02", "⭐"]])
    await add("Admin", name, code, glyph);
  await sort();
  await shot("admins");
  await back();
  await click("Chăm sóc tóc");
  await shot("versions");
  await page.locator("header [data-route=reports]").dispatchEvent("click");
  await main.locator(".rp-summary").waitFor();
  assert.equal(await page.evaluate(() => history.state.depth), 2);
  await page.goBack();
  await main.getByLabel("Sao chép cho Nhóm Lá").waitFor();
  assert.equal(await page.evaluate(() => history.state.depth), 1);
  await page.locator("header [data-route=more]").dispatchEvent("click");
  await page.locator("header .active").click();
  await main.getByLabel("Sao chép cho Nhóm Lá").waitFor();
  await copy(main.getByLabel("Sao chép cho Nhóm Lá"), "#TEST01\n" + example);
  const other = await page.context().newPage();
  await other.bringToFront();
  await page.bringToFront();
  await other.close();
  await copy(main.getByLabel("Sao chép cho Nhóm Hoa Mai"), example);
  assert.equal(await main.locator(".assistant-title strong").innerText(), "Chăm sóc tóc");
  await click("Sửa nội dung gốc");
  await typing(page, false);
  await main.locator("textarea").fill(example);
  await main.getByLabel("Tên bài viết").fill("Bài gốc");
  await save();
  await back();
  await click("Thiết lập Trợ lý");
  await click("Admin");
  await main.locator(".assistant-open").first().click();
  await main.getByLabel(/Mã quảng cáo/).fill("#TEST03");
  await save();
  await back();
  for (const name of ["Bài gốc", "Bộ sưu tập mới"]) {
    await click(name);
    await copy(main.getByLabel("Sao chép cho Nhóm Lá"), "#TEST03\n" + example);
    await back();
  }
  await click("Thiết lập Trợ lý");
  await click("Admin");
  await main.locator(".assistant-open").first().click();
  answer(true);
  await click("Xóa");
  await main.locator(".assistant-tabs").waitFor();
  await back();
  assert.equal((await names()).length, 3);
  await click("Bộ sưu tập mới");
  await click("Sửa nội dung gốc");
  answer(true);
  await click("Xóa");
  await main.locator(".assistant-tabs").waitFor();
  await click("Thiết lập Trợ lý");
  await click("Admin");
  await click("Nghiệp vụ");
  assert.equal((await names()).length, 6);
  await nav("appointments");
  const tools = main.locator(".appointment-copy");
  await tools.first().waitFor();
  assert.equal(await tools.count(), 3);
  assert.equal(await main.locator("button button").count(), 0);
  const before = await snapshot(page);
  await copy(tools.first().getByLabel(/xác nhận/), "Chào Mai Anh lúc 10:30\n✂️ Gội đầu, Chăm sóc tóc");
  await copy(tools.nth(1).getByLabel(/xác nhận/), "Chào Hà My lúc 14:00");
  assert.equal(await tools.count(), 3);
  assert.deepEqual(await snapshot(page), before);
  await main.locator("article.appointment-row.pending").first().locator(".appointment-open").click();
  await copy(tools.getByLabel(/nhắc/), "Hôm nhắc bạn có lịch hẹn lúc 10:30 ngày 14/12/2026 nhé ❤️\n\n✂️ Gội đầu, Chăm sóc tóc\n\nHẹn gặp bạn tại Hôm!");
  await click("Sửa lịch");
  await main.getByLabel("Giờ hẹn").fill("11:45");
  await page.evaluate(() => window.copied = null);
  await click("Lưu lịch hẹn");
  await tools.first().waitFor();
  assert.equal(await page.evaluate(() => window.copied), null);
  await copy(tools.first().getByLabel(/xác nhận/), "Chào Mai Anh lúc 11:45\n✂️ Gội đầu, Chăm sóc tóc");
  await open();
  await click("Thiết lập Trợ lý");
  await click("Xác nhận lịch hẹn");
  answer(true);
  await click("Khôi phục mặc định");
  assert.equal(await text.inputValue(), original);
  await save();
  await page.context().setOffline(true);
  await page.reload();
  await page.locator(".month-summary").waitFor();
  await open();
  assert.equal(await main.locator("[aria-pressed=true]").last().innerText(), "Bài viết");
  await click("Thiết lập Trợ lý");
  assert.equal(await main.locator("[aria-pressed=true]").last().innerText(), "Nghiệp vụ");
  await click("Admin");
  assert.equal(await main.locator("[aria-pressed=true]").last().innerText(), "Admin");
  assert.equal((await names()).length, 2);
  await back();
  await click("Tin nhắn");
  assert.equal((await names()).length, 4);
  await page.evaluate(() => navigator.clipboard.write = async () => { throw Error("denied"); });
  await main.getByLabel("Sao chép Địa chỉ salon").click();
  await page.getByText(/Không thể sao chép/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Assistant UI: navigation, CRUD, sorting, clipboard, appointments, drafts and offline restart OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser, page;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    page = await testPage(await browser.newContext({ viewport, isMobile: true }));
    await run(page, "http://127.0.0.1:" + server.address().port);
  } catch (error) {
    console.error(error);
    if (page) console.error((await page.locator("body").innerText()).slice(-600));
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
