const assert = require("node:assert/strict");
const { testServer, testPage, snapshot } = require("./server.cjs");
const { chromium } = require("playwright");
const server = testServer("HomBeautyCashFlowTEST");
server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    const page = await testPage(browser, {viewport:{width:320,height:700},isMobile:true});
    page.setDefaultTimeout(12000);
    page.on("pageerror", e => { console.error(e); process.exitCode = 1; });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForSelector(".calendar-day");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    const before = await snapshot(page);
    await page.context().setOffline(true);
    const click = name => page.getByRole("button",{name,exact:true}).click();
    const back = () => page.click("header [data-workspace-back]");
    const hero = page.locator(".fund-hero > strong");
    const fill = (label,value) => page.getByLabel(label,{exact:true}).fill(value);
    const save = async () => { await click("Lưu"); await hero.waitFor(); };
    const layout = async () => {
      for (const mode of ["dark","light"]) {
        assert(await page.evaluate(mode => {
          document.documentElement.dataset.mode = mode;
          return document.documentElement.scrollWidth <= innerWidth;
        },mode));
      }
    };
    await click("Báo cáo");
    await click("Dòng tiền tổng thể");
    assert.equal(await hero.innerText(),"Chưa xác định");
    await click("Thiết lập quỹ chung");
    await fill("Số dư chung thực tế hiện tại","12000000");
    await save();
    await click("Thêm khoản nợ");
    await fill("Tên khoản nợ","Vay thử");
    await fill("Dư nợ ban đầu","2000000");
    await click("Thêm kỳ trả");
    await fill("Gốc theo kỳ","1000000");
    await layout();
    await save();
    assert.match(await hero.innerText(),/11.000.000/);
    await layout();
    await click("Trả nợ");
    await fill("Tiền gốc","400000");
    await fill("Lãi/phí","10000");
    await save();
    assert.match(await hero.innerText(),/10.990.000/);
    await page.getByText("Lịch và lịch sử trả nợ",{exact:true}).click();
    await click("Sửa khoản nợ và lịch");
    await fill("Gốc theo kỳ","1500000");
    await save();
    assert.match(await hero.innerText(),/10.490.000/);
    await page.locator(".pay-item").first().click();
    await fill("Tiền gốc","500000");
    await save();
    await click("Thu khác");
    await fill("Số tiền","300000");
    await page.getByLabel("Đã tính trong số dư đối soát").check();
    await save();
    assert.match(await hero.innerText(),/10.490.000/);
    await page.getByText("Biến động theo ngày hoặc tháng").click();
    await page.getByLabel("Kỳ dòng tiền").selectOption("day");
    await page.locator(".flow-totals .pay-item").click();
    page.once("dialog",dialog => dialog.accept());
    await click("Xóa giao dịch");
    await hero.waitFor();
    await back();
    await page.locator(".reports").waitFor();
    await click("Ví cá nhân");
    await click("Dòng tiền tổng thể");
    assert.match(await hero.innerText(),/10.490.000/);
    await back();
    await page.locator(".shared-card").waitFor();
    const after = await snapshot(page);
    for (const key of Object.keys(before)) if (!["settings","localState"].includes(key)) assert.deepEqual(after[key],before[key]);
    const restored = await page.evaluate(async () => {
      const { createBackup } = await import("/js/services/backup.js");
      const { prepareRestore } = await import("/js/services/restore.js");
      const { loadPersonal, savePersonal } = await import("/js/services/personal.js");
      const file = await createBackup();
      const previous = await loadPersonal();
      await savePersonal(previous,{...previous.value,flows:[],debts:[]});
      await (await prepareRestore(file)).apply();
      const {value} = await loadPersonal();
      return [value.flows.length,value.flows[0].amount,value.debts[0].schedule[0].amount,value.fund.checks[0].actual];
    });
    assert.deepEqual(restored,[1,500000,1500000,12000000]);
    console.log("Offline cash flow, debt editing, navigation and restore OK");
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
