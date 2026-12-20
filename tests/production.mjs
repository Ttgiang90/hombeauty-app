import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { CONFIG } from "../dist/js/config.js";

const json = path => JSON.parse(readFileSync(path, "utf8"));
const files = json("scripts/production.json");
const html = readFileSync("dist/index.html", "utf8");

test("dist contains only allowlisted runtime files, with no links or test tools", () => {
  const paths = readdirSync("dist", { recursive: true });
  const actual = paths.filter(path => !lstatSync("dist/" + path).isDirectory());
  assert.deepEqual(actual.sort(), files);
  for (const file of files) {
    assert.match(file, /^(?:index\.html|manifest\.json|sw\.js|css\/[\w-]+\.css|js\/(?:(?:screens|services)\/)?[\w-]+\.js|assets\/hom-beauty\.png|assets\/icons\/icon-(32|180|192|512)\.png)$/);
    assert.doesNotMatch(file, /test|fixture|mock|spec/i);
    assert.ok(lstatSync("dist/" + file).isFile());
    if (file !== "sw.js") assert.deepEqual(readFileSync("dist/" + file), readFileSync(file));
  }
  assert.equal(CONFIG.DB_NAME, "HomBeautyApp");
  assert.equal(CONFIG.APP_VERSION, "0.9.11.1-dev");
  assert.deepEqual([CONFIG.DB_VERSION, CONFIG.FILE_DB_VERSION, CONFIG.BACKUP_VERSION], [3, 2, 1]);
});

test("production ships the exact owner-supplied transparent PNG", () => {
  const png = readFileSync("dist/assets/hom-beauty.png");
  assert.equal(createHash("sha256").update(png).digest("hex"),
    "19a4fac0e40f865b01acf50f4dd717464666f688f26a8bed37567a55133a0506");
});

test("worker pins every shell asset and its own source to the build", () => {
  const sha256 = data => createHash("sha256").update(data).digest("hex");
  const source = readFileSync("sw.js", "utf8");
  const assets = files.filter(f => f !== "sw.js").concat("");
  const hashes = Object.fromEntries(assets.map(f => [f, sha256(readFileSync(f || "index.html"))]));
  const manifest = JSON.stringify(hashes);
  const id = sha256(source + manifest);
  assert.equal(readFileSync("dist/sw.js", "utf8"),
    `const BUILD_ID = "${id}";\nconst HASHES = ${manifest};\n${source}`);
});

test("manifest, icons and HTML references resolve at the dedicated Pages root", () => {
  const manifest = json("dist/manifest.json");
  assert.equal(manifest.version, CONFIG.APP_VERSION);
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  const root = "https://hombeauty-app.github.io/";
  for (const path of [manifest.id, manifest.start_url, manifest.scope]) {
    assert.equal(new URL(path, root + "manifest.json").href, root);
  }
  assert.equal(manifest.display, "standalone");
  assert.match(html, /rel="manifest" href="\.\/manifest.json"/);
  assert.match(html, /rel="apple-touch-icon"\s+href="\.\/assets\/icons\/icon-180.png"/);
  for (const [, path] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(path.startsWith("./") && files.includes(path.slice(2)), path);
  }
  assert.match(html, /rel="icon".*href="\.\/assets\/icons\/icon-32.png"/);
  for (const size of [32, 180, 192, 512]) {
    const png = readFileSync("dist/assets/icons/icon-" + size + ".png");
    assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
  }
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(i => i.sizes === `${size}x${size}`);
    assert.equal(icon.type, "image/png");
    assert.equal(icon.src, `./assets/icons/icon-${size}.png`);
  }
});

test("restrictive meta CSP precedes all resources", () => {
  const policy = html.match(/<meta http-equiv="Content-Security-Policy"\s+content="([^"]+)">/);
  assert.ok(policy && policy.index < html.search(/<(?:link|script|style|img)\b/));
  assert.deepEqual(policy[1].split(/;\s*/).sort(), [
    ...["default-src", "object-src", "base-uri", "form-action"].map(d => d + " 'none'"),
    ...["script-src", "style-src", "worker-src", "connect-src", "img-src", "manifest-src"].map(d => d + " 'self'")
  ].sort());
});
