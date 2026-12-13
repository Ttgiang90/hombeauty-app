import { CONFIG } from "../config.js";
import { STORES } from "../migrations.js";

export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
const MAX_NODES = 2000000, MAX_DEPTH = 64;
export const backupStores = Object.freeze(STORES.filter(name => name !== "restoreSnapshots"));
export const capacityKey = "backupCapacity";

export function payloadFor(data, exportedAt) {
  return {
    appId:"hombeauty", backupVersion:CONFIG.BACKUP_VERSION, dbVersion:CONFIG.FILE_DB_VERSION,
    appVersion:CONFIG.APP_VERSION, exportedAt, data
  };
}

function checkLimits({bytes, nodes, depth}) {
  if (bytes > MAX_BACKUP_BYTES) throw Error("File: File vượt giới hạn 64 MiB");
  if (nodes > MAX_NODES) throw Error("File: Cấu trúc quá lớn (tối đa 2.000.000 nút)");
  if (depth > MAX_DEPTH) throw Error("File: Cấu trúc quá sâu (tối đa 64 cấp)");
}

// Traverse only JSON values. Bound recursion before descending and count
// array positions (even holes), but omit undefined object properties.
export function checkJson(root, start = 0) {
  let nodes = 0, depth = start;
  function visit(value, level) {
    depth = Math.max(depth, level);
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) checkLimits({nodes,depth});
    if (Array.isArray(value)) {
      for (const child of value) visit(child, level + 1);
    } else if (value && typeof value === "object") {
      if (Object.getPrototypeOf(value) !== Object.prototype) throw Error("File: Cấu trúc không hợp lệ");
      for (const key of Object.keys(value)) {
        if (["__proto__", "constructor", "prototype"].includes(key)) throw Error("File: Khóa dữ liệu không hợp lệ");
        if (value[key] !== undefined) visit(value[key], level + 1);
      }
    } else if (typeof value === "number" && !Number.isFinite(value)) {
      throw Error("File: Giá trị số không hợp lệ");
    }
  }
  visit(root,start);
  return {nodes,depth};
}

const encoder = new TextEncoder();
function measure(value, level) {
  const size = checkJson(value, level);
  size.bytes = encoder.encode(JSON.stringify(value)).length;
  return size;
}

// The empty envelope includes all array brackets and the 64 ASCII hex digits.
// Rows start at depth 3. Each row after the first costs one extra comma.
function emptyCapacity() {
  const data = Object.fromEntries(backupStores.map(name => [name,[]]));
  const envelope = {...payloadFor(data,new Date(0).toISOString()),checksum:"0".repeat(64)};
  return {...measure(envelope,0), version:CONFIG.APP_VERSION,
    counts:Object.fromEntries(backupStores.map(name => [name,0])),
    depths:Array(MAX_DEPTH+1).fill(0)};
}

function adjust(total, name, size, sign) {
  const before = total.counts[name];
  total.counts[name] += sign;
  const comma = before > 0 && total.counts[name] > 0;
  total.bytes += sign * (size.bytes + Number(comma));
  total.nodes += sign * size.nodes;
  total.depths[size.depth] += sign;
  total.depth = Math.max(2,total.depths.findLastIndex(n => n > 0));
}

export function capacityOf(data) {
  const total = emptyCapacity();
  for (const name of backupStores) {
    for (const row of data[name]) adjust(total,name,measure(row,3),1);
  }
  return total;
}

export function checkCapacity(total) {
  checkLimits(total);
  const {bytes,nodes,depth} = total;
  const ratio = Math.max(bytes/MAX_BACKUP_BYTES,nodes/MAX_NODES,depth/MAX_DEPTH);
  if (ratio < 0.8) return "";
  const detail = (bytes/1048576).toFixed(2)+" / 64 MiB, "+nodes+" / 2.000.000 nút, độ sâu "+depth+" / 64.";
  return "Sắp đầy bản sao lưu. " + detail + " Hãy sao lưu ngay và kiểm tra file.";
}

// All application writers queue one synchronous batch, either immediately
// or from their last lookup. IDB runs requests in order under the same lock.
// Count before the batch, measure old rows before put/delete, and check the
// final state on the last successful mutation, while abort is still possible.
export function measuredWriter(tx, fail, warn) {
  const local = tx.objectStore("localState");
  let total, pending = 0, warning;
  local.get(capacityKey).onsuccess = ({target}) => {
    if (target.result?.version === CONFIG.APP_VERSION) total = target.result;
  };
  for (const name of backupStores) {
    tx.objectStore(name).count().onsuccess = ({target}) => {
      if (total && total.counts[name] !== target.result) total = null;
    };
  }
  tx.addEventListener("complete", () => { if (warning) warn(warning); });

  function finish() {
    warning = checkCapacity(total);
    local.put(total,capacityKey);
  }

  // First write after upgrade/restore, or counts changed outside this writer.
  function rebuild() {
    total = emptyCapacity();
    let remaining = backupStores.length;
    for (const name of backupStores) {
      tx.objectStore(name).getAll().onsuccess = ({target}) => {
        try {
          for (const row of target.result) adjust(total,name,measure(row,3),1);
          if (!--remaining) finish();
        } catch (error) { fail(error); }
      };
    }
  }

  function write(store, method, value) {
    const key = method === "delete" ? value : value[store.keyPath];
    const prior = method === "add" ? null : store.get(key);
    const request = store[method](value);
    // Measure IDB's actual clone, never the mutable input on a later tick.
    const after = method === "delete" ? null : store.get(key);
    pending++;
    (after || request).addEventListener("success", () => {
      try {
        if (total) {
          if (prior?.result !== undefined) adjust(total,store.name,measure(prior.result,3),-1);
          if (after) adjust(total,store.name,measure(after.result,3),1);
        }
        if (!--pending) {
          if (total) finish();
          else rebuild();
        }
      } catch (error) { fail(error); }
    });
    return request;
  }

  // Expose only the operations used by guarded writers. Restore has its own
  // exact preflight and readback and invalidates the counter on replacement.
  return {
    abort: () => tx.abort(),
    get error() { return tx.error; },
    set onabort(fn) { tx.onabort = fn; },
    set onerror(fn) { tx.onerror = fn; },
    set oncomplete(fn) { tx.oncomplete = fn; },
    objectStore(name) {
      const store = tx.objectStore(name);
      if (name === "localState") return store;
      return {
        get: key => store.get(key),
        getAll: (...args) => store.getAll(...args),
        index: key => store.index(key),
        add: row => write(store,"add",row),
        put: row => write(store,"put",row),
        delete: key => write(store,"delete",key)
      };
    }
  };
}
