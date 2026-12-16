import { deviceSession } from "../db.js";
import { btn, el, field, input } from "./form-fields.js";

const preference = "hombeauty.assistant.shortcut";
const failed = new Set();
const prefix = preference + ".v1.";
const key = id => prefix + id;

// A previous tab can still hold a button and the old pinned DB session.
// Drop that session's links on commit so the button's synchronous check fails.
globalThis.addEventListener?.("data-replaced", () => {
  try {
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(prefix)) continue;
      try {
        const link = JSON.parse(localStorage.getItem(name));
        if (link?.session === deviceSession()) localStorage.removeItem(name);
      } catch { /* Unreadable links are already disabled. */ }
    }
  } catch { /* The session check also protects reloads with storage disabled. */ }
});

function valid(name) {
  return typeof name === "string" && !!name.trim() && !/[\p{Cc}\p{Cs}]/u.test(name) &&
    !/^\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(name);
}

// One key per validated Admin UUID. Session rotation invalidates old links
// without changing backup contents or requiring localStorage during restore.
function read(id) {
  if (failed.has(id)) return null;
  try {
    const row = JSON.parse(localStorage.getItem(key(id)));
    if (!row || !row.session || row.session !== deviceSession()) return "";
    return valid(row.name) ? row.name : null;
  } catch {
    return null;
  }
}

export function saveShortcut(id, name) {
  try {
    if (!name) localStorage.removeItem(key(id));
    else localStorage.setItem(key(id), JSON.stringify({ session: deviceSession(), name }));
    failed.delete(id);
    return true;
  } catch {
    // Avoid relaunching a superseded name on reload after a quota error.
    try { localStorage.removeItem(key(id)); } catch { /* Storage disabled. */ }
    failed.add(id);
    return false;
  }
}

export function shortcutURL(name) {
  if (!valid(name)) throw Error("Nhập đúng tên Phím tắt trên iPhone.");
  return "shortcuts://run-shortcut?name=" + encodeURIComponent(name);
}

function launch(name, toast, device = window) {
  const { navigator, location } = device;
  const hint = "Nếu không mở được, hãy kiểm tra tên và chạy thủ công trong ứng dụng Phím tắt.";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!ios) return toast("Hãy mở Phím tắt trên iPhone và chạy thủ công.");
  toast(hint);
  try {
    location.assign(shortcutURL(name));
  } catch {
    toast(hint, true);
  }
}

export function shortcutAction(admin, toast, device = window) {
  const name = read(admin.id);
  if (!name) return null;
  return () => {
    if (read(admin.id) !== name) return toast("Liên kết đã thay đổi. Hãy mở lại bài viết.", true);
    launch(name, toast, device);
  };
}

export function shortcutField(id, toast) {
  const saved = id ? read(id) : "";
  const name = input("text", saved || "");
  name.autocomplete = "off";
  name.spellcheck = false;
  const test = btn("Chạy thử", "btn-text", () => launch(name.value, toast));
  const group = el("div", "shortcut-settings");
  const hint = el("small", "text-secondary", saved === null
    ? "Không đọc được liên kết. Nhập và lưu lại trên máy này."
    : "Chỉ lưu trên máy này. Để trống nếu chưa liên kết.");
  try {
    const legacy = JSON.parse(localStorage.getItem(preference));
    if (!saved && valid(legacy?.name) && !localStorage.getItem(preference + ".hintSeen")) {
      hint.textContent += " Tên cũ chưa gán · " + legacy.name;
      localStorage.setItem(preference + ".hintSeen", "1");
    }
  } catch { /* Optional hint only. */ }
  name.oninput = () => {
    test.disabled = !valid(name.value);
    name.setCustomValidity(name.value && test.disabled ? "Nhập tên Phím tắt, không nhập URL." : "");
  };
  name.oninput();
  group.append(field("Tên Phím tắt iPhone", name), test, hint);
  return { group, changed: () => name.value !== (saved || ""), value: () => name.value };
}
