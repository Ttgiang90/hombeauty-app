import { copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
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
console.log(`Built dist/ with ${files.length} files`);
