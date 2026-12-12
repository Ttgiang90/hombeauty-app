const assert = require("node:assert/strict");

module.exports = async function financialReports(page) {
  await page.evaluate(async () => {
    const { addRecord } = await import("/js/db.js");
    const { createIncome, createExpense } = await import("/js/services/finance.js");
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    await addRecord("expenseCategories", { id: "test", name: "TEST", isActive: true });
    await createExpense({ categoryId: "test", businessDate: "2022-03-02", amount: 25000 });
    const income = (businessDate, unitPrice) => createIncome({ businessDate,
      items: [{ serviceId: "s", unitPrice }] });
    const { transaction } = await income("2022-02-28", 60000);
    await income("2022-03-01", 120000);
    const { refunds } = await maintenance.getRecord("income", transaction.id);
    await maintenance.saveRefund(transaction.id, { version: refunds.version,
      receivedAmount: 30000, businessDate: "2022-03-03" });
    const { renderLedger } = await import("/js/screens/ledger.js");
    const container = document.createElement("div");
    document.body.append(container);
    await renderLedger(container, { month: "2022-03", selectedDate: "2022-03-03" }, () => {});
    for (const [selector, amount] of [["income", "90.000"], ["expense", "25.000"], ["balance", "65.000"]]) {
      if (!container.querySelector(".month-summary .summary-" + selector).textContent.includes(amount))
        throw Error("Ledger mismatch " + selector);
    }
    container.remove();
  });
  const tap = selector => page.locator(selector).tap();
  const type = key => tap('[data-type="' + key + '"]');
  const action = key => tap('[data-action="' + key + '"]');
  const bars = page.locator(".rp-chart button");
  const days = async n => {
    await bars.first().waitFor();
    assert.equal(await bars.count(), n);
  };
  const metric = async (key, pattern) =>
    assert.match(await page.locator('[data-metric="' + key + '"] strong').innerText(), pattern);
  await tap('.bottom-nav [data-route="reports"]');
  await days(await page.evaluate(async () => Number((await import("/js/utils.js")).today().slice(-2))));
  await type("day");
  await page.fill(".reports input", "2020-04-01");
  await days(1);
  await metric("revenue", /^-8/);
  await type("month");
  await days(30);
  await metric("balance", /^-8/);
  await action("back");
  await days(31);
  await action("next");
  await days(30);
  await type("week");
  await days(7);
  await type("year");
  await days(366);
  await action("now");
  await type("custom");
  await page.fill('[name=start]', "2022-03-01");
  await page.fill('[name=end]', "2022-03-03");
  await days(3);
  await action("compare");
  for (const tab of [1, 2, 0]) await tap("[data-tab='" + tab + "']");
  await days(3);
  assert.match(await page.locator(".rp-filter small").innerText(), /26.02.2022.*28.02.2022/);
  for (const [key, pattern] of Object.entries({
    revenue: /^90\.000/, expenses: /^25\.000/, balance: /^65\.000/,
    calendarAverage: /^30\.000/, positiveAverage: /^120\.000/,
    highest: /01.03.2022.*120\.000/, lowest: /03.03.2022.*-30\.000/, zeroDays: /^1 ngày/
  })) await metric(key, pattern);
  assert.match(await page.locator('[data-metric=revenue] small').innerText(), /30\.000.*50,0%/);
  await bars.last().tap();
  assert.match(await page.locator(".reports output").innerText(), /03.03.2022.*-30\.000/);
  for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
    await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    if (process.env.SHOTS && ["olive", "pink"].includes(theme)) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: process.env.SHOTS + "/" + theme + ".png", fullPage: false });
      await bars.last().tap();
      await page.locator(".rp-chart").evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
      await page.screenshot({ path: process.env.SHOTS + "/" + theme + "-chart.png" });
      await action("compare");
      await days(3);
    }
  }
  await action("next");
  await page.getByText(/Không có giao dịch hoặc chi phí/).waitFor();
  await metric("positiveAverage", /^—$/);
  await action("now");
  await days(3);
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function () {
      IDBDatabase.prototype.transaction = transaction;
      throw Error("TEST read failure");
    };
  });
  await action("back");
  await page.getByText(/Không thể đọc báo cáo/).waitFor();
  assert.equal(await bars.count(), 0);
  await page.evaluate(() => {
    for (const key of ["year", "month", "week", "day"])
      document.querySelector('[data-type="' + key + '"]').click();
  });
  await days(1);
  await page.fill(".reports input", "2099-01-01");
  await page.getByText("Chưa có dữ liệu thực tế.").waitFor();
  console.log("Financial reports offline OK");
};
