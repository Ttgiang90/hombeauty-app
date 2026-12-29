const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { testServer, snapshot, currentCache: cache } = require("./server.cjs");
const files = require("../scripts/production.json");

const legacyScope = "/hombeauty-app/";
const legacy = testServer("HomBeautyReleaseTEST", { scope: legacyScope, revision: () => "dcbf1c7" });
let revision, offerUpdate = false;
const server = testServer("HomBeautyReleaseTEST", {
  revision: () => revision, offerUpdate: () => offerUpdate
});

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
    "0.9.24-dev");
  assert.equal(await page.evaluate(() => Array.from(document.styleSheets).filter(s => s.cssRules.length).length),
    files.filter(file => file.endsWith(".css")).length);
  assert.equal(await page.locator(".bottom-nav svg:visible").count(), 6);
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

async function exportB3(page) {
  // Generate linked TEST records using the accepted B3 services.
  await page.evaluate(async () => {
    const { saveCustomer } = await import("./js/services/customers.js");
    const { getCatalog, saveCatalogItem } = await import("./js/services/catalog.js");
    const { createExpense, createIncome } = await import("./js/services/finance.js");
    const { cards } = await import("./js/services/cards.js");
    const { appointments } = await import("./js/services/appointments.js");
    const { saveMonthlyGoal } = await import("./js/services/reports.js");
    const { serviceGroups, expenseCategories } = await getCatalog();
    const { id: serviceId } = await saveCatalogItem("services", {
      groupId: serviceGroups[0].id, name: "TEST", defaultPrice: 50000
    });
    const { id: variantId } = await saveCatalogItem("serviceVariants", {
      serviceId, name: "TEST dài", defaultPrice: 60000
    });
    const { id: customerId } = await saveCustomer({ name: "B3 TEST" });
    const businessDate = "2026-12-12";
    await createExpense({ businessDate, categoryId: expenseCategories[0].id, amount: 12000 });
    await createIncome({ businessDate, customerId, items: [{ serviceId, variantId }] });
    const { card } = await cards.sellCard({ businessDate, customerId, serviceId,
      purchasedSessions: 3, salePrice: 90000, receivedAmount: 90000 });
    const booking = await appointments.createAppointment({ businessDate, customerId,
      startTime: "10:00", plannedServices: [{ serviceId }] });
    await cards.useCard({ businessDate, customerId, cardId: card.id,
      appointmentId: booking.id, expectedAppointmentUpdatedAt: booking.updatedAt });
    await saveMonthlyGoal("2026-12", 500000);
  });
  await page.click('.bottom-nav [data-route="more"]');
  await page.click('[data-route="backup"]');
  await page.getByText("Tạo bản sao lưu JSON").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Tải file JSON").click()]);
  const buffer = require("node:fs").readFileSync(await download.path());
  const json = JSON.parse(buffer);
  assert.deepEqual([json.appVersion, json.backupVersion, json.dbVersion], ["0.7.5.3-dev", 1, 2]);
  const { localState, restoreSnapshots, ...data } = await snapshot(page);
  assert.equal(Object.keys(data).length, 14);
  for (const [name, rows] of Object.entries(data)) assert.ok(rows.length, name);
  assert.deepEqual(json.data, data);
  return { name: download.suggestedFilename(), mimeType: "application/json", buffer };
}

