const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot } = require("./server.cjs");
const server = testServer("HomAssistantStorageTEST");

async function setup() {
  for (const name of ["backup", "restore", "assistant"]) {
    Object.assign(window, await import("/js/services/" + name + ".js"));
  }
  window.api = await import("/js/db.js");
  window.statusText = async () => {
    const node = document.createElement("div");
    await (await import("/js/screens/backup.js")).showBackupStatus(node);
    return node.textContent;
  };
  window.receipt = async file => {
    const { data, exportedAt } = JSON.parse(await file.text());
    await api.updateRecord("settings", { key: "lastBackupAt", value: exportedAt,
      updatedAt: exportedAt, digest: await businessDigest(data) });
  };
}

async function geometry(page) {
  for (const [width, height, top, bottom] of [
    [320, 568, 20, 0], [375, 812, 44, 34], [430, 932, 59, 34], [768, 1024, 24, 20], [1024, 768, 24, 20]
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(([top, bottom]) => {
      const doc = document.documentElement;
      doc.style.setProperty("--safe-top", top + "px");
      doc.style.setProperty("--safe-bottom", bottom + "px");
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
        for (const mode of ["light", "dark"]) {
          Object.assign(doc.dataset, { theme, mode });
          const header = [...document.querySelector("header").children].filter(el => el.offsetWidth).map(el => el.getBoundingClientRect());
          if (header.some((r, i) => i && r.left < header[i-1].right) || doc.scrollWidth > innerWidth ||
              rect("header").height !== 48 + top) throw Error("Header " + innerWidth);
          if ([...document.querySelectorAll("button")].some(el => el.offsetHeight &&
              (el.offsetHeight < 44 || el.offsetWidth < 44))) throw Error("Touch targets");
          scrollTo(0, doc.scrollHeight);
          if (rect(".assistant-tabs").top !== rect("header").bottom ||
              rect(".assistant-tools").bottom > 0 ||
              rect(".assistant-row:last-child").bottom > rect("nav").top) throw Error("Scroll " + innerWidth);
        }
      }
      scrollTo(0, 0);
    }, [top, bottom]);
  }
}

