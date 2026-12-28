const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer, snapshot } = require("./server.cjs");

const server = testServer("HomBeautySmartTEST");
async function seed() {
  const { openDB } = await import("/js/db.js");
  if ((await openDB()).name !== "HomBeautySmartTEST") throw Error("Wrong DB");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer, customers, serviceKey } = await import("/js/services/customers.js");
  const { cards } = await import("/js/services/cards.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { today } = await import("/js/utils.js");
  const { shiftDay } = await import("/js/services/report-period.js");
  const day = n => shiftDay(today(), n);
  const { serviceGroups } = await getCatalog();
  const groupId = serviceGroups[0].id;
  const { id: customerId } = await saveCustomer({ name: "Mai Anh TEST", phone: "0900000001", note: "Đã quét mặt" });
  const other = await saveCustomer({ name: "Thu Hà TEST", phone: "0900000002" });
  const choices = [];
  let old;
  for (const name of ["Gội thư giãn", "Sấy", "Hấp tóc", "Cắt mái", "Ủ dưỡng", "Tạo kiểu", "Massage", "Gội cũ", "Gội sâu"]) {
    const service = await saveCatalogItem("services", { name, groupId, defaultPrice: 80000 });
    choices.push({ serviceId: service.id });
    if (name === "Gội cũ") old = service;
  }
  const variant = await saveCatalogItem("serviceVariants", { ...choices[0], name: "Dài", defaultPrice: 95000 });
  const hair = { ...choices[0], variantId: variant.id };
  const sale = { businessDate: day(-12), serviceId: choices[8].serviceId, purchasedSessions: 6, salePrice: 820000 };
  const { card } = await cards.sellCard({ ...sale, customerId });
  await cards.sellCard({ ...sale, ...choices[2], customerId: other.id });
  await createIncome({ businessDate: day(-30), items: [choices[8]] });
  await createIncome({ businessDate: day(1), items: [choices[8]], customerId });
  const gone = await createIncome({ businessDate: today(), items: [choices[8]], customerId });
  await maintenance.deleteRecord("income", gone.transaction.id, gone.transaction.updatedAt);
  await createIncome({ businessDate: day(-29), items: [hair, ...choices.slice(1, 7)] });
  await createIncome({ businessDate: day(-4), customerId, receivedAmount: 190000,
    items: [{ ...hair, quantity: 2, unitPrice: 75000 }, choices[7]], note: "Ghi chú cũ" });
  await cards.useCard({ businessDate: day(-1), cardId: card.id, upgrade: choices[1], surcharge: 30000 });
  await saveCatalogItem("services", { id: old.id, expectedUpdatedAt: old.updatedAt, isActive: false });
  const { frequency } = await customers.incomeDirectory();
  if (frequency.has(serviceKey(choices[8])) || frequency.get(serviceKey(choices[1])) !== 2 ||
      frequency.get(serviceKey(hair)) !== 2) throw Error("Invalid 30-day count");
  const discounted = await saveCustomer({ name:"Giảm giá TEST",phone:"0900000003" });
  await createIncome({businessDate:day(-40),customerId:discounted.id,
    items:[{...hair,quantity:2,unitPrice:75000}],receivedAmount:110000});
  return { variant, today: today() };
}

