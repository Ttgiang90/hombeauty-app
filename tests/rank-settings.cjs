const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testPage, testServer, snapshot } = require("./server.cjs");

const server = testServer("HomRankSettingsTEST");

async function seed() {
  const { openDB } = await import("/js/db.js");
  if ((await openDB()).name !== "HomRankSettingsTEST") throw Error("TEST only");
  const { getCatalog, saveCatalogItem } = await import("/js/services/catalog.js");
  const { saveCustomer } = await import("/js/services/customers.js");
  const { createIncome } = await import("/js/services/finance.js");
  const { maintenance } = await import("/js/services/finance-maintenance.js");
  const { cards } = await import("/js/services/cards.js");
  const { appointments } = await import("/js/services/appointments.js");
  const { today } = await import("/js/utils.js");
  const businessDate = today();
  const groups = (await getCatalog()).serviceGroups;
  const { deleteCatalogItem } = await import("/js/services/catalog.js");
  const perm = groups[2];
  try { await deleteCatalogItem("serviceGroups", perm.id, perm.updatedAt); throw Error("Deleted default group"); }
  catch (e) { if (!/phân hạng/.test(e.message)) throw e; }
  const service = async (index, defaultPrice) => (await saveCatalogItem("services", {
    name: "Dịch vụ " + index, groupId: groups[index].id, defaultPrice
  })).id;
  const straight = await service(3, 700000);
  const dye = await service(4, 950000);
  const wash = await service(0, 100000);
  const client = async name => (await saveCustomer({ name })).id;
  const sale = (customerId, serviceId, unitPrice) => createIncome({
    customerId, businessDate, items: [{ serviceId, unitPrice }]
  });
  const id = await client("An TEST");
  await sale(id, straight);
  await sale(await client("Bình TEST"), dye);
  await sale(await client("Chi TEST"), wash, 4000000);
  const other = await client("Dung TEST");
  await sale(other, wash);
  const deleted = (await sale(other, dye)).transaction;
  await maintenance.deleteRecord("income", deleted.id, deleted.updatedAt);
  await appointments.createAppointment({ customerId: other, businessDate, startTime: "09:00",
    plannedServices: [{ serviceId: dye }] });
  const { card } = await cards.sellCard({ customerId: id, serviceId: wash,
    businessDate, salePrice: 50000, purchasedSessions: 2 });
  const repeat = await client("Em TEST");
  await sale(repeat, wash);
  await sale(repeat, wash);
  await saveCatalogItem("serviceGroups", { id: groups[3].id, expectedUpdatedAt: groups[3].updatedAt,
    name: "Tên mới TEST", sortOrder: 22 });
  return { id, cardId: card.id };
}

async function verify({ id, cardId }) {
  const { listCustomers } = await import("/js/services/customers.js");
  const { getCustomerHistory } = await import("/js/services/customer-history.js");
  const { readReport } = await import("/js/services/reports.js");
  const { cards } = await import("/js/services/cards.js");
  const report = await readReport();
  return [(await listCustomers()).find(row => row.id === id).rank, (await getCustomerHistory(id)).rank,
    report.profiles.get(id).rank, (await cards.getCard(cardId)).ownerRank];
}

