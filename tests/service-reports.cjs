const assert = require("node:assert/strict");

module.exports = async function serviceReports(page) {
  await page.evaluate(async () => {
    const { addRecord, openDB } = await import("/js/db.js");
    if ((await openDB()).name !== "HomBeautyRefundTEST") throw Error("Wrong DB");
    const { createIncome } = await import("/js/services/finance.js");
    const { maintenance } = await import("/js/services/finance-maintenance.js");
    const sale = (businessDate, item) => createIncome({ businessDate, items: [item] });
    for (const [id, name] of [["spa", "Chăm sóc da"], ["hair", "Chăm sóc tóc"], ["old", "Massage"]]) {
      await addRecord("serviceGroups", { id, name, isActive: true });
      await addRecord("services", { id, name: id === "spa" ? "Dưỡng ẩm & phục hồi" : name,
        defaultPrice: 50000, groupId: id, isActive: true });
    }
    await addRecord("serviceVariants", { id: "deep", name: "Chuyên sâu", serviceId: "spa",
      isActive: true, defaultPrice: 300000 });
    const spa = { serviceId: "spa", variantId: "deep" };
    await sale("2021-02-03", spa);
    await sale("2021-02-04", { serviceId: "spa", quantity: 3 });
    await sale("2021-03-03", { ...spa, quantity: 2 });
    await sale("2021-03-04", { serviceId: "hair", quantity: 4, unitPrice: 0 });
    await sale("2021-02-03", { serviceId: "old" });
    const { transaction } = await sale("2021-01-03", { serviceId: "s", unitPrice: 100000 });
    const { refunds } = await maintenance.getRecord("income", transaction.id);
    await maintenance.saveRefund(transaction.id, { version: refunds.version,
      receivedAmount: 100000, businessDate: "2021-03-05" });
    await window.putFixture("services", { id: "spa", groupId: "spa", name: "Đã đổi", isActive: false });
    await addRecord("services", { id: "unsafe", name: "<img src=x> & TEST",
      groupId: "spa", defaultPrice: 0, isActive: true });
    await sale("2021-04-01", { serviceId: "unsafe" });
  });
  const tap = selector => page.locator(selector).tap();
  await page.selectOption("[name=period]", "month");
  const date = day => page.fill(".reports input", day);
  await date("2021-03-05");
  if (await page.locator('[data-action="compare"]').getAttribute("aria-pressed") === "true")
    await tap('[data-action="compare"]');
  const revenue = await page.locator('[data-metric="revenue"] strong').innerText();
  await tap('[data-tab="2"]');
  const summary = page.locator(".rp-summary");
  const list = page.locator(".rp-services");
  const headings = list.locator(":scope > details > summary");
  assert.equal(await summary.locator("strong").first().innerText(), revenue);
  assert.match(await summary.innerText(), /500.000[\s\S]*6 lượt/);
  assert.match(await headings.first().innerText(), /Chăm sóc da[\s\S]*120,0%/);
  assert.match(await headings.last().innerText(), /-20,0%/);
  async function expand() {
    await headings.first().tap();
    await list.locator("details details summary").first().tap();
    assert.match(await list.innerText(), /Dưỡng ẩm & phục hồi[\s\S]*Chuyên sâu/);
  }
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/services-" + name + ".png" });
  };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot("overview");
  await expand();
  await list.evaluate(el => el.scrollIntoView());
  assert.equal(await list.getByText("Không phân loại").count(), 0);
  await shot("tree");
  await list.locator("select").selectOption("performed");
  assert.match(await headings.first().innerText(), /Chăm sóc tóc/);
  await list.locator("select").selectOption("revenue");
  await tap('[data-action="compare"]');
  await tap('[data-tab="0"]');
  await tap('[data-tab="2"]');
  await expand();
  assert.equal(await page.inputValue(".reports input"), "2021-03-05");
  const variants = list.locator("details details div.rp-service");
  assert.equal(await variants.count(), 2);
  assert.match(await variants.last().innerText(), /Không phân loại[\s\S]*Kỳ trước 150.000[\s\S]*Kỳ trước 3 lượt/);
  assert.match(await variants.first().innerText(), /300.000.*100,0%[\s\S]*1 lượt.*100,0%/);
  assert.match(await headings.nth(2).innerText(), /Massage[\s\S]*-50.000/);
  assert.doesNotMatch(await headings.nth(1).innerText(), /Thay đổi .*%/);
  for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
    await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await headings.first().evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 84));
  await shot("compare");
  await tap('[data-action="compare"]');
  await page.selectOption("[name=period]", "day");
  assert.doesNotMatch(await headings.first().innerText(), /%/);
  await date("2021-04-01");
  await headings.first().tap();
  assert.match(await list.innerText(), /<img src=x> & TEST/);
  assert.equal(await list.locator("img").count(), 0);
  assert.doesNotMatch(await list.innerText(), /%/);
  await date("2021-04-02");
  await page.getByText("Không có phát sinh dịch vụ trong kỳ.").waitFor();
  console.log("Offline service reports OK");
};
