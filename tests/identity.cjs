const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage } = require("./server.cjs");
const server = testServer("HomIdentityTEST");

server.listen(0, "127.0.0.1", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const page = await testPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true });
    page.setDefaultTimeout(5000);
    const main = page.locator("main");
    const customers = () => page.click("nav [data-route=customers]");
    const click = name => main.getByText(name, { exact: true }).click();
    const shot = async (name, target) => {
      for (const width of [320, 375, 430, 768, 1024, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => {
          const root = document.documentElement;
          for (const mode of ["dark", "light"]) {
            root.dataset.mode = mode;
            if (root.scrollWidth > innerWidth) throw Error("Overflow " + innerWidth);
            for (const group of document.querySelectorAll(".identity-marks")) {
              if (group.getBoundingClientRect().right > group.parentElement.getBoundingClientRect().right + 1)
                throw Error("Marks outside name " + innerWidth);
            }
          }
        });
      }
      if (process.env.IDENTITY_SHOTS) {
        if (target) await target.scrollIntoViewIfNeeded();
        else await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: process.env.IDENTITY_SHOTS + "/" + name + ".png" });
      }
    };
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    const customer = await page.evaluate(async () => {
      const { openDB } = await import("/js/db.js");
      if ((await openDB()).name !== "HomIdentityTEST") throw Error("Wrong DB");
      const { saveCustomer } = await import("/js/services/customers.js");
      const { withFaceMark } = await import("/js/icons.js");
      const types = ["other", "phone", "facebook", "zalo"];
      const channels = types.map(type => ({ type, accountName: type === "zalo" ? "Mây Hạ" : "" }));
      const sample = withFaceMark(document.createElement("span"), { channels: [...channels, ...channels], faceRegistered: 1 });
      if (sample.querySelectorAll("[role=img]").length !== 4) throw Error("Repeated or inferred marks");
      await saveCustomer({ name: "Hà An TEST", phone: "0901234567", note: "EasySalon Zalo" });
      for (const [i, name] of ["Minh Anh", "Bảo Ngọc", "Bích Lan", "Thanh Hà"].entries())
        await saveCustomer({ name: name + " TEST", channels: [channels[i]] });
      await saveCustomer({ name: "Nguyễn Thị Ngọc Mai Phương TEST", channels });
      return saveCustomer({ name: "An Nhiên TEST", phone: "0901111222", channels, faceRegistered: true });
    });
    await customers();
    const row = name => main.locator(".customer-name").filter({ hasText: name });
    await row("An Nhiên").waitFor();
    assert.equal(await row("Hà An").locator(".identity-marks").count(), 0);
    for (const [name, type] of Object.entries({ Minh: "other", Bảo: "phone", Bích: "facebook", Thanh: "zalo" }))
      assert.equal(await row(name).locator("." + type + "-mark").count(), 1);
    assert.deepEqual(await row("An Nhiên").locator("[role=img]").evaluateAll(nodes => nodes.map(n => n.ariaLabel)),
      ["Đã đăng ký nhận diện khuôn mặt", "Zalo", "Facebook", "Điện thoại", "Khác"]);
    await shot("customers");
    await click(customer.name);
    await main.locator(".contact-copy").first().waitFor();
    await shot("profile");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    for (const [label, value] of [["tên Zalo", "Mây Hạ"], ["tên Facebook", customer.name], ["SĐT", customer.phone]]) {
      await main.getByLabel("Sao chép " + label).click();
      await page.waitForFunction(async value => await navigator.clipboard.readText() === value, value);
    }
    await page.evaluate(() => {
      navigator.clipboard.write = async () => { throw new DOMException("Denied", "NotAllowedError"); };
    });
    await main.getByLabel("Sao chép tên Zalo").click();
    assert.equal(await main.getByLabel("Sao chép thủ công").inputValue(), "Mây Hạ");
    await click("Ghi thu");
    await main.getByText(/Zalo · Mây Hạ/).waitFor();
    assert.equal(await main.locator(".identity-marks > span").count(), 5);
    await page.waitForFunction(() => !document.querySelector(".toast"));
    await shot("income");
    await page.evaluate(async c => {
      const { saveCustomer } = await import("/js/services/customers.js");
      await saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, channels: [{ type: "other" }], faceRegistered: false });
    }, customer);
    await page.reload();
    await customers();
    await row("An Nhiên").locator(".other-mark").waitFor();
    assert.equal(await row("An Nhiên").locator("[role=img]").count(), 1);
    await page.click("header [data-route=more]");
    await page.click("[data-route=backup]");
    const storage = main.locator("[data-storage]");
    await storage.waitFor();
    await storage.evaluate(async panel => {
      const { storagePanel } = await import("/js/screens/backup.js");
      await storagePanel(panel, { persisted: async () => false, persist: async () => false,
        estimate: async () => ({ usage: 1250000, quota: 500000000 }) });
    });
    await storage.locator("button").click();
    assert.match(await storage.innerText(), /Chưa được cấp.*1.3 MB.*500.0 MB/);
    assert.match(await main.innerText(), /dữ liệu cá nhân và chưa được mã hóa/);
    await shot("storage", storage);
    await main.locator("details summary").first().click();
    assert.match(await main.innerText(), /Lưu vào Tệp → iCloud Drive/);
    console.log("Identity, contact copy, storage denial and backup warning OK");
  } finally {
    await browser.close();
    server.close();
  }
});
