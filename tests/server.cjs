const { createHash } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");

const types = { html: "text/html", js: "text/javascript", css: "text/css",
  json: "application/json", png: "image/png" };

function testConfig(source, name) {
  assert.match(name, /^\w+TEST$/);
  assert.match(source, /DB_NAME: "HomBeautyApp"/);
  return source.replace('DB_NAME: "HomBeautyApp"', `DB_NAME: "${name}"`);
}

const sha256 = data => createHash("sha256").update(data).digest("hex");
const buildId = fs.readFileSync("dist/sw.js", "utf8").match(/^const BUILD_ID = "([a-f0-9]{64})";/)[1];
const currentCache = "hombeauty-app-v0.9.24-dev-d3-" + buildId;

// Releases since D3 have no runnable worker in source. Rebuild the hash
// table against that revision, substituting only the TEST database name.
function previousWorker(base, name) {
  const read = path => execFileSync("git", ["show", base + ":" + path]);
  const hashes = {};
  for (const file of JSON.parse(read("scripts/production.json"))) {
    if (file === "sw.js") continue;
    const body = read(file);
    hashes[file] = sha256(file === "js/config.js" ? testConfig(body.toString(), name) : body);
  }
  hashes[""] = hashes["index.html"];
  const source = read("sw.js").toString();
  const manifest = JSON.stringify(hashes);
  return `const BUILD_ID = "${sha256(source + manifest)}";\nconst HASHES = ${manifest};\n${source}`;
}

// Only the regression runner opts into serving HTML test pages alongside dist/.
function testServer(name, { scope = "/", revision, offerUpdate, fault, regression = false } = {}) {
  return http.createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (!path.startsWith(scope)) return res.writeHead(404).end();
    const file = path.slice(scope.length) || "index.html";
    if (!/^(?:[\w-]+\/)*[\w-]+\.(html|js|css|json|png)$/.test(file)) return res.writeHead(404).end();
    const fixture = regression && /^(test-[\w-]+\.html|tests\/require-test\.js)$/.test(file);
    const source = fixture ? file : "dist/" + file;
    if (!fs.existsSync(source)) return res.writeHead(404).end();
    const base = revision?.();
    let body = base ? execFileSync("git", ["show", base + ":" + file]) : fs.readFileSync(source);
    const update = offerUpdate?.();
    function config(source) {
      const test = testConfig(source, name);
      return update ? test.replace(/(APP_VERSION: "[^"]+)/, "$1+test") : test;
    }
    if (file === "js/config.js") body = config(body.toString());
    if (["f497cf2", "3c4a004", "63a7812", "8074864", "f6aebea", "0a9567d", "811a155", "6cda60b", "17b5527", "7cab41e", "e90f2df", "d411f14", "58b51bf", "1dbb393", "74e348c", "794cfa0", "40b04c5", "ecf0c10", "38e1f2d", "8a00b3c", "f4e9d8f", "5148a15", "3654a29", "2bd9e2e", "32a927a", "3fa151e", "2da724a"].includes(base) && file === "sw.js") body = previousWorker(base, name);
    if (!base && file === "sw.js") {
      // Only the TEST DB name and simulated version differ from the built shell.
      const original = fs.readFileSync("dist/js/config.js", "utf8");
      body = body.toString().replace(sha256(original), sha256(config(original)));
      if (update) body = body.replace(buildId, buildId + "-test");
    }
    const type = types[file.split(".").pop()];
    if (fault?.(req, res, body, type)) return;
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(body);
  });
}

async function testPage(browser, options) {
  const page = await browser.newPage(options);
  await page.exposeFunction("reportCspViolation", (directive, uri) => {
    console.error("Unexpected CSP violation", directive, uri);
    process.exitCode = 1;
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", e =>
      window.reportCspViolation(e.effectiveDirective, e.blockedURI));
  });
  return page;
}

async function snapshot(page) {
  return page.evaluate(async () => {
    const db = await (await import("./js/db.js")).openDB();
    if (db.version !== 3 || db.objectStoreNames.length !== 16) throw Error("Unexpected schema");
    const tx = db.transaction(db.objectStoreNames);
    const rows = {};
    return new Promise((resolve, reject) => {
      for (const name of db.objectStoreNames) {
        const req = tx.objectStore(name).getAll();
        req.onsuccess = () => { rows[name] = req.result; };
      }
      tx.oncomplete = () => resolve(rows);
      tx.onabort = () => reject(tx.error);
    });
  });
}

module.exports = { snapshot, testConfig, testServer, testPage, currentCache };
