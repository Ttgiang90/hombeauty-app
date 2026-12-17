const assert = require("node:assert/strict");

module.exports = async function customerReports(page) {
  await page.evaluate(async () => {
    const { openDB } = await import("/js/db.js");
    const db = await openDB();
    if (db.name !== "HomBeautyRefundTEST" || db.version !== 3 || db.objectStoreNames.length !== 16)
      throw Error("Unexpected TEST database");
    const { saveCustomer, listCustomers } = await import("/js/services/customers.js");
    const { getCustomerHistory } = await import("/js/services/customer-history.js");
    const { createIncome } = await import("/js/services/finance.js");
    const { readReport } = await import("/js/services/reports.js");
    const { today } = await import("/js/utils.js");
    const { id } = await saveCustomer({ name: "Mai Anh", channels: [{ type: "zalo" }] });
    const other = await saveCustomer({ name: "Mai Lan", isKnownCustomer: true });
    const sale = (businessDate, customerId) => createIncome({ customerId, businessDate, items: [{ serviceId: "s" }] });
    for (let i = 0; i < 6; i++) await sale(i < 2 ? "2019-02-02" : "2019-03-04", id);
    await sale("2019-03-04", null);
    const first = (await getCustomerHistory(id)).history[0].transaction;
    async function checkRanks(a, b) {
      const rows = await listCustomers({ keyword: "Mai" });
      if (rows.find(c => c.id === id).rank !== a || rows.find(c => c.id === other.id).rank !== b)
        throw Error("Unexpected ranks after mutation");
    }
    const edited = await saveCustomer({ ...other, expectedUpdatedAt: other.updatedAt, isKnownCustomer: false });
    await checkRanks("regular", null);
    await window.putFixture("transactions", { ...first, customerId: other.id });
    await checkRanks("regular", "new");
    await window.putFixture("transactions", { ...first, deletedAt: new Date().toISOString() });
    await checkRanks("regular", null);
    await window.putFixture("transactions", first);
    await saveCustomer({...other, expectedUpdatedAt: edited.updatedAt});
    await checkRanks("regular", null);
    const report = await readReport({ date: "2019-03-04", reference: today(), type: "month" });
    const { stats } = await getCustomerHistory(id);
    const [row] = await listCustomers({ keyword: "Mai Anh", channel: "zalo", rank: "regular" });
    if (row.isKnownCustomer || row.visitCount !== 6 || stats.visitCount !== report.profiles.get(id).count ||
        row.visitCount !== stats.visitCount) throw Error("Profile mismatch");
  });
  const tap = selector => page.locator(selector).tap();
  const shot = async name => {
    if (!process.env.SHOTS) return;
    await page.evaluate(() => document.activeElement.blur());
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 390, height });
    await page.screenshot({ path: process.env.SHOTS + "/customers-" + name + ".png" });
    await page.setViewportSize({ width: 390, height: 844 });
  };
  async function themes() {
    for (const theme of ["pink", "lavender", "blue", "caramel", "teal", "olive"]) {
      await page.setViewportSize({ width: 320, height: 812 });
      assert(await page.evaluate(t => {
        document.documentElement.dataset.theme = t;
        return document.documentElement.scrollWidth <= innerWidth;
      }, theme));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await tap('[data-tab="3"]');
  const metric = key => page.locator('[data-metric="' + key + '"]');
  assert.equal(await metric("perVisit").locator("strong").innerText(), "—");
  await page.selectOption("[name=period]", "month");
  await page.fill(".reports input", "2019-03-04");
  await tap('[data-action="compare"]');
  await tap('[data-tab="0"]');
  await tap('[data-tab="3"]');
  assert.match(await metric("visits").innerText(), /5 lượt[\s\S]*2 lượt[\s\S]*3 lượt.*150,0%/);
  assert.match(await metric("perDay").innerText(), /0,16 lượt/);
  assert.match(await metric("perVisit").innerText(), /50.000/);
  for (const [key, n] of Object.entries({ new: 0, potential: 0, returning: 2, regular: 2, loyal: 0, vip: 0, walkIn: 1 })) {
    assert.equal(await metric(key).locator("strong").innerText(), n + " lượt");
    if (key === "returning") assert.match(await metric(key).innerText(), /100,0%/);
    assert.equal(await metric(key).locator(".rp-share").innerText(), n * 20 + ",0%");
  }
  await themes();
  await shot("compare");
  await tap('[data-action="compare"]');
  await metric("visits").waitFor();
  await shot("report");
  await tap('.bottom-nav [data-route="customers"]');
  await page.getByLabel("Tìm khách hàng").fill("Mai");
  await page.getByRole("button", {name:"Bộ lọc"}).tap();
  await page.getByRole("combobox", { name: "Phân hạng" }).selectOption("regular");
  const titles = page.locator("main .list-item-title");
  await page.getByText("Mai Lan", {exact:true}).waitFor({state:"hidden"});
  assert.equal(await titles.count(), 1);
  await themes();
  await shot("list");
  await page.getByLabel("Kênh liên hệ").selectOption("zalo");
  await page.getByText("Mai Lan", { exact: true }).waitFor({ state: "hidden" });
  await page.getByLabel("Còn gói").check();
  await titles.first().waitFor({ state: "hidden" });
  await page.getByLabel("Còn gói").uncheck();
  await page.getByText("Mai Anh", { exact: true }).tap();
  await page.locator(".profile-history").waitFor();
  assert.equal(await page.locator("main .rank-tag").first().innerText(), "Quen");
  await themes();
  await shot("profile");
  console.log("Customer reports, ranks, combined filters and offline themes OK");
};