async function run(browser, url) {
  const context = await browser.newContext({ isMobile: true, viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(7000);
  const page = await testPage(context);
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(setup);
  const first = await page.evaluate(async () => {
    window.oldFile = await createBackup();
    await receipt(oldFile);
    return { old: await oldFile.text(), library: await loadAssistant(), status: await statusText() };
  });
  assert.equal(first.library.revision, null);
  assert.doesNotMatch(first.status, /đã thay đổi/);
  const second = await testPage(context);
  await second.goto(url);
  await second.evaluate(setup);
  const attempts = await Promise.allSettled([page, second].map(p => p.evaluate(async value => {
    const item = name => ({ id: crypto.randomUUID(), name, text: "Gốc ❤️\n  tiếng Việt" + (name.endsWith("25") ? " {tên khách}" : ""), icon: "🦋" });
    value.personal.push(item("<img src=x onerror=alert(1)>"));
    for (let i = 1; i <= 25; i++) value.personal.push(item("Tin nhắn TEST " + i));
    value.posts.push(item("TEST"));
    value.admins.push({ id: crypto.randomUUID(), name: "TEST", icon: "🌸", code: "#TEST" });
    value.business[1].text = "Chào {tên khách}";
    return saveAssistant(value, null);
  }, first.library.value)));
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  assert.match(attempts.find(r => r.status === "rejected").reason.message, /đã thay đổi/);
  assert.match(await page.evaluate(() => statusText()), /đã thay đổi/);
  const saved = await page.evaluate(async () => {
    window.backup = await createBackup();
    await receipt(backup);
    const library = await loadAssistant();
    const plan = await prepareRestore(backup);
    if (plan.changed || (await plan.apply()).changed) throw Error("receipt-only restore");
    localStorage.setItem("hombeauty.identity", JSON.stringify({ text: "Thương hiệu rất dài ".repeat(4) }));
    return { library, text: await backup.text() };
  });
  assert.doesNotMatch(await page.evaluate(() => statusText()), /đã thay đổi/);
  await page.reload();
  await page.evaluate(setup);
  await page.locator(".month-summary").waitFor();
  await page.locator("nav [data-route=assistant]").click();
  await page.getByRole("button", { name: "Tin nhắn", exact: true }).click();
  await page.locator(".assistant-row").first().waitFor();
  assert.equal(await page.locator(".assistant-row img").count(), 0);
  assert.match(await page.locator(".assistant-row").first().innerText(), /<img/);
  await geometry(page);
  const scroll = await page.getByLabel("Thiết lập Trợ lý").evaluate(button => {
    scrollTo(0, 420);
    const y = scrollY;
    button.click();
    return y;
  });
  assert.ok(scroll > 0);
  await page.getByLabel("Thêm Admin").click();
  assert.equal(await page.evaluate(() => history.state.depth), 2);
  await page.getByLabel("Tên Admin").fill("Nháp");
  page.once("dialog", dialog => dialog.dismiss());
  await page.goBack();
  await page.waitForFunction(() => history.state?.depth === 2);
  assert.equal(await page.getByLabel("Tên Admin").inputValue(), "Nháp");
  page.once("dialog", dialog => dialog.accept());
  await page.goBack();
  await page.getByLabel("Thêm Admin").waitFor();
  await page.goBack();
  await page.getByLabel("Thiết lập Trợ lý").waitFor();
  assert.equal(await page.evaluate(() => scrollY), scroll);
  assert.equal(await page.innerText(".assistant-secondary [aria-pressed=true]"), "Tin nhắn");
  await page.locator(".assistant-open").first().click();
  await page.locator("textarea").fill("Bản nháp");
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--keyboard", "280px");
    const dock = document.querySelector(".action-dock").getBoundingClientRect();
    if (dock.bottom !== innerHeight - 280) throw Error("Keyboard");
  });
  await second.evaluate(async () => {
    const { value, revision } = await loadAssistant();
    value.admins[0].code = "#NEW";
    await saveAssistant(value, revision);
  });
  await page.locator("main .action-dock button").click();
  await page.getByText(/Kho Trợ lý đã thay đổi/).waitFor();
  assert.equal(await page.locator("textarea").inputValue(), "Bản nháp");
  page.once("dialog", d => d.dismiss());
  await page.goBack();
  await page.waitForFunction(() => history.state?.depth === 1);
  assert.equal(await page.locator("textarea").inputValue(), "Bản nháp");
  page.once("dialog", d => d.accept());
  await page.goBack();
  await page.locator(".assistant-tabs").waitFor();
  assert.match(await page.evaluate(() => statusText()), /đã thay đổi/);
  const linkKey = await page.evaluate(async () => {
    const { saveShortcut } = await import("/js/screens/shortcut.js");
    const { id } = (await loadAssistant()).value.admins[0];
    if (!saveShortcut(id, "Phím cũ TEST")) throw Error("Missing mapping");
    return "hombeauty.assistant.shortcut.v1." + id;
  });
  await page.getByLabel("Thiết lập Trợ lý").click();
  await page.locator(".assistant-open").first().click();
  const link = page.getByLabel("Tên Phím tắt iPhone");
  assert.equal(await link.inputValue(), "Phím cũ TEST");
  await link.fill("Link stale TEST");
  for (const button of [".action-dock button", ".assistant-delete"]) {
    if (button === ".assistant-delete") page.once("dialog", d => d.accept());
    await page.locator("main " + button).click();
    await page.waitForFunction(() => !document.querySelector("main [inert]"));
    await page.getByText(/Kho Trợ lý đã thay đổi/).waitFor();
    assert.equal(await page.evaluate(k => JSON.parse(localStorage[k]).name, linkKey), "Phím cũ TEST");
    assert.equal(await link.inputValue(), "Link stale TEST");
  }
  page.once("dialog", d => d.accept());
  await page.click("header [data-workspace-back]");
  const before = await snapshot(page);
  await page.evaluate(text => { window.fullFile = new File([text], "TEST.json"); }, saved.text);
  await assert.rejects(page.evaluate(async () => {
    const file = JSON.parse(await window.fullFile.text());
    file.data.settings.find(row => row.key === "assistant").value.business.pop();
    file.checksum = await checksum(file);
    await prepareRestore(new File([JSON.stringify(file)], "invalid.json"));
  }), /settings/);
  await assert.rejects(page.evaluate(async () => {
    const { defaults } = await import("/js/assistant.js");
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(row) {
      if (this.name === "settings" && row.key === "assistant") return original.call(this, { ...row, value: defaults() });
      return original.call(this, row);
    };
    try { await (await prepareRestore(window.fullFile)).apply(); }
    finally { IDBObjectStore.prototype.add = original; }
  }), /không khớp/);
  assert.deepEqual(await snapshot(page), before);
  assert.equal(await second.evaluate(k => JSON.parse(localStorage[k]).name, linkKey), "Phím cũ TEST");
  const prior = await page.evaluate(async () => {
    const file = await createBackup();
    const result = await (await prepareRestore(window.fullFile)).apply();
    if (!result.changed) throw Error("Missing restore");
    const recovery = JSON.parse(await (await createRecoveryBackup()).text());
    return [recovery.data, JSON.parse(await file.text()).data, await loadAssistant()];
  });
  assert.equal(await second.evaluate(k => localStorage.getItem(k), linkKey), null);
  assert.deepEqual(prior[0], prior[1]);
  assert.deepEqual(prior[2], saved.library);
  await assert.rejects(second.evaluate(async () => {
    const current = await loadAssistant();
    return saveAssistant(current.value, current.revision);
  }), /hết hiệu lực/);
  await page.reload();
  await page.evaluate(setup);
  assert.equal(await page.evaluate(async () => {
    const { shortcutAction } = await import("/js/screens/shortcut.js");
    return shortcutAction((await loadAssistant()).value.admins[0], () => {});
  }), null);
  const restored = await page.evaluate(async old => {
    await (await prepareRestore(new File([old], "old.json"))).apply();
    return loadAssistant();
  }, first.old);
  assert.deepEqual(restored, first.library);
  console.log("Assistant: 12 palettes, sticky tabs, safe area, keyboard, XSS, two writers, receipts, backup, snapshot, rollback, session and old file OK");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    await run(browser, "http://127.0.0.1:" + server.address().port);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
