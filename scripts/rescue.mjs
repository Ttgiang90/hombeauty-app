// Offline TEST utility. Never bundled with the app. Work only on a private
// copy of the device's RESCUE-ONLY export. Each output needs its own empty DB.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { verifiedFile } from "../js/services/backup.js";
import { validateRecords } from "../js/services/backup-validation.js";
import { backupStores, capacityOf, checkCapacity, checkJson, payloadFor } from "../js/services/backup-capacity.js";

const [, , input, output] = process.argv;
if (!input || !output) throw Error("node scripts/rescue.mjs RESCUE-ONLY.json NEW_TEST_DIRECTORY");
const {rescueOnly, exportedAt, data} = JSON.parse(await readFile(input,"utf8"));
if (rescueOnly !== true || new Date(exportedAt).toISOString() !== exportedAt) throw Error("Cần file cứu hộ.");
for (const name of backupStores) for (const row of data[name]) checkJson(row,3);
validateRecords(data);

// Catalog rows are shared references. Group everything else by connected
// IDs, including old links inside audit images. An ID collision can only
// keep more records together. Never cut a group to force it through v1.
const catalog = ["serviceGroups","services","serviceVariants","expenseCategories"];
const parents = new Map();
function root(id) {
  while (parents.has(id)) {
    const parent = parents.get(id);
    if (parents.has(parent)) parents.set(id,parents.get(parent));
    id = parent;
  }
  return id;
}
function connect(id, row) {
  for (const [key,value] of Object.entries(row)) {
    if (value && typeof value === "object") connect(id,value);
    else if (typeof value === "string" && (key === "id" || key.endsWith("Id")) &&
      !["groupId","serviceId","variantId","categoryId"].includes(key)) {
      const link = root(value);
      if (link !== root(id)) parents.set(link,root(id));
    }
  }
}
const entries = [];
for (const name of backupStores) {
  if (catalog.includes(name)) continue;
  for (const row of data[name]) {
    const id = name === "settings" ? row.key : row.id;
    connect(id,row);
    entries.push({id,name,row});
  }
}
const groups = new Map();
for (const entry of entries) {
  const id = root(entry.id);
  if (!groups.has(id)) groups.set(id,[]);
  groups.get(id).push(entry);
}

const files = [];
async function pack(batch) {
  const part = Object.fromEntries(backupStores.map(name => [name,catalog.includes(name) ? data[name] : []]));
  for (const group of batch) for (const {name,row} of group) part[name].push(row);
  try {
    checkCapacity(capacityOf(part));
  } catch (error) {
    if (batch.length < 2) throw Error(error.message + ". Nhóm liên kết quá lớn. Giữ nguyên bản cứu hộ.");
    const mid = Math.floor(batch.length/2);
    await pack(batch.slice(0,mid));
    await pack(batch.slice(mid));
    return;
  }
  files.push(await verifiedFile(payloadFor(part,exportedAt),"TEST-"+(files.length+1)+".json"));
}

await pack([...groups.values()]);
await mkdir(output,{mode:0o700});
for (const file of files) {
  await writeFile(join(output,file.name),new Uint8Array(await file.arrayBuffer()),{flag:"wx",mode:0o600});
}
console.log(files.length+" file TEST đã kiểm tra. Mỗi file dùng một DB trống riêng. Không nhập nối tiếp.");