async function run(browser) {
  const page = await testPage(browser, { viewport: {width:390,height:844}, isMobile:true, hasTouch:true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const { variant, today } = await page.evaluate(seed);
  await page.context().setOffline(true);
  await page.reload();
  const main = page.locator("main");
  const click = text => main.getByText(text, {exact:true}).click();
  const nav = route => page.click(".bottom-nav [data-route=" + route + "]");
  const mark = main.getByRole("img", {name:"Đã đăng ký nhận diện khuôn mặt"});
  const accept = () => page.once("dialog", d => d.accept());
  async function checkScreen(name) {
    await page.locator(".toast").last().waitFor({state:"hidden"});
    for (const width of [320,375,430,768,1024,390]) {
      await page.setViewportSize({ width, height: width >= 768 ? 1024 : 844 });
      assert.ok(await page.evaluate(() => {
        scrollTo(0,0);
        return document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("main .record-actions button, .package-tabs button, .frequent-services button, .income-context button")]
            .every(b => !b.offsetWidth || b.offsetWidth >= 44 && b.offsetHeight >= 44);
      }), name + " " + width);
      if (process.env.SMART_SHOTS && (width === 390 || width === 768 && name === "income")) {
        await page.screenshot({ path: process.env.SMART_SHOTS + "/" + name + "-" + width + ".png" });
      }
    }
  }
  await nav("cards");
  await main.locator(".service-card").first().waitFor();
  await checkScreen("cards");
  await click("Thu Hà TEST");
  page.once("dialog", d => d.dismiss());
  await click("Vô hiệu hóa");
  accept();
  await click("Vô hiệu hóa");
  await main.getByText("Mở khóa thẻ").waitFor();
  assert.equal(await main.getByText("Sử dụng gói").count(), 0);
  await checkScreen("locked");
  await page.click("header [data-workspace-back]");
  await click("Ngừng / Hết (1)");
  await checkScreen("inactive");
  await click("Thu Hà TEST");
  await main.getByText("Mở khóa thẻ").waitFor();
  await nav("customers");
  await click("Mai Anh TEST");
  await click("Sửa hồ sơ");
  const face = main.getByLabel("Đã đăng ký nhận diện khuôn mặt");
  assert.equal(await face.isChecked(), false);
  await face.check();
  await checkScreen("edit");
  await click("Lưu hồ sơ");
  await mark.waitFor();
  assert.equal(await main.locator(".rank-tag").first().innerText(), "Quay lại");
  assert.equal(await main.locator(".customer-stat-value").first().innerText(), "1.040.000 ₫");
  await checkScreen("profile");
  const file = await page.evaluate(async () => (await (await import("/js/services/backup.js")).createBackup()).text());
  await nav("cards");
  await click("Ngừng / Hết (1)");
  await click("Thu Hà TEST");
  accept();
  await click("Mở khóa thẻ");
  await main.getByText("Sử dụng gói").waitFor();
  const restored = await page.evaluate(async text => {
    const { prepareRestore } = await import("/js/services/restore.js");
    const { getAll } = await import("/js/db.js");
    const { saveCustomer } = await import("/js/services/customers.js");
    const customer = (await getAll("customers")).find(c => c.faceRegistered);
    await saveCustomer({ id: customer.id, expectedUpdatedAt: customer.updatedAt, faceRegistered: false });
    const plan = await prepareRestore(new File([text], "TEST.json"));
    await plan.apply();
    return (await getAll("cards")).some(c => c.locked) && (await getAll("customers")).some(c => c.faceRegistered);
  }, file);
  assert.equal(restored, true);
  await page.reload();
  await nav("customers");
  await mark.waitFor();
  await checkScreen("customers");
  await click("Mai Anh TEST");
  await click("Ghi thu");
  await mark.waitFor();
  await click("Đổi khách");
  await main.locator(".list-item .face-mark").waitFor();
  assert.equal(await main.locator(".list-item:has(.face-mark) .rank-tag").innerText(), "Quay lại");
  await checkScreen("picker");
  await click("Mai Anh TEST");
  await main.getByText(/Lặp hóa đơn/).waitFor();
  assert.equal(await main.locator(".picked-customer .rank-tag").innerText(), "Quay lại");
  const context = main.locator(".income-context");
  assert.match(await context.innerText(), /Lặp hóa đơn \d{2}\/\d{2}\/\d{4} — 190K/);
  const quick = main.locator(".frequent-services button");
  assert.equal(await quick.count(), 6);
  assert.doesNotMatch((await quick.allInnerTexts()).join(), /Gội cũ|Gội sâu/);
  assert.ok(await main.getByLabel("Nhóm dịch vụ").isHidden());
  await page.evaluate(async variant => {
    const { saveCatalogItem } = await import("/js/services/catalog.js");
    await saveCatalogItem("serviceVariants", {id:variant.id, expectedUpdatedAt:variant.updatedAt, defaultPrice:110000});
  }, variant);
  const before = await snapshot(page);
  const repeat = context.locator("button");
  const actual = main.getByLabel("Thực thu (đ)");
  await main.locator(".frequent-services").getByText("Sấy").click();
  const reset = main.getByText("Dùng tổng giá dịch vụ", {exact:true});
  assert.equal(await reset.isHidden(), true);
  await actual.fill("80000");
  assert.equal(await reset.isVisible(), true);
  await actual.fill("64000");
  await main.locator(".entry-notes summary").click();
  await main.locator("textarea").fill("Bản nháp TEST");
  await main.locator(".entry-notes summary").click();
  const dialog = page.waitForEvent("dialog");
  const replacing = repeat.click();
  const warning = await dialog;
  assert.match(warning.message(), /ngừng hoạt động.*Gội cũ.*Thay thế/s);
  await warning.dismiss();
  await replacing;
  assert.match(await main.locator(".entry-line").innerText(), /Sấy/);
  accept();
  await repeat.click();
  await main.locator(".entry-line").getByText("Gội thư giãn · Dài").waitFor();
  assert.equal(await main.getByLabel("Số lượng", {exact:true}).inputValue(), "2");
  assert.equal(await main.getByLabel("Đơn giá (đ)").inputValue(), "75.000");
  assert.equal(await actual.inputValue(), "150.000");
  assert.equal(await main.locator("textarea").inputValue(), "Bản nháp TEST");
  assert.equal(await main.getByLabel("Ngày giao dịch").inputValue(), today.split("-").reverse().join("/"));
  await actual.fill("64000");
  await click("Dùng tổng giá dịch vụ");
  assert.equal(await reset.isHidden(), true);
  assert.equal(await actual.inputValue(), "150.000");
  await checkScreen("income");
  page.once("dialog", d => d.dismiss());
  await nav("cards");
  assert.equal(await actual.inputValue(), "150.000");
  assert.deepEqual(await snapshot(page), before);
  await click("Đổi khách");
  await click("Khách lẻ");
  assert.equal(await context.innerText(), "");
  await click("Đổi khách");
  await main.getByLabel("Tìm khách hàng",{exact:true}).fill("0900000003");
  await main.locator("button.list-item").filter({hasText:"Giảm giá TEST"}).click();
  assert.match(await context.innerText(),/Lặp lại lần trước — 110K/);
  const prompts = [];
  const agree = d => { prompts.push(d.message()); return d.accept(); };
  page.on("dialog",agree);
  await repeat.click();
  await page.waitForFunction(() => document.querySelector(".amount-input")?.value==="110.000");
  page.off("dialog",agree);
  assert.match(prompts.at(-1), /Áp dụng lại giảm giá/);
  assert.equal(await actual.inputValue(),"110.000");
  const qty = main.getByLabel("Số lượng",{exact:true});
  await qty.fill("3");
  assert.equal(await actual.inputValue(),"185.000");
  await quick.filter({hasText:"Sấy"}).click();
  assert.equal(await actual.inputValue(),"265.000");
  await main.getByLabel("Bỏ dịch vụ",{exact:true}).last().click();
  assert.equal(await actual.inputValue(),"185.000");
  await main.getByLabel("Đơn giá (đ)").fill("10000");
  assert.equal(await actual.inputValue(),"0");
  await qty.fill("6");
  assert.equal(await actual.inputValue(),"20.000");
  await actual.fill("12000");
  await qty.fill("7");
  assert.equal(await actual.inputValue(),"12.000");
  await reset.click();
  assert.equal(await actual.inputValue(),"70.000");
  assert.deepEqual(errors, []);
  console.log("Offline TEST: lock confirmation, face flag, frequent services, repeat, draft and responsive views OK");
}

server.listen(0,"127.0.0.1", async () => {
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
