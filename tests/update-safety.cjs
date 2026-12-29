const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, testPage, snapshot, currentCache } = require("./server.cjs");

let update = false, failure;
const server = testServer("HomBeautyUpdateTEST", {
  offerUpdate: () => update,
  fault(req, res, body, type) {
    if (req.url !== failure?.path) return false;
    failure.hit = true;
    res.writeHead(failure.status || 200, { "Content-Type": failure.type || type, ...failure.headers });
    res.end(failure.body ?? body);
    return true;
  }
});

async function rejectBrokenUpdates(page) {
  await page.evaluate(async () => {
    const db = await (await import("/js/db.js")).openDB();
    if (db.name !== "HomBeautyUpdateTEST") throw Error("TEST only");
    const { saveCustomer } = await import("/js/services/customers.js");
    await saveCustomer({ name: "TEST C7" });
    window.original = navigator.serviceWorker.controller;
  });
  const before = await snapshot(page);
  update = true;
  for (failure of [
    { path: "/js/app.js", status: 404 },
    { path: "/css/base.css", type: "text/html" },
    { path: "/js/db.js", body: "<html>error</html>" },
    { path: "/js/config.js", body: "export const CONFIG = { APP_VERSION: 'old' };" },
    { path: "/manifest.json", body: "{" },
    { path: "/assets/hom-beauty.png", status: 404 },
    { path: "/assets/icons/icon-192.png", body: "invalid" },
    { path: "/", body: "<!doctype html><title>Other release</title>" },
    { path: "/index.html", status: 302, headers: { Location: "/" } },
    // Cache.put rejects Vary: * even though the response passes byte validation.
    { path: "/manifest.json", headers: { Vary: "*" } }
  ]) {
    const state = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const found = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error("No update found")), 10000);
        reg.addEventListener("updatefound", () => {
          clearTimeout(timeout);
          resolve(reg.installing);
        }, { once: true });
      });
      await reg.update();
      const worker = await found;
      while (worker.state === "installing")
        await new Promise(resolve => worker.addEventListener("statechange", resolve, { once: true }));
      return [worker.state, !!reg.waiting, reg.active === original,
        navigator.serviceWorker.controller === original, await caches.keys()];
    });
    assert.ok(failure.hit, failure.path);
    assert.deepEqual(state, ["redundant", false, true, true, [currentCache]], failure.path);
    assert.ok(await page.locator("#update-banner").isHidden());
  }
  failure = null;
  // A cache miss must not inject the newer config into the current shell.
  await page.evaluate(async name => {
    const cache = await caches.open(name);
    const config = await cache.match("/js/config.js");
    await cache.delete("/js/config.js");
    const mixed = await fetch("/js/config.js").then(() => true, () => false);
    await cache.put("/js/config.js", config);
    if (mixed) throw Error("Accepted config from a different build");
  }, currentCache);
  await page.context().setOffline(true);
  await page.reload();
  await page.locator(".month-summary").waitFor();
  assert.equal(await page.evaluate(async () => (await import("/js/config.js")).CONFIG.APP_VERSION),
    "0.9.24-dev");
  assert.deepEqual(await snapshot(page), before);
  console.log("C7: rejected broken, mixed and uncacheable shells, old app offline and 16 stores unchanged");
}

