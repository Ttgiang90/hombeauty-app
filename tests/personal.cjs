const assert = require("node:assert/strict");
const { testServer, testPage, snapshot } = require("./server.cjs");
const { chromium } = require("playwright");
const server = testServer("HomBeautyPersonalTEST");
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
    const click = name => page.locator("main").getByRole("button",{name,exact:true}).click();
    await page.locator("#ledger-actions .space-picker").selectOption("personal");
    await click("Thiết lập số dư");
    await page.locator("[data-money]").fill("1000000");
    await click("Lưu");
    await click("Chuyển quỹ");
    await page.locator("[data-money]").fill("200000");
    await click("Lưu");
    await click("Ghi chi");
    await page.locator("[data-money]").fill("6000000");
    await page.getByText(/Vượt hạn mức/).waitFor();
    await click("Lưu");
    await click("Giao dịch");
    await page.getByText(/Chuyển quỹ/).first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator("main").getByText("Sửa hoặc xóa").first().click();
    await page.locator("[data-money]").fill("100000");
    await click("Lưu");
    await page.locator("main").getByText("Sửa hoặc xóa").first().click();
    page.once("dialog", d => d.accept());
    await click("Xóa giao dịch");
    await click("Tổng quan");
    await page.goBack();
    await page.getByText(/Chuyển nội bộ/).waitFor();
    const after = await snapshot(page);
    for (const key of Object.keys(before)) if (!["settings","localState"].includes(key)) assert.deepEqual(after[key], before[key]);
    const counts = await page.evaluate(async () => {
      const { loadPersonal, savePersonal, overview } = await import("/js/services/personal.js");
      const row = await loadPersonal();
      if (overview(row.value).balance !== 1200000) throw Error("balance");
      const race = await Promise.allSettled([savePersonal(row,row.value),savePersonal(row,row.value)]);
      const { saveCustomer } = await import("/js/services/customers.js");
      const owner = await saveCustomer({name:"TEST",phone:"0912345678"});
      const duplicate = await saveCustomer({name:"TEST 2",phone:"+84 912 345 678"}).then(() => false, () => true);
      const { saveCatalogItem } = await import("/js/services/catalog.js");
      const { appointments } = await import("/js/services/appointments.js");
      const { cards } = await import("/js/services/cards.js");
      const { today } = await import("/js/utils.js");
      const group = await saveCatalogItem("serviceGroups",{name:"TEST"});
      const service = await saveCatalogItem("services",{groupId:group.id,name:"TEST",defaultPrice:20000});
      const businessDate = today(), serviceId = service.id;
      const common = {customerId:owner.id,businessDate};
      const { card } = await cards.sellCard({...common, serviceId, salePrice:100000,receivedAmount:100000,
        purchasedSessions:1,bonusSessions:0});
      const book = startTime => appointments.createAppointment({...common,startTime,
        plannedCardId:card.id, plannedServices:[{serviceId}]});
      const canceled = await book("09:00");
      await appointments.cancelAppointment(canceled.id,canceled.updatedAt);
      const appt = await book("10:00");
      const remaining = (await cards.listCards())[0].remainingSessions;
      const use = () => cards.useCard({...common,cardId:appt.plannedCardId,appointmentId:appt.id,
        expectedAppointmentUpdatedAt:appt.updatedAt,extras:[{serviceId,quantity:1,unitPrice:20000}]});
      const attempts = await Promise.allSettled([use(),use()]);
      const { createBackup } = await import("/js/services/backup.js");
      const data = JSON.parse(await (await createBackup()).text()).data;
      return [race.filter(r=>r.status==="fulfilled").length, duplicate,remaining,
        attempts.filter(r=>r.status==="fulfilled").length,data.cardUsages.length,data.transactions.length,
        data.settings.find(s=>s.key===row.key).value.entries.length];
    });
    assert.deepEqual(counts,[1,true,1,1,1,2,1]);
    console.log("Offline personal ledger, transfer, protected writes, customer duplicate, booking and backup OK");
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
