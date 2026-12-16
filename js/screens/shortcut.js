import { btn, el, field, input } from "./form-fields.js";

const preference = "hombeauty.assistant.shortcut";
const storageError = "Không lưu được Phím tắt trên thiết bị này. Đã tắt tạm thời, hãy kiểm tra lại sau khi tải lại.";
let writeFailed = false;

function valid(name) {
  return typeof name === "string" && !!name.trim() && !/[\p{Cc}\p{Cs}]/u.test(name);
}

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(preference));
    if (valid(saved?.name)) return { name: saved.name, enabled: !writeFailed && saved.enabled === true, error: writeFailed };
    return { name: "", enabled: false, error: writeFailed };
  } catch {
    return { name: "", enabled: false, error: true };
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

export function shortcutActions(toast, device = window) {
  const { enabled, name } = read();
  if (!enabled) return [];
  const open = btn("Mở phím tắt đăng bài", "btn-secondary shortcut-open", () => {
    const current = read();
    if (!current.enabled || current.name !== name) return toast("Hãy kiểm tra lại Thiết lập Trợ lý.", true);
    launch(name, toast, device);
  });
  return [open];
}

export function shortcutSettings(toast) {
  const saved = read();
  const group = el("section", "card shortcut-settings");
  const row = el("label");
  const toggle = input("checkbox");
  toggle.setAttribute("role", "switch");
  toggle.checked = saved.enabled;
  row.append(el("strong", "", "Phím tắt đăng bài"), toggle);
  const name = input("text", saved.name);
  name.autocomplete = "off";
  name.spellcheck = false;
  const test = btn("Chạy thử", "btn-text", () => launch(name.value, toast));
  const warning = el("small", "form-hint");
  warning.setAttribute("role", "alert");
  if (saved.error) warning.textContent = writeFailed ? storageError : "Không đọc được thiết lập Phím tắt trên thiết bị này.";
  function refresh() {
    toggle.disabled = !valid(name.value);
    if (toggle.disabled) toggle.checked = false;
    test.disabled = !toggle.checked;
  }
  function persist() {
    refresh();
    try {
      localStorage.setItem(preference, JSON.stringify({ name: toggle.disabled ? "" : name.value, enabled: toggle.checked }));
      writeFailed = false;
      warning.textContent = name.value && toggle.disabled ? "Tên Phím tắt không hợp lệ." : "";
    } catch {
      writeFailed = true;
      toggle.checked = false;
      refresh();
      warning.textContent = storageError;
    }
  }
  name.oninput = toggle.onchange = persist;
  refresh();
  const controls = el("div");
  controls.append(field("Tên Phím tắt", name), test);
  group.append(row, el("small", "text-secondary", "Tạo sẵn phím tắt trên iPhone, nhập đúng tên rồi bật. Chỉ lưu trên máy này."),
    controls, warning);
  return group;
}