async function protectDrafts(page, url) {
  await page.context().setOffline(false);
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await page.locator("#update-button").waitFor();
  const nav = route => page.click('.bottom-nav [data-route="' + route + '"]');
  const start = await page.evaluate(() => performance.timeOrigin);
  async function stay(action) {
    let prompt;
    page.once("dialog", dialog => { prompt = dialog.message(); return dialog.dismiss(); });
    await action();
    assert.match(prompt, /chưa lưu/);
    assert.equal(await page.evaluate(() => document.querySelector("#app").inert), false);
  }
  async function checkDraft(input, value) {
    await stay(() => nav("calendar"));
    await stay(() => page.click("#update-button"));
    assert.equal(await input.inputValue(), value);
    assert.equal(await page.evaluate(() => performance.timeOrigin), start);
  }
  async function saveWhileUpdating() {
    let asked = false;
    const accept = dialog => { asked = true; return dialog.accept(); };
    page.on("dialog", accept);
    await page.locator("main form").evaluate(form => {
      form.requestSubmit();
      document.querySelector("#update-button").click();
      document.querySelector(".bottom-nav [data-route=calendar]").click();
      if (!form.isConnected || document.querySelector("#app").inert) throw Error("Left during save");
    });
    page.off("dialog", accept);
    assert.equal(asked, false);
  }
  await page.click("header [data-route=reports]");
  await nav("calendar");
  await page.click(".ledger-kpi");
  await page.click(".rp-kpi > button");
  const goal = page.locator(".rp-kpi input");
  await goal.fill("67890");
  await page.locator(".money-pad").getByText("Hoàn tất",{exact:true}).click();
  assert.equal(await page.locator(".money-pad").count(),0);
  await checkDraft(goal, "67.890");
  await stay(() => nav("calendar"));
  await stay(() => page.click("[data-action=next]"));
  const date = page.locator(".rp-filter input");
  const initialDate = await date.inputValue();
  await stay(() => date.fill("2020-03"));
  assert.equal(await date.inputValue(), initialDate);
  await stay(() => page.selectOption(".rp-mode select", "week"));
  assert.equal(await page.inputValue(".rp-mode select"), "month");
  assert.equal(await goal.inputValue(), "67.890");
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name !== "auditLogs") return add.apply(this, args);
      IDBObjectStore.prototype.add = add;
      throw Error("TEST write failed");
    };
  });
  await saveWhileUpdating();
  await page.locator(".rp-kpi [role=alert]:not(:empty)").waitFor();
  await checkDraft(goal, "67.890");
  await saveWhileUpdating();
  await page.getByText("Sửa mục tiêu").waitFor();

  for (const route of ["service-catalog", "expense-catalog"]) {
    await nav("calendar");
    await page.click("header [data-route=more]");
    assert.equal(await page.innerText(".app-version [data-update-state]"), "Đã có phiên bản mới.");
    await page.click('main [data-route="' + route + '"]');
    if (route === "service-catalog") await page.locator(".catalog-row").first().click();
    const edit = page.getByText("Sửa", { exact: true });
    await edit.first().click();
    const name = page.locator("form input[name=name]");
    await name.fill("TEST " + route);
    await checkDraft(name, "TEST " + route);
    if (route === "service-catalog") await stay(() => page.getByText("Hủy", {exact:true}).click());
    else await stay(() => edit.last().click());
    if (route === "expense-catalog") await stay(() => page.getByText("Ẩn", { exact: true }).first().click());
    await saveWhileUpdating();
    await page.locator("main .card").getByText("TEST " + route, { exact: true }).waitFor();
    if (route === "service-catalog") {
      await page.click("header [data-workspace-back]");
      await page.locator(".catalog-row").first().waitFor();
    }
  }

  await nav("calendar");
  await page.click("[data-quick-finance=income]");
  await page.getByRole("button", {name:"Khách mới",  exact: true }).click();
  const note = page.locator("dialog textarea");
  await page.locator("dialog summary").click();
  await note.fill("TEST draft");
  await page.goBack();
  await page.waitForFunction(() => history.state?.workspace);
  assert.equal(await note.inputValue(), "TEST draft");
  await page.evaluate(() => document.querySelector("#update-button").click());
  assert.equal(await note.inputValue(), "TEST draft");
  assert.equal(await page.locator("#app").evaluate(el => el.inert), false);
  await page.getByRole("dialog").getByText("Hủy").click();

  for (const route of ["backup", "csv"]) {
    await nav("calendar");
    await page.click("header [data-route=more]");
    assert.equal(await page.innerText(".app-version [data-update-state]"), "Đã có phiên bản mới.");
    await page.click('main [data-route="' + route + '"]');
    const action = page.locator(".backup-panel .btn-primary");
    await action.evaluate(button => {
      button.click();
      document.querySelector("#update-button").click();
      if (!button.disabled || document.querySelector("#app").inert) throw Error("Left during export");
    });
    await page.locator(".backup-panel .btn-primary:enabled").waitFor();
  }

  await nav("calendar");
  await page.click("header [data-route=reports]");
  await nav("calendar");
  await page.click(".ledger-kpi");
  await page.click(".rp-kpi > button");
  assert.equal(await goal.inputValue(), "67.890");
  await goal.fill("12345");
  const saved = await snapshot(page);
  const other = await page.context().newPage();
  await other.goto(url);
  await other.locator("#update-button").waitFor();
  await Promise.all([other.waitForEvent("load"), other.click("#update-button")]);
  await page.locator("#update-banner").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => performance.timeOrigin), start);
  assert.equal(await goal.inputValue(), "12.345");
  assert.deepEqual(await snapshot(other), saved);
  assert.equal(await other.evaluate(async () => (await import("/js/config.js")).CONFIG.APP_VERSION),
    "0.9.24-dev+test");
  console.log("C8: KPI, filters, both catalogs, saves and update from another tab preserved drafts and stored data");
}

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
    const page = await testPage(await browser.newContext());
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => { throw error; });
    const url = "http://127.0.0.1:" + server.address().port + "/";
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
    await rejectBrokenUpdates(page);
    await protectDrafts(page, url);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
