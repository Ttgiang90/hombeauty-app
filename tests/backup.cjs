// Run from the checkout with node tests/backup.cjs (Playwright + Chromium).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { chromium } = require("playwright");

const server = http.createServer((req, res) => {
  const file = req.url === "/" ? "index.html" : req.url.slice(1).split("?")[0];
  const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
  if (!/^(?:(?:js|css|js\/services|js\/screens)\/)?[\w-]+\.(html|js|css|json)$/.test(file)
      || !fs.existsSync(file)) return res.writeHead(404).end();
  let body = fs.readFileSync(file, "utf8");
  if (file === "js/config.js") body = body.replace('"HomBeautyApp"', '"HomBeautyBackupTEST"');
  res.writeHead(200, { "Content-Type": types[file.split(".").pop()] + "; charset=utf-8" });
  res.end(body);
});

server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(5000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.context().setOffline(true);
    await page.reload();
    const expected = await page.evaluate(async () => {
      const { openDB, getAll, addRecord, getById } = await import("/js/db.js");
      const { createBackup, checksum, backupName, backupStatus } = await import("/js/services/backup.js");
      const db = await openDB();
      const check = ok => { if (!ok) throw Error("Backup invariant failed"); };
      check(db.name === "HomBeautyBackupTEST" && db.version === 2 && db.objectStoreNames.length === 15);
      window.last = async () => (await getById("settings", "lastBackupAt"))?.value;
      const read = async () => JSON.parse(await (await createBackup()).text());
      const empty = await read();
      const names = Array.from(db.objectStoreNames).filter(n => n !== "restoreSnapshots");
      check(Object.keys(empty.data).length === 14 && names.every(n => empty.data[n].length === 0));
      check(backupName(new Date("2026-12-31T17:00:01Z")) === "hombeauty-backup-20270101-000001.json");
      const date = new Date(0).toISOString();
      check(!backupStatus(date, 604800000).includes("quá") && backupStatus(date, 604800001).includes("quá"));
      const hash = await checksum({ a: [{ x: 1, y: 2 }, 0] });
      check(hash === await checksum({ checksum: "skip", a: [{ y: 2, x: 1 }, 0] }));
      check(hash !== await checksum({ a: [0, { x: 1, y: 2 }] }));
      for (const n of db.objectStoreNames) {
        await addRecord(n, n === "settings" ? { key: "theme", value: "olive" } :
          { id: "TEST", name: "TEST Đặng & <Hôm> 🌷", amount: 123456, businessDate: "2026-12-12",
            customerId: "TEST", transactionId: "TEST", cardId: "TEST", serviceId: "TEST",
            ...(n === "transactions" && { refunds: [{ id: "r", amount: 500 }] }) });
      }
      await addRecord("customers", { id: "old", deletedAt: date, isDeleted: true });
      const before = await read();
      check(await checksum(before) === before.checksum);
      before.data.transactions[0].amount++;
      check(await checksum(before) !== before.checksum);
      const original = db.transaction.bind(db);
      let snapshots = 0;
      db.transaction = (scope, mode) => {
        const tx = original(scope, mode);
        check(mode === "readonly" && tx.objectStoreNames.length === 14);
        snapshots++;
        const writer = original(["customers", "auditLogs"], "readwrite");
        for (const n of writer.objectStoreNames) writer.objectStore(n).add({ id: "concurrent" });
        return tx;
      };
      const concurrent = await read();
      db.transaction = original;
      check(snapshots === 1);
      for (const n of ["customers", "auditLogs"]) {
        check(!concurrent.data[n].some(r => r.id === "concurrent") && await getById(n, "concurrent"));
      }
      window.dump = async () => Object.fromEntries(await Promise.all(names.map(async n => [n, await getAll(n)])));
      return window.dump();
    });
    await page.click('.bottom-nav [data-route="more"]');
    await page.click('[data-route="backup"]');
    await page.getByText("Chưa từng sao lưu").waitFor();
    const click = name => page.getByRole("button", { name, exact: true }).click();
    const create = () => click("Tạo bản sao lưu JSON");
    const last = () => page.evaluate(() => window.last());
    const out = process.env.BACKUP_OUTPUT;
    for (const theme of ["olive", "pink", "lavender", "blue", "caramel", "teal"]) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (out) await page.screenshot({ path: out + "/" + theme + ".png" });
    }
    await create();
    const [download] = await Promise.all([page.waitForEvent("download"), click("Tải file JSON")]);
    assert.match(download.suggestedFilename(), /^hombeauty-backup-\d{8}-\d{6}\.json$/);
    const backup = JSON.parse(fs.readFileSync(await download.path()));
    assert.deepEqual([backup.appId, backup.backupVersion, backup.dbVersion, backup.appVersion],
      ["hombeauty", 1, 2, "0.7.1-dev"]);
    assert.deepEqual(backup.data, expected);
    assert.deepEqual(await page.evaluate(() => window.dump()), expected);

    assert.equal(await last(), undefined);
    await click("Tôi đã lưu file");
    await page.getByText("Đã ghi nhận lần xuất file.").waitFor();
    const saved = await last();
    assert.ok(saved);
    await page.evaluate(() => {
      window.calls = 0;
      navigator.canShare = ({ files }) => files[0].type === "application/json";
      navigator.share = async ({ files }) => {
        window.calls++;
        if (!navigator.userActivation.isActive || !files[0].size) throw Error();
        if (window.failure) throw new DOMException("", window.failure);
        await new Promise(resolve => setTimeout(resolve, 100));
      };
    });
    for (const failure of ["AbortError", "NotAllowedError", null]) {
      await page.evaluate(f => window.failure = f, failure);
      await create();
      await click("Chia sẻ");
      if (failure) {
        await page.getByText(failure === "AbortError" ? "Đã hủy chia sẻ." : "Tải file JSON").waitFor();
        assert.equal(await last(), saved);
        if (failure !== "AbortError") await click("Hủy");
      } else {
        await page.evaluate(() => document.querySelector(".backup-panel button").click());
        await page.getByText("Đã ghi nhận lần xuất file.").waitFor();
        assert.notEqual(await last(), saved);
        assert.equal(await page.evaluate(() => window.calls), 3);
      }
    }
    console.log("Backup TEST offline, snapshot, checksum, download, share and six themes OK");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
