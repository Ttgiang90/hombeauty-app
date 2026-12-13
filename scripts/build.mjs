import { createHash } from "node:crypto";
import { writeFileSync, copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const files = JSON.parse(readFileSync(resolve(root, "scripts/production.json")));
const output = resolve(root, "dist");

// Reject traversal and symlinks (including symlinked parent directories).
for (const file of files) {
  const source = resolve(root, file);
  if (!/^(?:[\w-]+\/)*[\w-]+\.\w+$/.test(file) ||
      source !== realpathSync(source) || !lstatSync(source).isFile()) {
    throw Error(`Invalid production file: ${file}`);
  }
}

rmSync(output, { recursive: true, force: true });
for (const file of files) {
  const target = resolve(output, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(resolve(root, file), target);
}
// Pin the worker to the exact bytes in this build, including the directory alias.
const sha256 = data => createHash("sha256").update(data).digest("hex");
const hashes = {};
for (const file of files) {
  if (file !== "sw.js") hashes[file] = sha256(readFileSync(resolve(output, file)));
}
hashes[""] = hashes["index.html"];
const worker = resolve(output, "sw.js");
const source = readFileSync(worker, "utf8");
const manifest = JSON.stringify(hashes);
const buildId = sha256(source + manifest);
writeFileSync(worker, `const BUILD_ID = "${buildId}";\nconst HASHES = ${manifest};\n${source}`);

console.log(`Built dist/ with ${files.length} files`);
