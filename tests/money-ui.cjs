const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");

const server = testServer("HomBeautyMoneyTEST");

async function run(browser) {
  const page = await testPage(browser, { viewport: { width: 390, height: 844 }, locale: "vi-VN" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await page.locator(".month-summary").waitFor();
  await page.context().setOffline(true);
  const nav = route => page.click('nav [data-route="' + route + '"]');
  const click = text => page.locator("main").getByText(text, {exact: true}).click();
  const quick = kind => page.click('[data-quick-finance="' + kind + '"]');
  await quick("expense");
  const amount = page.getByLabel("Số tiền chi (đ)");
  const select = (start, end = start) => amount.evaluate((el, [a,b]) => el.setSelectionRange(a,b), [start,end]);
  const paste = async text => {
    await page.evaluate(value => navigator.clipboard.writeText(value), text);
    await amount.press("Control+v");
  };
  const state = () => amount.evaluate(el => [el.value, el.selectionStart, el.validity.valid]);
  assert.equal(await amount.getAttribute("inputmode"), "none");
  await amount.focus();
  assert.deepEqual(await state(), ["",0,false]);
  await page.locator(".money-pad").waitFor();
  assert.equal(await page.locator(".money-pad").count(),1);
  await page.locator(".money-pad").getByText("2",{exact:true}).click();
  const key = page.locator('.money-pad button:has-text("K")');
  const position = await key.boundingBox();
  await key.click();
  assert.equal(await amount.inputValue(),"2.000");
  assert.deepEqual(await key.boundingBox(),position);
  await key.click();
  assert.deepEqual(await state(),["2.000.000",9,true]);
  assert.ok(await amount.evaluate(n=>n===document.activeElement));
  const pad=page.locator(".money-pad");
  await pad.getByLabel("Xóa một chữ số").click();
  assert.equal(await amount.inputValue(),"200.000");
  await pad.getByText("Xóa hết").click();
  for (const digit of "1500") await pad.getByText(digit,{exact:true}).click();
  await key.click();
  assert.equal(await amount.inputValue(),"1.500.000");
  assert.ok(await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    return rect("[data-money]").bottom<=rect(".action-dock").top &&
      rect(".action-dock").bottom<=rect(".money-pad").top+1;
  }));
  await pad.getByText("Hoàn tất").click();
  assert.equal(await pad.count(),0);
  await amount.fill("");
  await amount.press("0");
  assert.deepEqual(await state(), ["0",1,true]);
  await amount.press("Backspace");
  assert.deepEqual(await state(), ["",0,false]);
  await amount.pressSequentially("1250000");
  assert.deepEqual(await state(), ["1.250.000",9,true]);
  await amount.blur();
  assert.equal(await amount.inputValue(), "1.250.000");
  await amount.focus();
  await select(3,4);
  await amount.press("9");
  assert.deepEqual(await state(), ["1.290.000",4,true]);
  await amount.press("Backspace");
  assert.deepEqual(await state(), ["120.000",2,true]);
  await amount.press("5");
  assert.deepEqual(await state(), ["1.250.000",4,true]);
  await select(6);
  await amount.press("Backspace");
  assert.equal(await amount.inputValue(), "125.000");
  await select(3);
  await amount.press("Delete");
  assert.equal(await amount.inputValue(), "12.500");
  await select(1,4);
  await paste("234");
  assert.deepEqual(await state(), ["123.400",5,true]);
  await amount.selectText();
  await paste("1.250.001");
  assert.equal(await amount.inputValue(), "1.250.001");
  await amount.selectText();
  await paste("12.34");
  assert.equal(await amount.inputValue(), "1.250.001");
  assert.equal((await state())[2], false);
  for (const bad of ["-100","12.34","5e3","100,5","9007199254740992"]) {
    await amount.fill(bad);
    assert.equal((await state())[2], false, bad);
    assert.equal(await amount.inputValue(), bad);
  }
  await amount.fill("9007199254740991");
  assert.deepEqual(await state(), ["9.007.199.254.740.991",21,true]);
  await amount.selectText();
  await paste("1250001");
  await page.locator("main select").selectOption({index:1});
  await click("Lưu khoản chi");
  const daily = page.locator(".calendar-day .calendar-day-expense");
  await daily.waitFor();
  assert.equal(await daily.innerText(), "1,25M");
  assert.equal((await snapshot(page)).expenses[0].amount, 1250001);
  for (const width of [320,390,768]) {
    await page.setViewportSize({width, height:844});
    const [lines, fits] = await daily.evaluate(el => [
      Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight)),
      el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth
    ]);
    console.log("1.250.001 at", width, "px:", lines, "lines");
    assert.ok(fits);
    if (width === 320 && process.env.APPEARANCE_SHOTS) {
      await page.locator(".toast").last().waitFor({state:"detached"});
      await page.screenshot({path: process.env.APPEARANCE_SHOTS + "/long-320.png"});
    }
  }
  await page.setViewportSize({width:390, height:844});
  await click("Chi tiết");
  await page.locator(".transaction-view").waitFor();
  assert.equal(await page.locator("main form").count(), 0);
  await page.locator("header [data-route=more]").dispatchEvent("click");
  await page.click("header .active");
  await click("Sửa");
  assert.equal(await amount.inputValue(), "1.250.001");
  await page.locator(".entry-notes summary").click();
  await page.locator("main textarea").fill("Chỉ sửa ghi chú");
  await click("Lưu thay đổi");
  await daily.waitFor();
  assert.equal((await snapshot(page)).expenses[0].amount, 1250001);

  await page.click("header [data-route=more]");
  await page.click("[data-route=service-catalog]");
  await page.locator(".catalog-row").first().click();
  await page.getByText("+ Thêm dịch vụ", {exact:true}).first().click();
  await page.locator("form [name=name]").fill("Gội TEST");
  const price = page.locator("form [name=price]");
  await price.fill("1250000");
  assert.equal(await price.inputValue(), "1.250.000");
  await click("Lưu");
  const service = page.locator("main").getByText("Gội TEST", {exact:true}).locator("..");
  await service.getByText(/1,25M/).waitFor();
  await service.click();
  await click("Sửa");
  await price.fill("01250000");
  assert.equal(await price.inputValue(), "1.250.000");
  assert.equal(await page.locator("form [name=order][data-money]").count(), 0);
  await click("Hủy"); // An equivalent VND value must not trigger a discard prompt.
  await page.locator("main .list-item-title").filter({hasText:"Gội TEST"}).waitFor();
  await nav("calendar");
  await quick("income");
  await page.getByLabel("Tìm dịch vụ").click();
  await page.locator("button.list-item").filter({hasText:"Gội TEST"}).getByText("1,25M").waitFor();
  await click("Gội TEST");
  const qty = page.getByLabel("Số lượng", {exact:true});
  await qty.fill("1000");
  assert.equal(await qty.inputValue(), "1000");
  await qty.fill("2");
  const unit = page.getByLabel("Đơn giá (đ)");
  await unit.fill("");
  assert.equal(await page.getByLabel("Thực thu (đ)").inputValue(),"");
  await unit.click();
  await unit.fill("1250");
  await page.locator('.money-pad button:has-text("K")').click();
  assert.equal(await unit.inputValue(),"1.250.000");
  const actual = page.getByLabel("Thực thu (đ)");
  assert.equal(await actual.inputValue(), "2.500.000");
  await actual.fill("2350000");
  await click("Lưu khoản thu");
  const income = page.locator(".calendar-day .calendar-day-income");
  await income.waitFor();
  assert.equal(await income.innerText(), "2,35M");
  assert.equal(await page.locator(".calendar-day:not(.selected) [class^=calendar-day-]:not(.calendar-day-number)").count(), 0);
  assert.match(await page.locator(".month-summary").innerText(), /2\.350\.000\s*₫/);
  await page.locator(".daily-record").filter({ hasText: "Gội TEST" }).getByText("Chi tiết").click();
  await click("Sửa");
  assert.equal(await actual.inputValue(), "2.350.000");
  assert.equal(await page.getByLabel("Đơn giá (đ)").inputValue(), "1.250.000");
  await page.locator(".entry-notes summary").click();
  await page.locator("main textarea").fill("Giữ thực thu");
  await click("Lưu thay đổi");
  await income.waitFor();
  const { transactions: [tx], transactionItems: [item] } = await snapshot(page);
  assert.deepEqual([tx.subtotal, tx.receivedAmount, item.unitPrice, item.allocatedRevenue, tx.note],
    [2500000,2350000,1250000,2350000,"Giữ thực thu"]);
  assert.deepEqual(errors, []);
  console.log("VND keyboard, clipboard, caret, validation, catalog, offline ledger and edit preservation OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({executablePath: process.env.CHROMIUM});
    await run(browser);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
