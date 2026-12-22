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
    assert.deepEqual(await page.locator(".header-actions button").evaluateAll(nodes => nodes.map(n=>n.ariaLabel)),
      ["Báo cáo","Cài đặt"]);
    assert.equal(await page.locator(".bottom-nav button").count(),6);
    assert.equal(await page.locator(".space-picker").count(),0);
    const before = await snapshot(page);
    await page.context().setOffline(true);
    const click = name => page.locator("main").getByRole("button",{name,exact:true}).click();
    await page.getByRole("button",{name:"Ví cá nhân"}).click();
    await page.getByText("Chưa có số dư chung",{exact:true}).waitFor();
    const available = page.locator(".fund-hero > strong");
    assert.match(await available.innerText(),/5.000.000/);
    const back = () => page.click("header [data-workspace-back]");
    const fold = title => page.locator("summary").filter({hasText:title}).click();
    for (const width of [320,375,390,430]) {
      await page.setViewportSize({width,height:568});
      await page.evaluate(() => {
        for (const mode of ["dark","light"]) {
          document.documentElement.dataset.mode = mode;
          const buttons = [...document.querySelectorAll(".wallet-actions button")];
          if (buttons.length !== 2 || buttons.map(b => b.textContent.trim()).join() !== "Ghi thu,Ghi chi" || buttons.some(b => b.offsetWidth < 44 || b.offsetHeight < 44 ||
              b.getBoundingClientRect().bottom > document.querySelector("nav").getBoundingClientRect().top) ||
              document.documentElement.scrollWidth > innerWidth) throw Error("Wallet layout");
        }
      });
    }
    await page.setViewportSize({width:320,height:700});
    await click("Thiết lập ví");
    await fold("Thiết lập và đối soát");
    await click("Đặt số dư");
    await page.locator("[data-money]").fill("1000000");
    await click("Lưu");
    await page.locator(".wallet-settings").waitFor();
    await back();
    await page.getByText("Chưa có số dư chung").waitFor();
    await click("Thiết lập quỹ chung");
    await page.getByLabel("Số dư chung thực tế").fill("10000000");
    await click("Lưu");
    async function checkTyping() {
      const amount = page.locator(".wallet-entry [data-money]");
      await amount.focus();
      await page.evaluate(() => {
        Object.defineProperty(visualViewport,"height",{configurable:true,value:innerHeight-280});
        visualViewport.dispatchEvent(new Event("resize"));
        window.estimateNodes = [...document.querySelector(".entry-estimate").children];
      });
      const geometry = () => page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        return [rect(".wallet-entry select").top, rect(".action-dock").bottom,
          document.documentElement.scrollHeight];
      });
      const before = await geometry();
      for (const digit of "6000000") {
        await page.keyboard.press(digit);
        assert.deepEqual(await geometry(),before);
      }
      assert.equal(await amount.inputValue(),"6.000.000");
      assert(await amount.evaluate(a => document.activeElement === a && a.selectionStart === a.value.length &&
        window.estimateNodes.every(n => n.isConnected)));
      await page.evaluate(() => {
        Object.defineProperty(visualViewport,"offsetTop",{configurable:true,value:30});
        visualViewport.dispatchEvent(new Event("scroll"));
      });
      assert.deepEqual(await geometry(),[before[0],before[1]+30,before[2]]);
      await amount.fill("");
      await page.evaluate(() => {
        delete visualViewport.height;
        delete visualViewport.offsetTop;
        delete window.estimateNodes;
        visualViewport.dispatchEvent(new Event("resize"));
      });
    }
    await click("Ghi thu");
    await checkTyping();
    page.once("dialog",d=>d.accept());
    await page.click("header [data-workspace-back]");
    await click("Thiết lập ví");
    await click("Chuyển quỹ");
    await checkTyping();
    await page.locator("[data-money]").fill("200000");
    await click("Lưu");
    await page.locator(".wallet-settings").waitFor();
    await back();
    await click("Ghi chi");
    assert.equal(await page.getByLabel("Liên kết khoản dự kiến").isVisible(),false);
    await checkTyping();
    await page.locator("[data-money]").fill("6000000");
    await page.getByText(/Vượt ngân sách/).waitFor();
    assert.equal(await page.locator(".wallet [data-money]").getAttribute("inputmode"),"numeric");
    assert.match(await page.locator(".entry-estimate").innerText(),/4.000.000/);
    const settled = page.getByLabel("Đã tính trong số dư đối soát");
    await settled.check();
    assert.match(await page.locator(".entry-estimate").innerText(),/10.000.000/);
    page.once("dialog", d => d.dismiss());
    await click("Lưu");
    assert.equal(await page.locator(".wallet-entry [data-money]").inputValue(),"6.000.000");
    page.once("dialog", d => d.accept());
    await click("Lưu");
    await page.locator(".wallet .fund-hero").waitFor();
    assert(await page.locator("header .brand").isVisible());
    assert(await page.locator(".header-actions").isVisible());
    assert.equal(await page.locator(".wallet-tabs").count(), 0);
    await page.getByLabel("Kỳ trước").click();
    assert.match(await page.locator(".shared-card").innerText(), /10.000.000/);
    assert.match(await page.locator(".fund-hero").innerText(), /Vượt ngân sách/);
    await page.getByLabel("Kỳ sau").click();
    await page.locator(".fund-record").first().waitFor();
    const period = page.getByLabel("Kỳ giao dịch");
    await period.selectOption("week");
    await page.getByLabel("Kỳ trước").click();
    await page.getByText("Chưa có giao dịch trong kỳ").waitFor();
    await page.getByLabel("Kỳ sau").click();
    await period.selectOption("day");
    await page.getByLabel("Ngày trong kỳ").fill(await page.evaluate(async () => (await import("/js/utils.js")).today()));
    assert.equal(await page.locator(".fund-day").count(),1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator(".wallet").getByRole("button",{name:"Sửa hoặc xóa"}).first().click();
    assert(await settled.isChecked());
    await settled.uncheck();
    await page.locator("[data-money]").fill("100000");
    await page.locator(".fund-quick button").first().click();
    await page.locator(".wallet form").evaluate(f=>{ f.requestSubmit(); f.requestSubmit(); });
    await period.waitFor();
    assert.equal(await period.inputValue(),"day");
    assert.match(await page.locator(".shared-card").innerText(),/9.900.000/);
    assert.equal(await page.locator(".fund-record").count(),2);
    await page.locator(".wallet").getByRole("button",{name:"Sửa hoặc xóa"}).first().click();
    page.once("dialog", d => d.accept());
    await click("Xóa giao dịch");
    await page.locator(".fund-record").waitFor();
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
      const file = await createBackup();
      const data = JSON.parse(await file.text()).data;
      const { prepareRestore } = await import("/js/services/restore.js");
      const previous = await loadPersonal();
      await savePersonal(previous, {...previous.value, entries:[]});
      const prepared = await prepareRestore(file);
      await prepared.apply();
      if (overview((await loadPersonal()).value).balance !== 1200000) throw Error("restore");
      return [race.filter(r=>r.status==="fulfilled").length, duplicate,remaining,
        attempts.filter(r=>r.status==="fulfilled").length,data.cardUsages.length,data.transactions.length,
        data.settings.find(s=>s.key===row.key).value.entries.length];
    });
    assert.deepEqual(counts,[1,true,1,1,1,2,1]);
    await page.reload();
    await page.waitForSelector(".calendar-day");
    await page.evaluate(async () => {
      const { cards } = await import("/js/services/cards.js");
      const { customerId, serviceId, purchaseDate } = (await cards.listCards())[0];
      await cards.sellCard({customerId,serviceId,businessDate:purchaseDate,salePrice:50000,
        receivedAmount:50000,purchasedSessions:3,bonusSessions:0});
    });
    await page.click(".bottom-nav [data-route=appointments]");
    await click("Đặt lịch");
    const search = page.getByLabel("Tìm khách hàng");
    await search.fill("0987654321");
    await click("Tạo khách hàng mới");
    assert.equal(await page.locator("dialog input[type=tel]").inputValue(),"0987654321");
    assert.equal(await page.locator("dialog").getByLabel(/Tên khách hàng/).inputValue(),"");
    await click("Hủy");
    await search.fill("TEST");
    await page.locator("main .list-item").filter({hasText:"0912345678"}).click();
    const picker = page.getByLabel(/Sử dụng gói · Chọn thêm/);
    await picker.selectOption({index:1});
    assert.match(await picker.locator("option:checked").innerText(), /Còn 3 lượt/);
    await page.locator("input[data-kind=time]").fill("15:30");
    const wallet = page.getByRole("button",{name:"Ví cá nhân"});
    await wallet.click();
    await page.locator(".wallet .fund-hero").waitFor();
    const selected = () => page.locator("nav [aria-current=page]").getAttribute("data-route");
    assert.equal(await selected(), "personal");
    await page.goBack();
    await picker.waitFor();
    assert.equal(await selected(), "appointments");
    assert.equal(await page.locator("input[data-kind=time]").inputValue(),"15:30");
    assert.match(await picker.locator("option:checked").innerText(), /Còn 3 lượt/);
    await click("Lưu lịch hẹn");
    const booked = page.locator("article.appointment-row").filter({hasText:"15:30"});
    await booked.locator(".planned-package").waitFor();
    assert.match(await booked.innerText(),/Gói đã đặt.*TEST/);
    await click("Tuần");
    await booked.locator(".appointment-status").click();
    assert.equal(await page.getByLabel("Thực thu (đ)").inputValue(),"0");
    await page.click("header [data-workspace-back]");
    await booked.locator(".appointment-status").waitFor();
    assert.equal(await booked.locator(".appointment-status").innerText(),"Chờ phục vụ");
    assert.equal((await snapshot(page)).cardUsages.length,1);
    await booked.locator(".appointment-open").click();
    await click("Sửa lịch");
    await page.getByLabel("Tìm dịch vụ").fill("TEST");
    await page.locator("main .list-item:visible").first().click();
    await click("Lưu lịch hẹn");
    await page.locator(".appointment-row").filter({hasText:"15:30"}).locator(".appointment-open").click();
    await page.getByText("Ghi thu không dùng gói").waitFor();
    await click("Chờ phục vụ");
    assert.equal(await page.getByLabel("Thực thu (đ)").inputValue(),"20.000");
    await click("Xác nhận sử dụng");
    await page.locator(".appointment-row.completed").filter({hasText:"15:30"}).waitFor();
    await page.click(".bottom-nav [data-route=calendar]");
    await page.getByRole("button",{name:"Ví cá nhân"}).click();
    await click("Thiết lập ví");
    assert.equal(await page.locator(".header-actions").isVisible(),false);
    assert.equal(await page.locator(".fund-fold").count(),8);
    assert.equal(await page.locator(".fund-fold[open]").count(),0);
    const beforeMark = await snapshot(page);
    const readCash = () => page.evaluate(async () => {
      const { loadShop, loadPersonal } = await import("/js/services/personal.js");
      const { cash, cashSource } = await import("/js/services/fund.js");
      return cash((await loadPersonal()).value,cashSource(await loadShop()));
    });
    const beforeCash = await readCash();
    await fold("Quỹ chung và đối soát");
    await click("Khoản cửa hàng nhập bù");
    await page.getByLabel(/Bán gói · 100.000/).first().check();
    await click("Lưu");
    await page.locator(".wallet-settings").waitFor();
    assert.equal(await readCash(),beforeCash-100000);
    const afterMark = await snapshot(page);
    for (const store of ["transactions","expenses","cardUsages","cards"])
      assert.deepEqual(afterMark[store],beforeMark[store]);
    await page.locator("summary").filter({hasText:"Danh mục và hạn mức"}).click();
    await click("Thêm nhóm chi");
    await page.getByLabel("Tên danh mục").fill("TEST phí");
    await click("Lưu");
    await page.locator("summary").filter({hasText:"Ngân sách tháng"}).click();
    await click("Chỉnh ngân sách");
    await page.getByLabel("Ngân sách tháng").fill("1000000");
    await page.getByLabel("Tiền dành riêng tiết kiệm").fill("300000");
    await page.getByLabel("Tiết kiệm còn trong quỹ chung").check();
    await page.getByLabel("TEST phí").fill("200000");
    await click("Lưu");
    await page.locator("summary").filter({hasText:"Khoản cần thanh toán"}).click();
    await click("Thêm khoản dự kiến");
    await page.getByLabel("Tên khoản").fill("Phí tháng");
    await page.getByLabel("Cần dành lại").fill("180000");
    const currentDay = await page.evaluate(async () => (await import("/js/utils.js")).today());
    await page.getByLabel("Ngày đến hạn").fill("01" + currentDay.slice(5,7) + currentDay.slice(0,4));
    await page.getByLabel("Lặp hàng tháng").check();
    await click("Lưu");
    await page.locator("summary").filter({hasText:"Thiết lập và đối soát"}).click();
    await click("Đối chiếu thực tế");
    await page.getByLabel("Số dư thực tế").fill("1100000");
    await click("Lưu");
    await page.locator(".wallet-settings").waitFor();
    await back();
    assert.match(await available.innerText(),/820.000/);
    await click("Cách tính khả năng chi");
    assert.match(await page.locator(".fund-explain").innerText(),/300.000/);
    await page.locator(".pay-item").first().click();
    assert(await page.getByLabel("Liên kết khoản dự kiến").inputValue());
    await page.getByLabel("Danh mục").selectOption("TEST phí");
    await page.getByText(/Đã dùng ít nhất 90%/).waitFor();
    await page.locator("[data-money]").fill("60000");
    await click("Lưu");
    assert.match(await available.innerText(),/820.000/);
    const arrears = page.locator(".pay-item").filter({hasText:/120.000/});
    await arrears.waitFor();
    const next = await page.evaluate(async () => {
      const { today } = await import("/js/utils.js");
      const { nextMonth } = await import("/js/services/personal.js");
      return nextMonth(today().slice(0,7));
    });
    await click("Thiết lập ví");
    await click("Sửa lịch · Phí tháng");
    assert.equal(await page.getByLabel("Áp dụng từ tháng").inputValue(),next);
    await page.getByLabel("Cần dành lại").fill("950000");
    await click("Lưu");
    await page.locator(".wallet-settings").waitFor();
    await back();
    await arrears.waitFor();
    assert.match(await available.innerText(),/820.000/);
    await page.clock.setFixedTime(new Date(next + "-01T05:00:00Z"));
    await page.reload();
    await page.getByRole("button",{name:"Ví cá nhân"}).click();
    await arrears.waitFor();
    assert.match(await available.innerText(),/^0/);
    await page.locator(".fund-hero").getByText(/Ngân sách thiếu 70.000/).waitFor();
    await arrears.click();
    assert.equal(await page.locator("[data-money]").inputValue(),"120.000");
    await click("Lưu");
    await available.waitFor();
    assert.match(await available.innerText(),/^0/);
    await page.locator(".fund-hero").getByText(/Ngân sách thiếu 70.000/).waitFor();
    assert.equal(await arrears.count(),0);
    assert.match(await page.locator(".pay-item").first().innerText(),/950.000/);
    const restored = await page.evaluate(async () => {
      const { createBackup } = await import("/js/services/backup.js");
      const { prepareRestore } = await import("/js/services/restore.js");
      const { loadPersonal, savePersonal, overview } = await import("/js/services/personal.js");
      const file = await createBackup();
      const previous = await loadPersonal();
      await savePersonal(previous, {...previous.value, entries:[]});
      await (await prepareRestore(file)).apply();
      const {value} = await loadPersonal();
      const {reserved, spent, available} = overview(value);
      return [reserved,spent,available,value.entries.filter(e=>e.bill).length,Object.keys(value.plans).length,value.fund.checks[0].actual];
    });
    assert.deepEqual(restored,[950000,120000,0,2,1,10000000]);
    console.log("Offline personal ledger, transfer, protected writes, customer duplicate, booking and backup OK");
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
