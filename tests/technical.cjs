const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage } = require("./server.cjs");
const server = testServer("HomTechnicalTEST");

async function run(page, url) {
  page.setDefaultTimeout(15000);
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const main = page.locator("main");
  const click = name => main.getByRole("button", { name, exact: true }).click();
  const back = () => page.click("header [data-workspace-back]");
  const nav = () => page.locator("nav [data-route=assistant]").click();
  const fill = (name, value) => main.getByLabel(name, { exact: true }).fill(value);
  const depth = expected => page.waitForFunction(n => (history.state?.depth ?? 0) === n, expected);
  const traverse = async expected => {
    await page.evaluate(() => history.back());
    await depth(expected);
  };
  const filter = main.getByLabel("Lọc loại nội dung");
  const notes = main.locator(".technical-note");
  const saved = () => page.evaluate(async () =>
    (await (await import("/js/services/assistant.js")).loadAssistant()).value.technical.notes);
  await nav();
  await click("Kỹ thuật");
  assert.equal(await main.locator(".technical-folder").count(), 6);
  await click("Nhuộm màu");
  await click("Thêm thư mục");
  await fill("Tên thư mục", "Phủ bạc");
  await click("Lưu");
  await click("Phủ bạc");
  await click("Quản lý thư mục");
  assert.equal(await main.locator("select").first().locator("option").count(), 7);
  await fill("Tên thư mục", "Màu lạnh");
  await main.locator("select").first().selectOption({ label: "Uốn tóc" });
  await click("Lưu");
  await click("Màu lạnh");
  await click("Thêm ghi chú");
  await fill("Tiêu đề", "Đỏ đồng");
  await fill("Nội dung", "Tóc yếu");
  page.once("dialog", d => d.dismiss());
  await back();
  await click("Lưu");
  await click("Ghim");
  await click("Chỉnh sửa");
  await fill("Từ khóa", "bền màu");
  await main.getByRole("combobox", { name: "Thư mục" }).selectOption({ label: "Nhuộm màu" });
  await click("Lưu");
  await depth(3);
  const original = await saved();
  await page.evaluate(() => {
    navigator.clipboard.write = async ([item]) => {
      window.copied = await (await item.getType("text/plain")).text();
    };
  });
  await click("Sao chép nội dung");
  await page.waitForFunction(() => window.copied === "Tóc yếu");
  assert.deepEqual(await saved(), original);
  await click("Nhân bản ghi chú");
  await depth(4);
  assert.deepEqual(await saved(), original);
  await main.getByRole("combobox", { name: "Loại nội dung" }).selectOption({ label: "Công thức" });
  await main.getByRole("combobox", { name: "Thư mục" }).selectOption({ label: "Uốn tóc › Màu lạnh" });
  await click("Lưu");
  await depth(3);
  const copies = await saved();
  assert.equal(copies.length, 2);
  assert.deepEqual(copies[0], original[0]);
  assert.notEqual(copies[1].id, original[0].id);
  await back();
  await depth(2);
  await fill("Tìm trong thư mục", "ben mau");
  assert.deepEqual(await filter.locator("option").allTextContents(), ["Tất cả", "Kiến thức", "Công thức", "Thực nghiệm"]);
  for (const [type, count] of [["Tất cả", 1], ["Kiến thức", 0], ["Thực nghiệm", 0], ["Công thức", 1]]) {
    await filter.selectOption({ label: type });
    assert.equal(await notes.count(), count);
  }
  await notes.click();
  await click("Chỉnh sửa");
  await depth(4);
  await fill("Nội dung", "Bản nháp");
  page.once("dialog", d => d.dismiss());
  await Promise.all([page.waitForEvent("dialog"), page.evaluate(() => history.back())]);
  await depth(4);
  assert.equal(await main.locator("textarea").inputValue(), "Bản nháp");
  page.once("dialog", d => d.accept());
  await traverse(3);
  await main.getByText("Tóc yếu", { exact: true }).waitFor();
  await traverse(2);
  assert.equal(await filter.inputValue(), "Công thức");
  assert.equal(await main.locator("input[type=search]").inputValue(), "ben mau");
  await traverse(1);
  await main.getByText("Màu lạnh", { exact: true }).waitFor();
  await traverse(0);
  await fill("Tìm trong toàn kho", "do dong");
  assert.equal(await notes.count(), 1);
  await filter.selectOption({ label: "Tất cả" });
  assert.equal(await notes.count(), 2);
  await fill("Tìm trong toàn kho", "");
  await click("Uốn tóc");
  await click("Màu lạnh");
  await notes.click();
  await click("Chỉnh sửa");
  await depth(4);
  for (const level of [3, 2, 1, 0]) {
    await back();
    await depth(level);
  }
  await filter.selectOption({ label: "Công thức" });
  await notes.click();
  await click("Chỉnh sửa");
  await depth(2);
  await traverse(1);
  page.once("dialog", d => d.accept());
  await click("Xóa");
  await main.getByPlaceholder("Tìm trong toàn kho").waitFor();
  assert.deepEqual(await saved(), original);
  await page.context().setOffline(true);
  await page.reload();
  await nav();
  await main.getByText("Đã ghim · 1").waitFor();
  for (const term of ["do dong", "Tóc yếu", "ben mau", "không có"]) {
    await fill("Tìm trong toàn kho", term);
    assert.equal(await main.locator(".technical-note").count(), Number(term !== "không có"));
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(async () => {
    const { createBackup } = await import("/js/services/backup.js");
    const { prepareRestore } = await import("/js/services/restore.js");
    const { loadAssistant, saveAssistant } = await import("/js/services/assistant.js");
    const original = await loadAssistant();
    const file = await createBackup();
    const value = structuredClone(original.value);
    delete value.technical;
    await saveAssistant(value, original.revision);
    await (await prepareRestore(file)).apply();
    const restored = await loadAssistant();
    if (JSON.stringify(original) !== JSON.stringify(restored)) throw Error("Restore mismatch");
  });
  console.log("Technical library offline, folders, search, notes and restore OK");
}
server.listen(0, "127.0.0.1", async () => {
  let browser, page;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    page = await testPage(await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true }));
    await run(page, "http://127.0.0.1:" + server.address().port);
  } catch (error) {
    console.error(error);
    if (page) console.error((await page.locator("body").innerText()).slice(-600));
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