async function migrate(page, file, original) {
  const before = await snapshot(page);
  for (const [name, rows] of Object.entries(before)) {
    if (name !== "localState") assert.deepEqual(rows, [], name);
  }
  assert.notDeepEqual(before.localState, original.localState);
  const preview = async () => {
    await page.click('header [data-route="more"]');
    await page.click('[data-route="restore"]');
    await page.locator('[data-restore] input[type="file"]').setInputFiles(file);
  };
  await preview();
  await page.locator("[data-agree]").check();
  assert.deepEqual(await snapshot(page), before);
  page.once("dialog", dialog => dialog.accept());
  await page.click("[data-apply]");
  await Promise.all([page.waitForEvent("load"), page.click("[data-reload]")]);
  const restored = await snapshot(page);
  const { localState, restoreSnapshots, ...data } = restored;
  assert.deepEqual(data, JSON.parse(file.buffer).data);
  assert.equal(localState.length, 1);
  assert.notDeepEqual(localState, before.localState);
  assert.ok(!original.localState.includes(localState[0]));
  assert.equal(restoreSnapshots.length, 1);
  assert.deepEqual(restoreSnapshots[0].payload.data,
    Object.fromEntries(Object.keys(data).map(name => [name, []])));
  await preview();
  await page.getByText(/Không có thay đổi. Dữ liệu và bản dự phòng được giữ nguyên/).waitFor();
  assert.deepEqual(await snapshot(page), restored);
  const exported = await page.evaluate(async () => {
    const { createBackup } = await import("./js/services/backup.js");
    return JSON.parse(await (await createBackup()).text());
  });
  assert.equal(exported.appVersion, "0.9.24-dev");
  assert.deepEqual(exported.data, data);
  await page.evaluate(async () => {
    const { saveCustomer } = await import("./js/services/customers.js");
    await saveCustomer({ name: "B4 offline TEST" });
  });
  await page.reload();
  assert.equal((await snapshot(page)).customers.length, data.customers.length + 1);
}

async function fresh(browser, url, oldUrl) {
  // Same browser profile and DB name. Only the origin separates storage.
  const old = await open(browser, oldUrl);
  const file = await exportB3(old);
  const original = await snapshot(old);
  assert.notEqual(new URL(oldUrl).origin, new URL(url).origin);
  // Observe from document creation. A final hidden banner alone misses a flash
  // while the first worker transitions from installed to activating.
  await browser.addInitScript(() => {
    window.sawUpdate = false;
    new MutationObserver(records => {
      if (records.some(r => r.target.id === "update-banner" && !r.target.hidden)) {
        window.sawUpdate = true;
      }
    }).observe(document, { subtree: true, attributeFilter: ["hidden"] });
  });
  const page = await open(browser, url);
  assert.equal(await page.evaluate(() => window.sawUpdate), false, "first install advertised an update");
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(installabilityErrors, []);
  // Every packaged module and stylesheet must actually load at the new root.
  const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
  for (const f of files.filter(f => f.startsWith("js/") || f.startsWith("css/"))) {
    assert.ok(loaded.includes(url + f), f);
  }
  for (const file of ["test-db.html", "tests/fixture-write.cjs", "MASTER_CONTEXT.md", "package.json", "scripts/build.mjs", "hombeauty-app/"]) {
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
    assert.equal(window.url(), url);
    assert.equal(await window.evaluate(() => window.sawUpdate), false, "standalone launch advertised an update");
    await migrate(window, file, original);
    const migrated = await snapshot(window);
    const otherTabStart = await page.evaluate(() => performance.timeOrigin);
    assert.equal(await page.evaluate(() => window.sawUpdate), false, "offline reopen advertised an update");
    offerUpdate = true;
    await browser.setOffline(false);
    await acceptUpdate(window, "0.9.24-dev", page);
    await page.locator("#update-banner").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => performance.timeOrigin), otherTabStart);
    console.log("No install prompt, real waiting worker shown, stale prompt cleared without reloading other tab");
    await browser.setOffline(true);
    await window.reload();
    assert.equal(await window.evaluate(async () => (await import("./js/config.js")).CONFIG.APP_VERSION),
      "0.9.24-dev+test");
    assert.deepEqual(await snapshot(window), migrated);
    await old.reload();
    assert.deepEqual(await snapshot(old), original);
    assert.deepEqual(await old.evaluate(() => caches.keys()), ["hombeauty-app-v0.7.5.3-b3"]);
    assert.deepEqual(await page.evaluate(() => caches.keys()), [cache + "-test"]);
    console.log("B3 subpath → independent D3 root: offline JSON restore, 14 populated stores, re-export, D3 update and B3 preservation OK");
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
  console.log("Fresh D3: Chromium installability, offline shell, icons, SVG and CSP OK");
}

async function acceptUpdate(page, currentVersion, otherTab) {
  const registration = await page.evaluateHandle(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    return reg;
  });
  await page.waitForFunction(reg => reg.waiting?.state === "installed", registration, { timeout: 45000 });
  await registration.dispose();
  await page.locator("#update-button").waitFor();
  if (otherTab) await otherTab.locator("#update-banner").waitFor();
  assert.equal(await page.evaluate(async () => (await import("./js/config.js")).CONFIG.APP_VERSION),
    currentVersion);
  await Promise.all([page.waitForEvent("load"), page.click("#update-button")]);
}

