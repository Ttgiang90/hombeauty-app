const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer } = require("./server.cjs");
const files = require("../scripts/production.json");

const scope = "/hombeauty-app/";
let revision;
const server = testServer("HomBeautyReleaseTEST", { scope, revision: () => revision });
const cache = "hombeauty-app-v0.7.5.3-b3";

async function open(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => { throw error; });
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", e => window.violations.push(e.effectiveDirective));
  });
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), url);
  assert.equal(await page.evaluate(async () => (await (await import("./js/db.js")).openDB()).name),
    "HomBeautyReleaseTEST");
  return page;
}

async function installed(page, url) {
  assert.deepEqual(await page.evaluate(() => caches.keys()), [cache]);
  const cached = await page.evaluate(async name =>
    (await (await caches.open(name)).keys()).map(r => r.url), cache);
  assert.deepEqual(cached.sort(), files.map(f => url + (f === "sw.js" ? "" : f)).sort());
  await page.context().setOffline(true);
  await page.goto(url + "index.html");
  await page.locator("main .month-summary").waitFor();
  assert.equal(await page.evaluate(async () => (await import("./js/config.js")).CONFIG.APP_VERSION),
    "0.7.5.3-dev");
  assert.equal(await page.evaluate(() => Array.from(document.styleSheets).filter(s => s.cssRules.length).length), 4);
  assert.equal(await page.locator(".bottom-nav svg:visible").count(), 5);
  await page.evaluate(async () => {
    const manifest = await (await fetch("./manifest.json")).json();
    for (const { src } of manifest.icons) {
      const icon = new Image();
      icon.src = src;
      await icon.decode();
    }
  });
  assert.deepEqual(await page.evaluate(() => window.violations), []);
}

async function fresh(browser, url) {
  const page = await open(browser, url);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(installabilityErrors, []);
  // Every packaged module and stylesheet must actually load from this subpath.
  const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
  for (const f of files.filter(f => f.startsWith("js/") || f.startsWith("css/"))) {
    assert.ok(loaded.includes(url + f), f);
  }
  for (const file of ["test-db.html", "tests/fixture-write.cjs", "MASTER_CONTEXT.md", "package.json"]) {
    assert.equal((await page.request.get(url + file)).status(), 404);
  }
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  const app = { manifestId: url };
  await cdp.send("PWA.install", { ...app, installUrlOrBundleUrl: url });
  try {
    await installed(page, url);
    await cdp.send("PWA.changeAppUserSettings", { ...app, displayMode: "standalone" });
    const [window] = await Promise.all([browser.waitForEvent("page", { timeout: 15000 }), cdp.send("PWA.launch", app)]);
    await window.locator("main .month-summary").waitFor({ timeout: 15000 });
    assert.equal(await window.evaluate(() => matchMedia("(display-mode: standalone)").matches), true);
  } finally {
    await cdp.send("PWA.uninstall", app);
  }
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.inlineRan = true";
    document.head.append(script);
    fetch("data:text/plain,TEST").catch(() => {});
  });
  await page.waitForFunction(() => window.violations.includes("script-src-elem") &&
    window.violations.includes("connect-src"));
  assert.equal(await page.evaluate(() => window.inlineRan), undefined);
  await page.close();
  console.log("Fresh B3: Chromium installability, offline shell, icons, SVG and CSP OK");
}

async function upgrade(browser, url) {
  revision = "f6f02d5";
  const page = await open(browser, url);
  assert.deepEqual(await page.evaluate(() => caches.keys()), ["hombeauty-app-v0.7.5.2-b2-r2"]);
  const backup = await page.evaluate(async () => {
    const { saveCustomer } = await import("./js/services/customers.js");
    await saveCustomer({ name: "B2 TEST" });
    return (await (await import("./js/services/backup.js")).createBackup()).text();
  });
  assert.equal(JSON.parse(backup).appVersion, "0.7.5.2-dev");
  const snapshot = () => page.evaluate(async () => {
    const db = await (await import("./js/db.js")).openDB();
    const tx = db.transaction(db.objectStoreNames);
    return Promise.all([...db.objectStoreNames].map(name => new Promise((resolve, reject) => {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => resolve([name, req.result]);
      req.onerror = () => reject(req.error);
    })));
  });
  const before = await snapshot();
  assert.equal(before.length, 16);
  revision = undefined;
  const registration = await page.evaluateHandle(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    return reg;
  });
  await page.waitForFunction(reg => reg.waiting?.state === "installed", registration, { timeout: 45000 });
  await registration.dispose();
  await page.locator("#update-button").waitFor();
  assert.equal(await page.evaluate(async () => (await import("./js/config.js")).CONFIG.APP_VERSION),
    "0.7.5.2-dev");
  await Promise.all([page.waitForEvent("load"), page.click("#update-button")]);
  await installed(page, url);
  assert.deepEqual(await snapshot(), before);
  await page.evaluate(async text => {
    const { saveCustomer } = await import("./js/services/customers.js");
    const { prepareRestore } = await import("./js/services/restore.js");
    await saveCustomer({ name: "B3 offline TEST" });
    const plan = await prepareRestore(new File([text], "B2.json"));
    if (!(await plan.apply()).changed) throw Error("B2 restore did not run");
  }, backup);
  await page.reload();
  assert.deepEqual(await page.evaluate(async () =>
    (await (await import("./js/services/backup.js")).readBackupData())), JSON.parse(backup).data);
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  console.log("B2 → B3: controlled update, all 16 stores unchanged, offline write and B2 restore OK");
}

server.listen(0, "127.0.0.1", async () => {
  let context;
  try {
    const options = { channel: "chromium", executablePath: process.env.CHROMIUM };
    // A temporary regular profile is required for PWA installation (no incognito).
    context = await chromium.launchPersistentContext("", options);
    const url = "http://127.0.0.1:" + server.address().port + scope;
    await fresh(context, url);
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await context?.close();
    server.close();
  }
});
