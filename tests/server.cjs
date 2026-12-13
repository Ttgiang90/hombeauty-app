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

// Only the regression runner opts into serving HTML test pages alongside dist/.
function testServer(name, { scope = "/", revision, offerUpdate, regression = false } = {}) {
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
    if (file === "js/config.js") body = testConfig(body.toString(), name);
    if (offerUpdate?.()) {
      // Simulate another build without changing the cache ownership prefix.
      if (file === "sw.js") body = body.toString().replace(/(const CACHE_NAME = .+);/, '$1 + "-test";');
      if (file === "js/config.js") body = body.replace(/(APP_VERSION: "[^"]+)/, "$1+test");
    }
    res.writeHead(200, { "Content-Type": types[file.split(".").pop()], "Cache-Control": "no-store" });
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

module.exports = { testConfig, testServer, testPage };