async function upgrade(browser, url, base, version, previousCache) {
  offerUpdate = false;
  revision = base;
  const page = await open(browser, url);
  if (!previousCache) {
    [previousCache] = await page.evaluate(() => caches.keys());
    if (base === "40b04c5") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.13-dev-d3-"));
    else if (base === "8a00b3c") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.16-dev-d3-"));
    else if (base === "f4e9d8f") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.17-dev-d3-"));
    else if (base === "5148a15") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.18-dev-d3-"));
    else if (base === "3654a29") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.19-dev-d3-"));
    else if (base === "2bd9e2e") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.20-dev-d3-"));
    else if (base === "2da724a") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.23-dev-d3-"));
    else if (base === "3fa151e") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.22-dev-d3-"));
    else if (base === "32a927a") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.21-dev-d3-"));
    else if (base === "38e1f2d") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.15-dev-d3-"));
    else if (base === "ecf0c10") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.14-dev-d3-"));
    else if (base === "794cfa0") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.12-dev-d3-"));
    else if (base === "74e348c") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.11.1-dev-d3-"));
    else if (base === "1dbb393") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.11-dev-d3-"));
    else if (base === "58b51bf") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.10-dev-d3-"));
    else if (base === "d411f14") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.9-dev-d3-"));
    else if (base === "e90f2df") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.8.1-dev-d3-"));
    else if (base === "7cab41e") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.7-dev-d3-"));
    else if (base === "17b5527") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.6-dev-d3-"));
    else if (base === "6cda60b") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.5.1-dev-d3-"));
    else if (base === "811a155") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.5-dev-d3-"));
    else if (base === "0a9567d") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.4-dev-d3-"));
    else if (base === "f6aebea") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.1-dev-d3-"));
    else if (base === "8074864") assert.ok(previousCache.startsWith("hombeauty-app-v0.9.0-rc.1-d3-"));
    else if (base === "63a7812") assert.match(previousCache, /^hombeauty-app-v0\.8\.4\.1-d3-[0-9a-f]{64}$/);
    else assert.match(previousCache, base === "3c4a004" ? /^hombeauty-app-v0\.8\.4-d3-[0-9a-f]{64}$/ : /^hombeauty-app-v0\.8\.3\.1-d3-[0-9a-f]{64}$/);
  }
  assert.deepEqual(await page.evaluate(() => caches.keys()), [previousCache]);
  // Reopen like an existing installation, without the old release's stale prompt.
  await page.reload();
  await page.locator("main .month-summary").waitFor();
  assert.equal(await page.locator("#update-banner").isHidden(), true);
  if (["3c4a004", "0a9567d", "811a155", "6cda60b", "17b5527", "7cab41e"].includes(base)) await page.evaluate(async () => {
    const { saveAssistant, loadAssistant } = await import("./js/services/assistant.js");
    const { value } = await loadAssistant();
    const item = name => ({ id: crypto.randomUUID(), name, icon: "💌", text: "  Bản gốc\n" });
    value.personal.push(item("Lời chào"));
    value.posts.push(item("Bài B"), item("Bài A"));
    value.admins.push({ id: crypto.randomUUID(), name: "Admin A", icon: "📍", code: "#TEST" });
    value.business[1].text = "Hẹn {tên khách}";
    await saveAssistant(value, null);
    localStorage.setItem("hombeauty.assistant.tabs", JSON.stringify({ main: "group", group: "admins", messages: "personal" }));
  });
  if (["8074864", "f6aebea", "0a9567d", "811a155", "6cda60b", "17b5527", "7cab41e", "5148a15", "3654a29", "2bd9e2e", "32a927a", "3fa151e", "2da724a"].includes(base)) await page.evaluate(async base => {
    const { getCatalog, saveCatalogItem } = await import("./js/services/catalog.js");
    const { createIncome, createExpense } = await import("./js/services/finance.js");
    const { serviceGroups, expenseCategories } = await getCatalog();
    const { id: serviceId } = await saveCatalogItem("services", {
      name: "Gội TEST", groupId: serviceGroups[0].id, defaultPrice: 50000
    });
    const businessDate = "2026-01-10";
    await createIncome({ businessDate, items: [{ serviceId, quantity: 2 }], receivedAmount: 90000 });
    await createExpense({ businessDate, categoryId: expenseCategories[0].id, amount: 15000 });
    if (["0a9567d", "811a155", "6cda60b", "17b5527", "7cab41e", "5148a15", "3654a29", "2bd9e2e", "32a927a", "3fa151e", "2da724a"].includes(base)) {
      const { saveCustomer } = await import("./js/services/customers.js");
      const { cards } = await import("./js/services/cards.js");
      const { id: customerId } = await saveCustomer({ name: "TEST", faceRegistered: true, isKnownCustomer: true, channels: [{ type: "zalo", accountName: "Mây" }] });
      const { card } = await cards.sellCard({ businessDate, customerId, serviceId, purchasedSessions: 8, salePrice: 2000000 });
      await cards.useCard({ businessDate, cardId: card.id, sessionsUsed: 2 });
      await cards.setLocked(card.saleTransactionId, true, (await cards.getCard(card.id)).updatedAt);
    }
  }, base);
  if (base === "ecf0c10" || base === "5148a15" || base === "3654a29" || base === "2bd9e2e" || base === "32a927a" || base === "3fa151e" || base === "2da724a") await page.evaluate(async () => {
    const { loadPersonal, savePersonal } = await import("./js/services/personal.js");
    const { reconcile, cashSource, markIncluded } = await import("./js/services/fund.js");
    const row = await loadPersonal();
    const book = structuredClone(row.value);
    const date = "2026-01-10";
    reconcile(book,cashSource({transactions:[],expenses:[]}),12000000,date);
    book.entries.push({id:"late", date, kind:"expense", amount:150000, category:"Ăn uống",note:"TEST"});
    markIncluded(book,"personal:late",true);
    book.plans["2026-01"] = {budget:4200000,savings:500000,savingsInFund:true,limits:[]};
    await savePersonal(row,book);
  });
  if (base === "e90f2df") await page.evaluate(async () => {
    const { savePlan } = await import("./js/services/plans.js");
    for (const month of ["2026-12", "2026-11"]) {
      const fixed = [{ id: crypto.randomUUID(), label: "Thuê TEST", amount: 8000000 }];
      await savePlan(month, { version: 1, month, fixed, rate: month === "2026-11" ? 1500 : 0,
        owner: 7000000, average: 100000 }, null);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  });
  if (base === "7cab41e") await page.evaluate(() => {
    localStorage.setItem("hombeauty.assistant.shortcut", JSON.stringify({ enabled: true, name: "TEST cũ" }));
  });
  const backup = await page.evaluate(async () => {
    const { saveCustomer } = await import("./js/services/customers.js");
    await saveCustomer({ name: "Previous release TEST" });
    return (await (await import("./js/services/backup.js")).createBackup()).text();
  });
  assert.equal(JSON.parse(backup).appVersion, version);
  const studio = { design: "zen", density: "compact", tone: "deep", dateStyle: "weekday" };
  const verifyStudio = ["3fa151e", "2da724a"].includes(base);
  const mode = base === "2da724a" ? "comfort" : "dark";
  const preferences = { studio, displayMode: mode };
  if (mode === "comfort") {
    Object.assign(studio, { comfort: 73, face: "serif", material: "flat", navigation: "labels" });
    preferences.identity = { logo: true, name: true, text: "Salon TEST", font: "serif" };
    preferences.looks = [{ name: "TEST", theme: "olive", mode, styles: studio }];
  }
  async function checkAppearance() {
    const saved = await page.evaluate(keys => Object.fromEntries(keys.map(key =>
      [key, localStorage.getItem("hombeauty." + key)])), Object.keys(preferences));
    for (const [key, value] of Object.entries(preferences))
      assert.equal(saved[key], key === "displayMode" ? value : JSON.stringify(value));
    const active = await page.evaluate(() => ({ ...document.documentElement.dataset }));
    for (const [key, value] of Object.entries({ ...studio, mode })) assert.equal(active[key], String(value), key);
    if (preferences.identity) assert.equal(await page.textContent("header .brand-name"), preferences.identity.text);
  }
  if (verifyStudio) {
    await page.evaluate(values => {
      for (const [key, value] of Object.entries(values))
        localStorage.setItem("hombeauty." + key, key === "displayMode" ? value : JSON.stringify(value));
    }, preferences);
    await page.reload();
    await page.locator(".month-summary").waitFor();
    await checkAppearance();
  }
  const before = await snapshot(page);
  revision = undefined;
  await acceptUpdate(page, version);
  await installed(page, url);
  assert.equal(await page.locator("#update-banner").isHidden(), true);
  assert.deepEqual(await snapshot(page), before);
  if (verifyStudio) await checkAppearance();
  async function checkMigration() {
    const value = await page.evaluate(async () =>
      (await (await import("./js/services/plans.js")).planState()).row.value);
    const { month, ...legacy } = before.settings.find(row => row.key === "businessPlan:2026-11").value;
    assert.deepEqual(value, { ...legacy, version: 2 });
  }
  if (base === "e90f2df") await checkMigration();
  if (base === "0a9567d") {
    const business = await page.evaluate(async () => (await (await import("./js/services/assistant.js")).loadAssistant()).value.business);
    assert.deepEqual(business.slice(0, 2), before.settings.find(row => row.key === "assistant").value.business);
    assert.equal(business[2].id, "card");
    assert.deepEqual(await snapshot(page), before);
  }
  if (["3c4a004", "17b5527", "7cab41e"].includes(base)) {
    await page.click("nav [data-route=assistant]");
    assert.equal(await page.innerText(".assistant-secondary [aria-pressed=true]"), "Tin nhắn");
    await page.click('[aria-label="Thiết lập Trợ lý"]');
    assert.equal(await page.innerText(".assistant-secondary [aria-pressed=true]"), "Admin");
    if (base === "7cab41e") {
      await page.locator(".assistant-open").first().click();
      assert.equal(await page.getByLabel("Tên Phím tắt iPhone").inputValue(), "");
      await page.getByText(/Tên cũ chưa gán · TEST cũ/).waitFor();
      await page.click("header [data-workspace-back]");
    }
    await page.click("header [data-workspace-back]");
    assert.equal(await page.innerText(".assistant-secondary [aria-pressed=true]"), "Tin nhắn");
    assert.deepEqual(await snapshot(page), before);
  }
  await page.evaluate(async text => {
    const { saveCustomer } = await import("./js/services/customers.js");
    const { prepareRestore } = await import("./js/services/restore.js");
    await saveCustomer({ name: "B4 offline TEST" });
    const plan = await prepareRestore(new File([text], "previous.json"));
    if (!(await plan.apply()).changed) throw Error("Restore did not run");
  }, backup);
  await page.reload();
  assert.deepEqual(await page.evaluate(async () =>
    (await (await import("./js/services/backup.js")).readBackupData())), JSON.parse(backup).data);
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  if (base === "e90f2df") await checkMigration();
  if (verifyStudio) await checkAppearance();
  console.log(previousCache, "→", cache, "controlled update, 16 stores unchanged, offline write and restore OK");
  return page;
}

server.listen(0, "127.0.0.1", async () => {
  let context;
  try {
    const options = { channel: "chromium", executablePath: process.env.CHROMIUM };
    // A temporary regular profile is required for PWA installation (no incognito).
    context = await chromium.launchPersistentContext("", options);
    await new Promise(resolve => legacy.listen(0, "127.0.0.1", resolve));
    const url = "http://127.0.0.1:" + server.address().port + "/";
    await fresh(context, url, "http://127.0.0.1:" + legacy.address().port + legacyScope);
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "40b04c5", "0.9.13-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "ecf0c10", "0.9.14-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "38e1f2d", "0.9.15-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "8a00b3c", "0.9.16-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "f4e9d8f", "0.9.17-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "5148a15", "0.9.18-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "3654a29", "0.9.19-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "2bd9e2e", "0.9.20-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "2da724a", "0.9.23-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "3fa151e", "0.9.22-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "32a927a", "0.9.21-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "794cfa0", "0.9.12-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "74e348c", "0.9.11.1-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "1dbb393", "0.9.11-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "58b51bf", "0.9.10-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "d411f14", "0.9.9-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "e90f2df", "0.9.8.1-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    const latest = await upgrade(context, url, "7cab41e", "0.9.7-dev");
    const planned = await latest.evaluate(async () => {
      const { savePlan } = await import("./js/services/plans.js");
      const { createBackup, businessDigest } = await import("./js/services/backup.js");
      const fixed = [{ id: crypto.randomUUID(), label: "Thuê TEST", amount: 8000000 }];
      await savePlan({ version: 2, fixed, rate: 1500, owner: null, average: null }, null);
      const text = await (await createBackup()).text();
      return { text, digest: await businessDigest(JSON.parse(text).data) };
    });
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    revision = "7cab41e";
    const reader = await open(context, url);
    await reader.evaluate(async text => {
      const { prepareRestore } = await import("./js/services/restore.js");
      await (await prepareRestore(new File([text], "plan-TEST.json"))).apply();
    }, planned.text);
    await reader.reload();
    const roundTrip = await reader.evaluate(async () => {
      const { createBackup, readBackupData, businessDigest } = await import("./js/services/backup.js");
      const data = await readBackupData();
      return { data, reexport: JSON.parse(await (await createBackup()).text()), digest: await businessDigest(data) };
    });
    assert.equal(roundTrip.reexport.appVersion, "0.9.7-dev");
    assert.deepEqual(roundTrip.data, JSON.parse(planned.text).data);
    assert.deepEqual(roundTrip.reexport.data, roundTrip.data);
    assert.notEqual(roundTrip.digest, planned.digest);
    console.log("0.9.7-dev restored and re-exported TEST plan, older digest excludes plans");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "17b5527", "0.9.6-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "0a9567d", "0.9.4-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "811a155", "0.9.5-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    const upgraded = await upgrade(context, url, "6cda60b", "0.9.5.1-dev");
    const workflowFile = await upgraded.evaluate(async () => {
      const { saveCustomer } = await import("./js/services/customers.js");
      const { createBackup } = await import("./js/services/backup.js");
      const c = await saveCustomer({ name: "Lan TEST", reminder: "S101" });
      await saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, reminder: "Bạn anh Hưng" });
      return (await createBackup()).text();
    });
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    revision = "6cda60b";
    const old = await open(context, url);
    await old.evaluate(async text => {
      const { prepareRestore } = await import("./js/services/restore.js");
      await (await prepareRestore(new File([text], "workflow-TEST.json"))).apply();
    }, workflowFile);
    await old.reload();
    const restored = await old.evaluate(async () => (await import("./js/services/backup.js")).readBackupData());
    assert.deepEqual(restored, JSON.parse(workflowFile).data);
    assert.equal(restored.settings.find(r => r.key === "assistant").value.version, 2);
    const edited = await old.evaluate(async () => {
      const { saveCustomer, listCustomers } = await import("./js/services/customers.js");
      const [c] = await listCustomers({ keyword: "Lan TEST" });
      return saveCustomer({ id: c.id, expectedUpdatedAt: c.updatedAt, name: "Lan TEST 2" });
    });
    assert.equal(edited.reminder, "Bạn anh Hưng");
    console.log("0.9.5.1-dev restored 0.9.24-dev TEST file, retained reminder on name edit");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "f6aebea", "0.9.1-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "8074864", "0.9.0-rc.1");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "63a7812", "0.8.4.1-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "3c4a004", "0.8.4-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "f497cf2", "0.8.3.1-dev");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "f6f02d5", "0.7.5.2-dev", "hombeauty-app-v0.7.5.2-b2-r2");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "5b4c4f7", "0.7.5.4-dev", "hombeauty-app-v0.7.5.4-b4");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "75ab49c", "0.7.5.4-dev", "hombeauty-app-v0.7.5.4-b4-r2");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "35778c4", "0.7.5.5-dev", "hombeauty-app-v0.7.5.5-d1");
    await context.close();
    context = await chromium.launchPersistentContext("", options);
    await upgrade(context, url, "7975828", "0.7.5.6-dev", "hombeauty-app-v0.7.5.6-d2");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await context?.close();
    legacy.close();
    server.close();
  }
});
