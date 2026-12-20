const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer, snapshot } = require("./server.cjs");

const server = testServer("HomBeautyLuxuryTEST");

async function seed() {
  const { openDB } = await import("/js/db.js");
  if ((await openDB()).name !== "HomBeautyLuxuryTEST") throw Error("Unexpected DB");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { saveCatalogItem, getCatalog } = await import("/js/services/catalog.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { cards } = await import("/js/services/cards.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { id: customerId } = await saveCustomer({ name: "An Nhiên TEST", faceRegistered: true,
    channels: ["other", "phone", "facebook", "zalo"].map(type => ({ type })) });
  await saveCustomer({ name: "TEST " + "Tênrấtdài".repeat(16), isKnownCustomer: true, faceRegistered: true });
  const groupId = (await getCatalog()).serviceGroups[0].id;
  const { id: serviceId } = await saveCatalogItem("services", { name: "Gội dưỡng sinh", groupId, defaultPrice: 250000 });
  const { card } = await cards.sellCard({ customerId, serviceId, purchasedSessions: 10, bonusSessions: 1,
    salePrice: 2000000, businessDate: "2026-12-01" });
  const { listCustomers } = await import("/js/services/customers.js");
  const [client] = await listCustomers({ rank: "unranked", keyword: "An Nhiên" });
  if (client.visitCount !== 0 || client.id !== customerId) throw Error("Package at zero visits");
  await cards.useCard({ cardId: card.id, businessDate: "2026-12-10", sessionsUsed: 2 });
  await cards.useCard({ cardId: card.id, businessDate: "2026-12-07" });
  await createIncome({ customerId, businessDate: "2026-12-15", items: [{ serviceId, quantity: 2 }],
    receivedAmount: 450000, note: "EasySalon TEST\n" + "Nội dung nguồn. ".repeat(12) });
  await createIncome({ businessDate: "2026-12-15", items: [{ serviceId }] });
  await appointments.createAppointment({ customerId, businessDate: "2026-12-15", startTime: "14:00" });
  return card.id;
}

async function run(page) {
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-15T03:00:00Z"));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const id = await page.evaluate(seed);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.context().setOffline(true);
  await page.reload();
  const main = page.locator("main");
  const nav = route => page.locator("nav [data-route=" + route + "]").click();
  const click = label => main.getByText(label, { exact: true }).click();
  const shot = async name => {
    for (const width of [320, 375, 430, 768, 1024, 390]) {
      await page.setViewportSize({width, height: 844});
      await page.evaluate(name => {
        scrollTo(0, 0);
        const doc = document.documentElement;
        for (const theme of ["teal", "pink", "blue", "caramel", "lavender", "olive"]) {
          for (const mode of ["dark", "light"]) {
            Object.assign(doc.dataset, {theme, mode});
            if (doc.scrollWidth > innerWidth) throw Error(name + " overflow " + innerWidth);
          }
        }
        for (const el of document.querySelectorAll("main button, main summary")) {
          if (!el.getClientRects().length) continue;
          if (el.offsetHeight < 44 || el.offsetWidth < 44)
            throw Error(name + " small target " + el.className + " " + el.offsetWidth + "×" + el.offsetHeight);
        }
      }, name);
    }
    if (process.env.SMART_SHOTS) await page.screenshot({path: process.env.SMART_SHOTS + "/" + name + ".png"});
  };
  await main.locator(".daily-record").first().waitFor();
  await main.locator(".daily-record .identity-marks").waitFor();
  const checkRank = async selector => {
    const badge = main.locator(selector + " .rank-tag");
    assert.equal(await badge.innerText(), "Quen");
    assert.equal(await badge.getAttribute("data-rank"), "regular");
  };
  await checkRank(".daily-record");
  await shot("ledger");
  await page.setViewportSize({ width: 320, height: 640 });
  await main.locator(".daily-record:has(.identity-marks)").first().evaluate(card => {
    const name = card.querySelector(".record-name > span");
    const amount = card.querySelector(".record-amount");
    const original = [name.textContent, amount.textContent];
    name.textContent = "Tênrấtdài".repeat(15);
    amount.textContent = "+ 999.999.999.999 đ";
    const marks = card.querySelector(".identity-marks").getBoundingClientRect();
    if (marks.right > amount.getBoundingClientRect().left || amount.scrollWidth > amount.clientWidth ||
        card.scrollWidth > card.clientWidth) throw Error("Identity overlaps amount");
    [name.textContent, amount.textContent] = original;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await nav("customers");
  await main.locator('[data-rank="regular"]').waitFor();
  await shot("names");
  assert.equal(await main.locator('[data-rank="unranked"]').count(), 1);
  await click("An Nhiên TEST");
  await checkRank(".profile-identity");
  await main.locator(".profile-link").first().click();
  await main.locator(".transaction-view").waitFor();
  assert.equal(await main.locator("form").count(), 0);
  assert.equal(await main.locator(".source-note p").isVisible(), false);
  assert.equal(await main.locator(".transaction-view .identity-marks > span").count(), 5);
  await checkRank(".transaction-view");
  await shot("transaction");
  await main.locator(".source-note summary").click();
  assert.match(await main.innerText(), /EasySalon TEST/);
  await click("Sửa");
  await main.locator(".ledger-edit").waitFor();
  await shot("edit-income");
  await page.waitForFunction(() => history.state.depth === 3);
  await main.getByLabel("Tăng số lượng").click();
  page.once("dialog", dialog => dialog.dismiss());
  await page.goBack();
  await page.waitForFunction(() => history.state.depth === 3);
  assert.equal(await main.getByLabel("Số lượng", {exact:true}).inputValue(), "3");
  page.once("dialog", dialog => dialog.accept());
  await page.click("header [data-workspace-back]");
  await main.locator(".transaction-view").waitFor();
  await page.goBack();
  await main.locator(".profile-history").waitFor();
  await main.locator(".profile-link").filter({hasText:"Bán gói"}).click();
  const history = main.locator(".usage-row");
  await history.first().waitFor();
  assert.match(await history.first().innerText(), /10\/12.*Còn 8 lượt/s);
  assert.match(await history.last().innerText(), /07\/12.*Còn 10 lượt/s);
  assert.equal(await main.locator(".card-detail .identity-marks > span").count(), 5);
  await checkRank(".card-detail");
  await shot("package");
  await page.click("header [data-workspace-back]");
  await main.locator(".profile-history").waitFor();
  await nav("appointments");
  await main.locator(".has-booking").waitFor();
  await main.locator(".identity-marks .zalo-mark").first().waitFor();
  await checkRank(".appointment-row");
  await click("An Nhiên TEST");
  await checkRank(".appointment-row .serving-customer");
  await page.click("header [data-workspace-back]");
  await click("Đặt lịch");
  await main.getByLabel("Giờ hẹn").fill("14:30");
  await shot("booking");
  page.once("dialog", dialog => dialog.accept());
  await page.click("header [data-workspace-back]");
  await page.click("header [data-route=reports]");
  await main.locator('[data-tab="3"]').click();
  await main.locator('[data-metric="loyal"]').waitFor();
  await checkRank('[data-metric="regular"]');
  await shot("report");
  await main.locator(".rp-copy button").click();
  await main.getByText("Đã sao chép báo cáo.").waitFor();
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  assert.match(await clipboard(), /Tiềm năng · 1 lượt · 25,0%.*Quen · 2 lượt · 50,0%.*Khách lẻ · 1 lượt · 25,0%/s);
  await nav("assistant");
  await main.getByRole("button", { name: "Thiết lập Trợ lý", exact: true }).click();
  await click("Nghiệp vụ");
  await click("Thông báo Gói");
  const body = main.locator("textarea");
  const original = await body.inputValue();
  await shot("notice");
  await body.fill("🌿 {tên khách} · {tên gói}\n{đã dùng}/{tổng lượt}\n");
  await click("Lịch sử sử dụng");
  assert.match(await main.locator(".assistant-preview").innerText(), /An.*2\/11.*2\/3, 8\/3/s);
  await click("Lưu");
  await main.locator(".assistant-tabs").waitFor();
  const before = await snapshot(page);
  await nav("cards");
  await checkRank(".service-card");
  await click("An Nhiên TEST");
  await main.locator(".card-detail").waitFor();
  // Lock from another view after detail was rendered. Copy must see the new lock.
  await page.evaluate(async id => {
    const { cards } = await import("/js/services/cards.js");
    const card = await cards.getCard(id);
    await cards.setLocked(card.saleTransactionId, true, card.updatedAt);
  }, id);
  await click("Sao chép gửi khách");
  await page.getByText("Đã sao chép", { exact: true }).waitFor();
  assert.equal(await clipboard(), "🌿 An Nhiên TEST · Gội dưỡng sinh\n3/11\nTrạng thái: Đã khóa\n7/12, 10/12 (×2)");
  const file = await page.evaluate(async () => (await (await import("/js/services/backup.js")).createBackup()).text());
  await nav("assistant");
  await main.getByRole("button", { name: "Thiết lập Trợ lý", exact: true }).click();
  await click("Thông báo Gói");
  page.once("dialog", dialog => dialog.accept());
  await click("Khôi phục mặc định");
  assert.equal(await body.inputValue(), original);
  await click("Lưu");
  await main.locator(".assistant-tabs").waitFor();
  await page.evaluate(async text => {
    const { prepareRestore } = await import("/js/services/restore.js");
    await (await prepareRestore(new File([text], "TEST.json"))).apply();
  }, file);
  assert.deepEqual((await snapshot(page)).settings, before.settings);
  await page.reload(); // Restore invalidates the previous write session.
  await nav("customers");
  await click("An Nhiên TEST");
  await main.locator(".profile-link").filter({hasText:"10/12/2026"}).click();
  await click("Sửa lượt");
  await main.getByLabel("Số lượt sử dụng").waitFor();
  await page.click("header [data-workspace-back]");
  await main.locator(".transaction-view").waitFor();
  await click("Sửa lượt");
  page.once("dialog", dialog => dialog.accept());
  await click("Xóa giao dịch");
  await main.locator(".profile-history").waitFor();
  assert.equal(await main.locator(".profile-link").filter({hasText:"10/12/2026"}).count(), 0);
  await page.evaluate(async () => {
    const { saveCustomer, listCustomers } = await import("/js/services/customers.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const { getCatalog } = await import("/js/services/catalog.js");
    const { getById } = await import("/js/db.js");
    const { readReport } = await import("/js/services/reports.js");
    const name = "Ngưỡng TEST";
    const { id: customerId } = await saveCustomer({ name });
    const businessDate = "2026-12-15";
    const serviceId = (await getCatalog()).services[0].id;
    const add = unitPrice => createIncome({ customerId, businessDate, items: [{ serviceId, unitPrice }] });
    async function check(rank, visits) {
      const [profile] = await listCustomers({ keyword: name });
      const report = await readReport({ date: businessDate, type: "month" });
      if (profile.rank !== rank || profile.visitCount !== visits ||
          report.profiles.get(customerId).rank !== rank) throw Error("Expected " + rank);
    }
    const first = await add(4000000);
    await check("potential", 1);
    const second = await add(0);
    await check("vip", 2);
    for (const filter of [{ knownOnly: true }, { rank: "regular" }, { rank: "vip" }]) {
      if (!(await listCustomers({ ...filter, keyword: name })).length) throw Error("Missing VIP");
    }
    const { transaction } = await maintenance.editIncome(first.transaction.id, {
      businessDate, expectedUpdatedAt: first.transaction.updatedAt, receivedAmount: 3000000,
      items: first.items
    });
    await check("loyal", 2);
    const { refunds } = await maintenance.getRecord("income", transaction.id);
    await maintenance.saveRefund(transaction.id, { version: refunds.version, businessDate, receivedAmount: 1 });
    await check("regular", 2);
    await maintenance.deleteRecord("income", second.transaction.id, second.transaction.updatedAt);
    await check("potential", 1);
    if ("rank" in await getById("customers", customerId)) throw Error("Persisted rank");
  });
  assert.deepEqual(errors, []);
  console.log("TEST offline: profile navigation, balances, rank shares, card template, fresh copy and JSON OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await run(await testPage(browser, {viewport:{width:390,height:844}, isMobile:true, hasTouch:true}));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