async function testRanks(page) {
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const ids = await page.evaluate(seed);
  await page.context().setOffline(true);
  await page.reload();
  const nav = name => page.click("nav [data-route=" + name + "]");
  const dialog = page.locator(".rank-settings");
  const click = name => dialog.getByRole("button", { name, exact: true }).click();
  const open = () => page.getByRole("button", { name: "Phân hạng khách hàng" }).click();
  const rank = (name, key) => page.locator("main .list-item").filter({ hasText: name })
    .locator('[data-rank="' + key + '"]').waitFor();
  const check = async key => assert.deepEqual(await page.evaluate(verify, ids), Array(4).fill(key));
  await page.locator(".daily-record").filter({ hasText: "An TEST" }).first().locator('[data-rank=potential]').waitFor();
  await nav("customers");
  for (const name of ["An TEST", "Bình TEST", "Chi TEST"]) await rank(name, "potential");
  await rank("Dung TEST", "new");
  await rank("Em TEST", "returning");
  await check("potential");
  const before = await snapshot(page);
  await open();
  const edit = key => dialog.locator('[data-tier="' + key + '"]').click();
  await dialog.locator("[data-tier=vip]").getByText("Tri kỷ").waitFor();
  assert.equal(await dialog.locator(".rank-row").count(), 6);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/rank-table.png" });
  assert.match(await dialog.innerText(), /Tên mới TEST/);
  await edit("potential");
  await dialog.getByLabel("Tên phân hạng").fill("Ưu tiên");
  await click("Tím");
  await click("Ngôi sao");
  const preview = dialog.locator(".rank-preview [data-color=purple]");
  assert.equal(await preview.innerText(), "★ Ưu tiên");
  const light = await preview.evaluate(node => getComputedStyle(node).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.mode = "dark"; });
  assert.notEqual(await preview.evaluate(node => getComputedStyle(node).backgroundColor), light);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/rank-edit.png" });
  await page.evaluate(() => { document.documentElement.dataset.mode = "light"; });
  await click("Không dùng");
  assert.equal(await preview.innerText(), "Ưu tiên");
  await click("Ngôi sao");
  const amount = dialog.getByLabel("Ngưỡng chi tiêu (₫)");
  assert.equal(await amount.inputValue(), "1.000.000");
  await dialog.getByLabel("Tên mới TEST").uncheck();
  await dialog.getByLabel("Gội thư giãn").check();
  await click("Lưu");
  await edit("regular");
  const minimum = dialog.getByLabel("Số lượt tối thiểu");
  await minimum.fill("1");
  await click("Lưu");
  await dialog.getByText(/tối thiểu không hợp lệ/).waitFor();
  await minimum.fill("2");
  await dialog.getByLabel("Số lượt phục vụ").uncheck();
  await dialog.getByLabel("Tổng chi tiêu tích lũy").uncheck();
  assert(await amount.isHidden());
  assert(await dialog.getByLabel("Ngưỡng số lượt").isHidden());
  await click("Lưu");
  await dialog.getByText(/bật ít nhất/).waitFor();
  await dialog.getByLabel("Số lượt phục vụ").check();
  await dialog.getByLabel("Tổng chi tiêu tích lũy").check();
  await dialog.getByLabel("Ngưỡng số lượt").fill("2");
  await amount.fill("1000000");
  await click("Lưu");
  await dialog.getByText(/chi tiêu phải tăng/).waitFor();
  await amount.fill("1800000");
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 680 });
    assert(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth &&
      d.querySelector(".customer-fields").scrollWidth <= d.querySelector(".customer-fields").clientWidth));
  }
  await click("Lưu");
  await click("Đóng");
  await rank("An TEST", "new");
  assert.equal(await page.locator('option[value=potential]').textContent(), "★ Ưu tiên");
  await rank("Dung TEST", "potential");
  await rank("Em TEST", "regular");
  await check("new");
  const after = await snapshot(page);
  for (const store of Object.keys(before)) {
    if (!["settings", "localState"].includes(store)) assert.deepEqual(after[store], before[store]);
  }
  await nav("appointments");
  await page.locator(".appointment-row").filter({ hasText: "Dung TEST" }).locator("[data-rank=potential]").waitFor();
  await nav("cards");
  await page.locator(".service-card [data-rank=new]").waitFor();
  await nav("calendar");
  await page.locator(".daily-record").filter({ hasText: "An TEST" }).first().locator("[data-rank=new]").waitFor();
  await nav("customers");
  await page.getByText("An TEST", { exact: true }).click();
  await page.locator(".profile-identity [data-rank=new]").waitFor();
  await page.click("header [data-workspace-back]");
  const file = await page.evaluate(async () =>
    (await (await import("/js/services/backup.js")).createBackup()).text());
  await open();
  page.once("dialog", d => d.dismiss());
  await click("Khôi phục mặc định");
  await click("Đóng");
  await check("new");
  await open();
  page.once("dialog", d => d.accept());
  await click("Khôi phục mặc định");
  await dialog.locator("[data-tier=potential] .rank-tag").filter({ hasText: "Tiềm năng" }).waitFor();
  await click("Đóng");
  await rank("An TEST", "potential");
  await rank("Dung TEST", "new");
  await check("potential");
  await page.evaluate(async text => {
    const { prepareRestore } = await import("/js/services/restore.js");
    await (await prepareRestore(new File([text], "rank.json"))).apply();
  }, file);
  await page.reload();
  await check("new");
  // An empty group has no child services or history to prevent deletion.
  await page.evaluate(async () => {
    const { saveCatalogItem, deleteCatalogItem } = await import("/js/services/catalog.js");
    const { loadRankSettings, saveRankSettings } = await import("/js/services/rank-settings.js");
    const { openDB, guarded } = await import("/js/db.js");
    const { rankKey } = await import("/js/services/ranks.js");
    const group = await saveCatalogItem("serviceGroups", { name: "Nhóm riêng TEST" });
    const remove = () => deleteCatalogItem("serviceGroups", group.id, group.updatedAt);
    const db = await openDB();
    const putFixture = value => new Promise((resolve, reject) => {
      const tx = guarded(db, ["settings"], "readwrite", reject);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore("settings").put({ key: rankKey, value, updatedAt: new Date().toISOString() });
    });
    const { tiers } = (await loadRankSettings()).rules;
    const limits = ({ visits, spent }) => ({ visits, spent });
    await putFixture({ version: 1, groupIds: [...tiers.potential.groupIds, group.id],
      potential: tiers.potential.spent, regular: limits(tiers.regular),
      loyal: limits(tiers.loyal), vip: limits(tiers.vip) });
    try { await remove(); throw Error("Deleted legacy group"); }
    catch (e) { if (!/phân hạng/.test(e.message)) throw e; }
    const { rules, revision } = await loadRankSettings();
    rules.tiers.potential.groupIds = tiers.potential.groupIds;
    rules.tiers.vip.groupIds = [group.id];
    const next = await saveRankSettings(rules, revision);
    try { await remove(); throw Error("Deleted referenced group"); }
    catch (e) { if (!/phân hạng/.test(e.message)) throw e; }
    rules.tiers.vip.groupIds = null;
    const saved = await saveRankSettings(rules, next);
    await remove();
    rules.tiers.vip.groupIds = [group.id];
    try { await saveRankSettings(rules, saved); throw Error("Saved missing group"); }
    catch (e) { if (!/Danh mục đã thay đổi/.test(e.message)) throw e; }

    // Simulate a pre-fix database with two independent stale references.
    rules.tiers.loyal.groupIds = [group.id];
    await putFixture(rules);
  });
  await nav("customers");
  await open();
  await edit("new");
  await dialog.getByLabel("Tên phân hạng").fill("Lần đầu");
  await click("Lưu");
  await dialog.locator("[data-tier=new]").getByText("Lần đầu").waitFor();
  assert.equal(await dialog.locator(".rank-row").filter({ hasText: "Nhóm đã xóa" }).count(), 2);
  await edit("vip");
  await dialog.getByText(/1 nhóm đã bị xóa/).waitFor();
  await click("Đạt tất cả");
  await click("Lưu");
  await dialog.getByText(/Chọn ít nhất một nhóm/).waitFor();
  await dialog.getByLabel("Gội thư giãn").check();
  await click("Lưu");
  await dialog.locator("[data-tier=vip]").filter({ hasText: /VÀ.*Gội thư giãn/ }).waitFor();
  assert.equal(await dialog.locator(".rank-row").filter({ hasText: "Nhóm đã xóa" }).count(), 1);
  await edit("loyal");
  await dialog.getByLabel("Đã dùng dịch vụ thuộc một trong các nhóm").uncheck();
  assert(await dialog.locator(".rank-groups").isHidden());
  await click("Đạt bất kỳ");
  await click("Lưu");
  await dialog.locator("[data-tier=loyal]").filter({ hasText: "HOẶC" }).waitFor();
  assert.equal(await dialog.locator(".rank-row").filter({ hasText: "Nhóm đã xóa" }).count(), 0);
  await click("Đóng");
  await check("new");
  assert.deepEqual(errors, []);
  console.log("Rank settings: first visits, original IDs, edits, validation, reset, offline restore OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await testRanks(await testPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
