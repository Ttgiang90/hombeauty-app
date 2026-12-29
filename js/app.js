import { designs, hues, tones, family, renderTone, mountGallery, mountFavorites } from "./screens/design.js";
import { refreshCare } from "./screens/care.js";
import { renderPersonal } from "./screens/personal.js";
import { renderAssistant } from "./screens/assistant.js";
import { mountIdentity } from "./identity.js";
import { icon } from "./icons.js";
import { renderCsv } from "./screens/csv-export.js";
import { renderBackup, showBackupStatus } from "./screens/backup.js";
import { renderRestore } from "./screens/restore.js";
import { renderHealth } from "./screens/health.js";
import { renderReports } from "./screens/reports.js";
/**
 * HÔM BEAUTY APP
 * Application Controller - V0.4.2
 */

import { renderCardScreen } from "./screens/cards.js";
import { renderAppointments } from "./screens/appointments.js";
import { CONFIG } from "./config.js";
import { today, formatDate } from "./utils.js";

import {
  openDB,
  getById,
  updateRecord
} from "./db.js";

import {
  renderCatalogScreen
} from "./screens/catalog.js";

import {
  renderFinanceEntry
} from "./screens/finance.js";

import {
  renderLedger,
  renderLedgerEditor,
  renderTrash
} from "./screens/ledger.js";

import {
  renderCustomerScreen
} from "./screens/customers.js";

const main =
  document.getElementById("main-content");

const state = {
  route: CONFIG.DEFAULT_ROUTE,
  theme: "olive",
  selectedDate: today(),
  month: today().slice(0, 7),
  savingTheme: false,
  financeOptions: null
};

let leaveGuard = null;
let wallet;
let quick;
window.addEventListener("beforeunload", event => {
  if (wallet?.guard.dirty() || (state.route === "assistant" && leaveGuard?.dirty?.())) {
    event.preventDefault();
    event.returnValue = "";
  }
});

/* THEME */

function applyTheme(theme) {
  if (!family(theme)) {
    theme = "olive";
  }

  state.theme = theme;

  document.documentElement.dataset.theme =
    theme;

  syncBrowserColor();
}

function syncBrowserColor() {
  renderTone(document.documentElement);
  const color = getComputedStyle(
    document.documentElement
  ).getPropertyValue("--surface").trim();

  document.querySelector(
    'meta[name="theme-color"]'
  )?.setAttribute("content", color);
}

// Scheme changes update native chrome without rebuilding the active screen.
new MutationObserver(syncBrowserColor).observe(document.documentElement, {
  attributeFilter: ["data-mode"]
});

async function loadTheme() {
  const setting = await getById(
    "settings", "theme"
  );

  loadStyles(setting?.value);
  applyTheme(setting?.value || "lavender");
}

async function saveTheme(theme) {
  if (state.savingTheme) return;

  if (!family(theme)) {
    return;
  }

  state.savingTheme = true;

  try {
    await updateRecord("settings", {
      key: "theme",
      value: theme,
      updatedAt: new Date().toISOString()
    });

    applyTheme(theme);

    if (state.route === "settings") {
      for (const button of main.querySelectorAll("[data-theme-choice]")) {
        button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
      }
    }

    toast("Đã áp dụng giao diện");
    return true;

  } catch (error) {
    toast(
      error.message || "Không thể lưu màu giao diện",
      true
    );

  } finally {
    state.savingTheme = false;
  }
}

/* TOAST */

function toast(message, error = false) {
  const root =
    document.getElementById("toast-root");

  const item =
    document.createElement("div");

  item.className = error
    ? "toast toast-error"
    : "toast toast-success";

  item.textContent = message;

  root.appendChild(item);

  setTimeout(() => item.remove(), 2500);
}

/* CONNECTION */

function updateConnection() {
  const status =
    document.getElementById(
      "connection-status"
    );

  status.hidden = navigator.onLine;
}

/* QUICK FINANCE ACTIONS */

// Each screen owns a contextual heading and one actual Back control. Keep
// the binding on its title anchor when moving that control to the shell.
// Changing an internal view replaces the anchor, releasing the old handler.
const bindings = new WeakMap();
const contextBar = document.getElementById("context-bar");
function syncContext() {
  const anchor = (quick?.layers.at(-1)?.node ?? quick?.host ?? wallet?.host ?? main).querySelector("[data-workspace-title]");
  if (!anchor) {
    if (contextBar.firstChild) contextBar.replaceChildren();
    return;
  }
  const group = anchor.parentElement;
  const button = bindings.get(anchor) || group.querySelector("[data-workspace-back]");
  if (!button) return;
  if (!bindings.has(anchor)) {
    bindings.set(anchor, button);
    if (button.dataset.route) {
      const route = button.dataset.route;
      delete button.dataset.route;
      button.addEventListener("click", () => navigate(route));
    }
    button.className = "icon-button";
    button.setAttribute("aria-label", "Quay lại");
    button.innerHTML = icon("back");
    button.addEventListener("click", event => {
      if (!anchor.isConnected || anchor.closest("[inert]") || document.querySelector("dialog[open]") || state.savingTheme) {
        event.stopImmediatePropagation();
      }
    }, true);
  }
  if (contextBar.firstChild !== button) {
    contextBar.replaceChildren(button, document.createElement("h2"));
  }
  const label = contextBar.lastChild;
  const title = anchor.textContent.trim();
  if (label.textContent !== title) label.textContent = label.title = title;
}

function updateHeader() {
  const date = document.getElementById("header-date");
  date.dateTime = today();
  const style = document.documentElement.dataset.dateStyle;
  const value = formatDate(date.dateTime);
  const weekday = new Date(date.dateTime).getUTCDay();
  date.textContent = style==="weekday" ? (weekday ? "T"+(weekday+1) : "CN")+" · "+value.slice(0,5) :
    style==="short" ? value.slice(0,5) : value;
  const actions = document.getElementById("ledger-actions");
  if (!actions.hasChildNodes()) {
    actions.innerHTML = `
      <button type="button" data-quick-finance="income">${icon("income")}Ghi thu</button>
      <button type="button" data-quick-finance="expense">${icon("expense")}Ghi chi</button>`;
  }

  actions.hidden = Boolean(wallet || quick) || state.route !== "calendar";
}

/* NAVIGATION */

function canLeave() {
  // The quick customer editor is a modal alongside the parent form.
  if (document.querySelector("dialog[open], .ledger[inert]") || state.savingTheme) return false;
  return (!quick || quick.guard()) && (!wallet || wallet.guard()) && (!leaveGuard || leaveGuard());
}

let currentOptions;
let resume;
let menu;
const healthRoutes = ["health", "plan", "guide"];
const administration = ["more", "settings", "backup", "restore", "csv", "trash",
  "service-catalog", "expense-catalog"];

// Preserve the live origin, including unsaved controls, guards and nested scroll.
function previewCustomer(trigger) {
  if (quick || wallet || state.savingTheme || trigger.closest("[inert]") || document.querySelector("dialog[open]")) return;
  stopRestoring?.();
  const host=document.createElement("main");
  host.className="main-content customer-preview";
  quick={host,trigger,layers:[],depth:workspaceDepth(),scroll:window.scrollY};
  main.hidden=true;
  main.after(host);
  const profileGuard=renderCustomerScreen(host,toast,id=>navigate("income",{
    initialCustomerId:id,returnRoute:"customers",onBack:()=>openProfile(id)
  }),trigger.dataset.profile,previewRoute,false,false,false,null,closePreview);
  quick.guard=()=>quick.layers.at(-1)?.guard() ?? profileGuard();
  quick.observer=new MutationObserver(()=>syncHistory());
  quick.observer.observe(host,{childList:true,subtree:true});
  updateHeader();
  syncHistory();
  window.scrollTo(0,0);
}

// Each detail keeps its own Back handler. The profile and original draft
// stay mounted, including the active tab and any independently scrolling list.
function previewRoute(route, options) {
  if (!quick) return;
  const {host,layers}=quick;
  const current=layers.at(-1);
  const returning=current && (route==="customers" || options===current.origin);
  if (!returning && route!=="edit-finance" && route!=="card-detail")
    return navigate(route,options);
  if (!quick.guard()) return;
  const replace=current && route===current.route && options.origin===current.origin;
  if (returning || replace) {
    current.node.remove();
    layers.pop();
    host.lastElementChild.hidden=false;
  }
  if (returning) {
    syncHistory();
    window.scrollTo(0,current.scroll);
    return;
  }
  const scroll=replace ? current.scroll : window.scrollY;
  host.lastElementChild.hidden=true;
  const node=document.createElement("div");
  host.append(node);
  const guard=route==="edit-finance"
    ? renderLedgerEditor(node,options,toast,()=>previewRoute("customers",options.origin),previewRoute)
    : renderCardScreen(node,route,options,previewRoute,toast);
  layers.push({node,guard,route,origin:options.origin,scroll});
  syncHistory();
  window.scrollTo(0,0);
}

function closePreview() {
  if (!quick || !quick.guard()) return false;
  const {host,trigger,scroll,observer}=quick;
  observer.disconnect();
  quick=null;
  host.remove();
  main.hidden=false;
  updateHeader();
  syncHistory();
  trigger.focus({preventScroll:true});
  window.scrollTo(0,scroll);
  return true;
}

function openWallet(fromReports = false) {
  if (state.savingTheme || document.querySelector("dialog[open], [inert]")) return;
  stopRestoring?.();
  const host = document.createElement("main");
  host.className = "main-content wallet";
  wallet = { host, fromReports, depth: workspaceDepth(), scroll: window.scrollY };
  main.hidden = true;
  main.after(host);
  wallet.guard = renderPersonal(host, closeWallet, toast, syncHistory, fromReports);
  updateHeader();
  updateNavigation();
  syncHistory();
  window.scrollTo(0, 0);
}

function closeWallet() {
  if (!wallet.guard()) return false;
  const { host, scroll, guard } = wallet;
  wallet = null;
  host.remove();
  main.hidden = false;
  updateHeader();
  updateNavigation();
  syncHistory();
  if (state.route === "calendar" && guard.saved) restoreScroll(scroll, render());
  else window.scrollTo(0, scroll);
  return true;
}

function navigate(route, options = null) {
  if (quick && !closePreview()) return;
  if (route === "cashflow" && !wallet) return openWallet(true);
  if (route === "personal" && !wallet?.fromReports) return wallet ? undefined : openWallet();
  if (route === "personal") return closeWallet() && openWallet();
  if (wallet && !closeWallet()) return;
  const returning = route === "resume";
  if (returning) {
    route = resume?.route || "calendar";
    options = resume?.options;
  }
  if (route === "reports" && (options?.ledgerScroll != null || options?.tab === 1)) route = "kpi";
  const routes = [
    "kpi", ...healthRoutes,
    "assistant",
    "appointments", "book",
    "cards", "use-card", "card-detail", "sell-card",
    "calendar",
    "customers",
    "reports",
    "more",
    "settings",
    "backup",
    "csv",
    "restore",
    "service-catalog",
    "expense-catalog",
    "income",
    "expense",
    "edit-finance",
    "trash"
  ];

  if (!routes.includes(route)) return;
  if (!returning && state.route === route && ["assistant", "reports", "more"].includes(route)) return;

  if (route === "edit-finance" && !options?.id) return;

  if (!canLeave()) return;

  let scroll = returning ? resume?.scroll : options?.scroll ?? 0;
  if (!returning && route === "calendar" && state.route === "kpi") {
    scroll = currentOptions?.ledgerScroll ?? 0;
  }
  if (state.route === "more") {
    menu = { scroll: window.scrollY,
      noteHeight: main.querySelector("[data-backup-status]").getBoundingClientRect().height };
  }
  if (returning && resume) {
    menu = resume.menu;
    resume = resume.parent;
  } else if (!returning && (route === "reports" || healthRoutes.includes(route) || (route === "more" && !settingsDepth()))) {
    // Preserve the workspace context across both header destinations, even
    // when one is opened from inside the other. Only depth goes to history.
    resume = { depth: workspaceDepth(), route: state.route,
      options: leaveGuard?.context?.() ?? currentOptions,
      scroll: window.scrollY, parent: resume, menu };
    menu = null;
  } else if (route === "more") {
    scroll = menu?.scroll;
  } else if (!administration.includes(route) && !options?.origin && !options?.returnRoute) {
    resume = null;
  }
  currentOptions = options;
  leaveGuard = null;

  state.route = route;

  state.financeOptions =
    ["income", "expense"].includes(route)
      ? options
      : null;

  state.tab = activeTab(route, options);
  const ready = render(options);
  restoreScroll(scroll, ready);
}

function activeTab(route, options) {
  if (healthRoutes.includes(route)) return "reports";
  if (route === "kpi") return "calendar";
  if (route === "book") return options?.customerId ? "customers" : "appointments";
  if (route === "appointments" || options?.appointment) return "appointments";
  if (route === "income" || route === "expense") {
    return activeTab(options?.returnRoute || "calendar");
  }
  if (options?.origin && ["service-catalog", "expense-catalog"].includes(route)) {
    return activeTab(options.origin.route, options.origin);
  }
  if (["sell-card", "card-detail", "use-card"].includes(route)) {
    return activeTab(options?.origin?.route || "cards", options?.origin);
  }
  if (route === "edit-finance") return options?.origin?.route || "calendar";
  return ["assistant", "cards", "calendar", "customers", "reports"].includes(route) ? route : "more";
}

function updateNavigation() {
  const route = wallet ? (wallet.fromReports ? "reports" : "personal") : state.tab || state.route;
  document.querySelectorAll(
    ".bottom-nav .nav-item, .header-actions button"
  ).forEach(button => {
    const active =
      button.dataset.route === route;

    button.classList.toggle(
      "active", active
    );

    if (active) {
      button.setAttribute(
        "aria-current", "page"
      );
    } else {
      button.removeAttribute(
        "aria-current"
      );
    }
  });
}

function changeMonth(offset) {
  const [year, month] =
    state.month.split("-").map(Number);

  const date = new Date(
    Date.UTC(year, month - 1 + offset, 1)
  );

  state.month =
    date.toISOString().slice(0, 7);

  state.selectedDate =
    today().startsWith(state.month)
      ? today()
      : state.month + "-01";

  render();
}

// A screen can still be waiting for IndexedDB. Restore once the document can
// reach the saved offset, before paint. Never fight a new gesture or navigation.
let stopRestoring;
function restoreScroll(offset = 0, ready) {
  if (offset <= 0) {
    window.scrollTo(0, 0);
    return;
  }
  const controller = new AbortController();
  const observer = ready ? null : new ResizeObserver(restore);
  function stop() {
    if (controller.signal.aborted) return;
    controller.abort();
    observer?.disconnect();
    stopRestoring = null;
  }
  function restore() {
    if (controller.signal.aborted) return;
    window.scrollTo(0, offset);
    if (ready || Math.abs(window.scrollY - offset) < 1) stop();
  }
  stopRestoring = stop;
  for (const event of ["pointerdown", "touchstart", "wheel", "keydown"]) {
    window.addEventListener(event, stop, { passive: true, capture: true, signal: controller.signal });
  }
  if (ready) ready.then(restore, stop);
  else {
    observer.observe(main);
    restore();
  }
}

/* MORE MENU */

let updateAvailable = false;
function updateStatus() {
  return updateAvailable ? "Đã có phiên bản mới." : "Chưa ghi nhận bản cập nhật mới.";
}

function renderMore() {
  const groups = [
    ["Danh mục", [["Danh mục dịch vụ", "services", "service-catalog"], ["Danh mục chi phí", "categories", "expense-catalog"]]],
    ["Giao diện", [["Giao diện & cá nhân hóa", "appearance", "settings"]]],
    ["Dữ liệu", [["Sao lưu dữ liệu", "backup", "backup"], ["Xuất dữ liệu CSV", "download", "csv"]]],
    ["Khôi phục và xóa", [["Khôi phục dữ liệu", "restore", "restore"], ["Thùng rác", "trash", "trash"]]]
  ];
  return `
    <section class="screen preferences">
      ${groups.map(([title, items]) => `
        <section><h3>${title}</h3><div class="list">
          ${items.map(([name, symbol, route]) => `
            <button class="list-item" data-route="${route}">
              <span class="list-item-icon">${icon(symbol)}</span>
              <span class="list-item-content">${name}
                ${route === "backup" ? '<small class="backup-note" data-backup-status></small>' : ""}
              </span>
              <span class="list-item-arrow">${icon("next")}</span>
            </button>`).join("")}
        </div></section>`).join("")}
      <section class="app-version" aria-label="Thông tin ứng dụng">
        <span class="brand" role="img" aria-label="Hôm Beauty"></span>
        <strong>Trợ lý quản lý salon cá nhân</strong>
        <span>S1.01 · Vinhomes Ocean Park</span>
        <span>Phát triển bởi Giang Truong</span>
        <small>Phiên bản V${CONFIG.APP_VERSION}</small>
        <p data-update-state role="status">${updateStatus()}</p>
      </section>
    </section>
  `;
}

const styles = {
  design:["Phong cách",...designs],
  palette:["Bảng màu",["auto","Theo phong cách"],["fixed","Tùy chọn"]],
  legacyDesign:["",...designs],
  tone:["Sắc độ",["legacy",""],...tones],
  face:["Kiểu chữ",["auto","Theo phong cách"],["modern","Hiện đại"],["serif","Serif"]],
  stroke:["Biểu tượng",["auto","Theo phong cách"],["thin","Nét mảnh"],["bold","Nét đậm"]],
  material:["Chất liệu",["auto","Theo phong cách"],["flat","Phẳng"],["soft","Mềm mại"],["glass","Kính mờ nhẹ"]],
  navigation:["Thanh điều hướng",["icons","Chỉ biểu tượng"],["labels","Có tên"]],
  cards:["Kiểu thẻ",["soft","Mềm mại"],["minimal","Tối giản"],["outline","Có viền"]],
  density:["Mật độ",["standard","Tiêu chuẩn"],["compact","Gọn"],["airy","Thoáng"]],
  size:["Cỡ chữ",["medium","Vừa"],["small","Nhỏ"],["large","Lớn"]],
  backdrop:["Nền",["flat","Trơn"],["gradient","Chuyển nhẹ"]],
  motion:["Chuyển cảnh",["off","Tắt"],["light","Nhẹ nhàng"]],
  dateStyle:["Ngày đầu trang",["full","DD/MM/YYYY"],["short","DD/MM"],["weekday","Thứ · DD/MM"]]
};
const studioKey = "hombeauty.studio";
function applyStyles(values) {
  const level=values?.comfort;
  document.documentElement.dataset.comfort=Number.isInteger(level) && level>=0 && level<=100 ? level : 50;
  for (const [key,[, ...options]] of Object.entries(styles)) {
    // A previous automatic palette belongs to the design saved at upgrade time.
    const requested=values?.[key] ?? (key==="legacyDesign" ? values?.design : null);
    document.documentElement.dataset[key]=options.find(([id])=>id===requested)?.[0] ?? options[0][0];
  }
}
function loadStyles(theme) {
  try {
    const saved=JSON.parse(localStorage.getItem(studioKey));
    applyStyles(saved ?? (theme ? {} : {palette:"fixed",tone:"balanced"}));
  }
  catch { applyStyles({}); }
}

function mountStudio() {
  const panel=main.querySelector(".studio");
  const root=document.documentElement;
  const identity=mountIdentity(main.querySelector(".identity"));
  const controls=new Map();
  const modeKey="hombeauty.displayMode";
  const mode=value=>document.dispatchEvent(new CustomEvent("preview-mode",{detail:value}));
  let savedMode=root.dataset.preference;
  const comfort=main.querySelector("#comfort");
  const values=()=>({...Object.fromEntries(Object.keys(styles).map(key=>[key,root.dataset[key]])),
    comfort:Number(root.dataset.comfort)});
  function syncComfort() {
    comfort.parentElement.hidden=root.dataset.preference!=="comfort";
    comfort.value=root.dataset.comfort;
    comfort.nextElementSibling.value=comfort.value+"%";
    comfort.setAttribute("aria-valuetext",comfort.value+"%");
  }
  comfort.oninput=()=>{
    root.dataset.comfort=comfort.value;
    syncComfort();
    syncBrowserColor();
  };
  let saved=values();
  function selectedFamily() {
    const {palette,legacyDesign,theme}=root.dataset;
    const hint={signature:"lavender",luxury:"champagne",zen:"olive",midnight:"midnight-navy"};
    return family(palette==="auto" && Object.hasOwn(hint,legacyDesign) ? hint[legacyDesign] : theme);
  }
  function sync() {
    syncComfort();
    for (const [key,control] of controls) control.value=root.dataset[key];
    for (const button of main.querySelectorAll("[data-design-choice]"))
      button.setAttribute("aria-pressed",String(button.dataset.designChoice===root.dataset.design));
    const [id,name]=selectedFamily();
    main.querySelector(".hue-name").textContent=root.dataset.tone==="legacy" ? name+" · Màu cũ" : name;
    for (const button of main.querySelectorAll("[data-theme-choice]"))
      button.setAttribute("aria-pressed",String(button.dataset.themeChoice===id));
    for (const button of main.querySelectorAll("[data-tone]"))
      button.setAttribute("aria-pressed",String(button.dataset.tone===root.dataset.tone));
    syncBrowserColor();
    updateHeader();
  }
  mountGallery(main,id=>{root.dataset.design=id; sync();});
  for (const [key,[label,...options]] of Object.entries(styles)) {
    if (["design","palette","legacyDesign","tone","cards","backdrop"].includes(key)) continue;
    const field=document.createElement("label");
    field.textContent=label;
    const control=document.createElement("select");
    control.name=key;
    for (const [id,text] of options) control.add(new Option(text,id));
    control.onchange=()=>{
      root.dataset[key]=control.value;
      if (key==="material") {
        root.dataset.cards="soft";
        root.dataset.backdrop="flat";
      }
      sync();
    };
    field.append(control);
    (key==="dateStyle" ? main.querySelector(".brand-date") : panel).append(field);
    controls.set(key,control);
  }
  for (const button of main.querySelectorAll("[data-mode-choice]"))
    button.onclick=()=>{ mode(button.dataset.modeChoice); syncComfort(); };
  function tint(theme,tone) {
    root.dataset.palette="fixed";
    root.dataset.theme=theme;
    root.dataset.tone=tone;
    sync();
  }
  for (const button of main.querySelectorAll("[data-theme-choice]")) button.onclick=()=>
    tint(button.dataset.themeChoice,root.dataset.tone==="legacy" ? "balanced" : root.dataset.tone);
  for (const button of main.querySelectorAll("[data-tone]")) button.onclick=()=>
    tint(selectedFamily()[0],button.dataset.tone);
  const status=main.querySelector("#mode-status");
  mountFavorites(main.querySelector(".favorites"),()=>{
    const {dateStyle,...preferences}=values();
    return {styles:preferences,theme:root.dataset.theme,mode:root.dataset.preference};
  },look=>{
    applyStyles({...look.styles,dateStyle:root.dataset.dateStyle});
    root.dataset.theme=look.theme;
    mode(look.mode);
    sync();
  },message=>{status.textContent=message;});
  let saving=false;
  function cancel() {
    if (saving) return false;
    applyStyles(saved);
    applyTheme(state.theme);
    identity.cancel();
    mode(savedMode);
    status.textContent="";
    sync();
    return true;
  }
  main.querySelector("[data-cancel]").onclick=cancel;
  main.querySelector("[data-defaults]").onclick=()=>{
    root.dataset.theme="lavender";
    applyStyles({palette:"fixed",tone:"balanced"});
    mode("light");
    identity.defaults();
    sync();
  };
  main.querySelector("[data-apply]").onclick=async()=>{
    if (saving) return;
    saving=true;
    const enabled=main.querySelectorAll("button:enabled, input:enabled, select:enabled");
    for (const field of enabled) field.disabled=true;
    const previous=new Map();
    status.textContent="";
    try {
      // Restore device preferences if the protected IndexedDB write fails.
      for (const [key,value] of [[modeKey,root.dataset.preference],[studioKey,JSON.stringify(values())],
          [identity.key,identity.value()]]) {
        const old=localStorage.getItem(key);
        if (old===value) continue;
        localStorage.setItem(key,value);
        previous.set(key,old);
      }
      if (root.dataset.theme!==state.theme) {
        if (!await saveTheme(root.dataset.theme)) throw Error();
      } else toast("Đã áp dụng giao diện");
      savedMode=root.dataset.preference;
      saved=values();
      identity.commit();
      sync();
    } catch {
      for (const [key,old] of previous) {
        try { if (old===null) localStorage.removeItem(key); else localStorage.setItem(key,old); }
        catch { /* Storage can become unavailable at any point. */ }
      }
      status.textContent="Không thể lưu chế độ và tùy chỉnh giao diện. Hãy thử lại.";
    } finally {
      for (const field of enabled) field.disabled=false;
      saving=false;
    }
  };
  sync();
  return cancel;
}

function renderSettings() {
  return `
    <section class="screen">

      <div class="screen-heading">

        <h2 data-workspace-title>
          Giao diện &amp; cá nhân hóa
        </h2>

        <button
          class="icon-button" data-workspace-back
          data-route="more"
          aria-label="Quay lại">
          ${icon("back")}
        </button>

      </div>

      <section class="design-board" aria-label="Xem trước giao diện">
        <div class="design-preview"></div>
      </section>
      <div class="studio-sections">
        <section>
          <h3>Phong cách</h3>
          <div class="design-choices"></div>
        </section>
        <section>
          <h3>Màu sắc &amp; sắc độ <span class="hue-name"></span></h3>
          <div class="hue-choices">
            ${hues.map(([id,name])=>`<button data-theme-choice="${id}" aria-label="${name}" title="${name}">
              <span data-theme-preview="${id}">${icon("check")}</span></button>`).join("")}
          </div>
          <div class="mode-picker" role="group" aria-label="Sắc độ">
            ${tones.map(([id,name])=>`<button data-tone="${id}">${name}</button>`).join("")}
          </div>
        </section>
        <section>
          <h3>Chế độ hiển thị</h3>
          <div class="mode-picker" role="group" aria-label="Chế độ hiển thị">
            <button data-mode-choice="light">Sáng</button>
            <button data-mode-choice="comfort">Dịu mắt</button>
            <button data-mode-choice="dark">Tối</button>
            <button data-mode-choice="system">Hệ thống</button>
          </div>
          <div class="comfort-level" hidden>
            <input id="comfort" aria-label="Độ dịu mắt" type="range" min="0" max="100" value="50">
            <output for="comfort">50%</output>
          </div>
        </section>
        <details class="studio-advanced">
          <summary>Trải nghiệm sử dụng</summary>
          <div class="studio"></div>
        </details>
        <details class="favorites">
          <summary>Giao diện của tôi</summary>
          <div class="look-row">
            <input type="text" maxlength="40" aria-label="Tên bộ giao diện" placeholder="Tên bộ giao diện">
            <button class="btn btn-secondary" data-save-look>Lưu bộ</button>
          </div>
          <div class="looks"></div>
        </details>
        <details class="studio-brand">
          <summary>Nhận diện thương hiệu</summary>
          <div class="studio brand-date"></div>
          <section class="settings-section identity" aria-label="Nhận diện">
            <div class="brand" aria-label="Xem trước"><span class="brand-name"></span></div>
            <div class="identity-options">
              <label><input type="checkbox" id="show-logo"> Logo</label>
              <label><input type="checkbox" id="show-name"> Tên hiển thị</label>
            </div>
            <label>Nội dung tên hiển thị
              <input type="text" id="display-name" maxlength="80" placeholder="Hôm Beauty" autocomplete="off">
            </label>
            <label>Kiểu chữ
              <select id="display-font">
                <option value="modern">Hiện đại</option>
                <option value="serif">Thanh lịch serif</option>
                <option value="bold">Đậm</option>
              </select>
            </label>

            <p class="form-error" role="status"></p>
            <button type="button" class="btn btn-secondary">Khôi phục nhận diện</button>
          </section>
        </details>
      </div>
      <p class="form-error" id="mode-status" role="status"></p>
      <div class="action-dock design-actions">
        <button class="btn btn-text" data-defaults>Mặc định</button>
        <button class="btn btn-secondary" data-cancel>Hủy</button>
        <button class="btn btn-primary" data-apply>Áp dụng</button>
      </div>
    </section>
  `;
}

/* FINANCE CALLBACKS */

function openProfile(customerId) {
  navigate("customers", { customerId });
}

function onFinanceSaved(date, customerId, options = state.financeOptions) {
  if (options?.appointment) return options.onBack();
  if (options?.returnRoute === "customers" && customerId) {
    openProfile(customerId);
    return;
  }

  // The card guard also removes its beforeunload listener on successful exit.
  if (state.route !== "use-card") leaveGuard = null;

  state.selectedDate = date;
  state.month = date.slice(0, 7);

  navigate("calendar");
}

function onEditFinance(kind, id) {
  navigate("edit-finance", { route: "edit-finance", kind, id, origin: { route: "calendar", scroll: window.scrollY } });
}

/* MAIN RENDER */

function render(options) {
  stopRestoring?.();
  viewChanges.disconnect();

  // Settings routes are known synchronously. Record the entry during the
  // opening click, while the browser can still capture the parent view.
  const inSettings = settingsDepth() > 0;
  if (inSettings) syncHistory();
  updateHeader();

  let ready;
  switch (state.route) {

    case "assistant":
      leaveGuard = renderAssistant(main, options, toast, () => syncHistory(), navigate);
      break;

    case "calendar":
      ready = renderLedger(
        main,
        state,
        toast,
        onEditFinance,
        link => navigate(link.fromLedger ? "use-card" : "card-detail", { ...link, origin: { route: "calendar" } }),
        () => restoreScroll(window.scrollY, render()),
        payment => navigate("customers", { customerId: payment.customerId, paymentId: payment.id })
      );
      break;

    case "book":
    case "appointments":
      leaveGuard = renderAppointments(main, state.route, options, navigate, toast);
      break;

    case "customers":
      leaveGuard = renderCustomerScreen(
        main,
        toast,
        id => navigate("income", {
          initialCustomerId: id,
          returnRoute: "customers",
          onBack: () => openProfile(id)
        }),
        options?.customerId,
        navigate,
        options?.cardsTab, options?.resumeList, options?.editing, options?.paymentId
      );
      break;

    case "cards":
    case "use-card":
    case "sell-card":
    case "card-detail":
      leaveGuard = renderCardScreen(main, state.route, options, navigate, toast);
      break;

    case "income":
    case "expense":
      leaveGuard = renderFinanceEntry(
        main,
        state.route,
        toast,
        onFinanceSaved,
        state.financeOptions || {},
        navigate
      );
      break;

    case "edit-finance":
      leaveGuard = renderLedgerEditor(
        main,
        options,
        toast,
        options.origin?.route === "customers" ? () => navigate("customers", options.origin) : onFinanceSaved,
        navigate
      );
      break;

    case "trash":
      leaveGuard = renderTrash(
        main,
        toast
      );
      break;

    case "reports":
    case "kpi":
      leaveGuard = renderReports(main, options, state.route === "kpi", navigate);
      break;

    case "health":
    case "guide":
    case "plan":
      leaveGuard = renderHealth(main, state.route, options, navigate, toast);
      break;

    case "csv":
      leaveGuard = renderCsv(main);
      break;

    case "backup":
      leaveGuard = renderBackup(main);
      break;

    case "restore":
      leaveGuard = renderRestore(main);
      break;

    case "more": {
      main.innerHTML = renderMore();
      const note = main.querySelector("[data-backup-status]");
      // Reserve the previous warning's space, never reuse stale safety data.
      if (menu) note.style.minHeight = menu.noteHeight + "px";
      showBackupStatus(note).finally(() => note.style.removeProperty("min-height"));
      break;
    }

    case "settings":
      main.innerHTML = renderSettings();
      leaveGuard=mountStudio();
      break;

    case "service-catalog":
    case "expense-catalog":
      leaveGuard = renderCatalogScreen(
        main,
        state.route === "service-catalog" ? "service" : "expense",
        toast,
        options?.origin ? () => navigate(options.origin.route, options.origin) : null
      );
      break;
  }

  updateNavigation();
  syncContext();
  // These screens switch views internally without calling navigate().
  if (["appointments", "customers", "kpi", "edit-finance", "service-catalog"].includes(state.route)) {
    viewChanges.observe(main.firstElementChild, { childList: true, subtree: ["kpi", "edit-finance"].includes(state.route) });
  }
  if (!inSettings) syncHistory();
  return ready ?? leaveGuard?.ready;
}

/* EVENTS */

function back() {
  if (wallet) return contextBar.firstElementChild || { click: closeWallet };
  if (["more", "reports"].includes(state.route)) return document.querySelector(".header-actions .active");
  return contextBar.firstElementChild;
}

// A catalog opened from a finance form belongs to that flow, not Settings.
function settingsDepth() {
  if (!administration.includes(state.route) || currentOptions?.origin) return 0;
  return (resume?.depth ?? 0) + (state.route === "more" ? 1 : 2);
}

// Other workspaces keep their existing single boundary. Only store the
// distance from the root, never route options, scroll offsets or draft data.
function historyDepth(entry) {
  return entry?.workspace ? entry.depth ?? 1 : 0;
}
let position = historyDepth(history.state);
let traversing = false;

function workspaceDepth() {
  return screenDepth() + Number(!!document.querySelector("dialog.message-dialog[open],dialog.dt-picker[open]"));
}

function screenDepth() {
  if (quick) {
    const active=quick.layers.at(-1)?.node ?? quick.host;
    return quick.depth+1+quick.layers.length+Number(!!active.querySelector("form:not(dialog form)"));
  }
  if (wallet) return wallet.depth + (wallet.guard.depth ?? 1);
  if (state.route === "assistant") return leaveGuard?.depth ?? 0;
  if (state.route === "reports" || healthRoutes.includes(state.route)) return (resume?.depth ?? 0) + 1;
  if (state.route === "kpi") return 1 + Number(!!main.querySelector(".rp-kpi form"));
  if (state.route === "edit-finance") {
    return 1 + Number(currentOptions?.origin?.route === "customers") + Number(!!main.querySelector("form:not(dialog form)"));
  }
  if (state.route === "service-catalog") return (settingsDepth() || 1) + (leaveGuard?.depth ?? 0);
  return settingsDepth() || (back() ? 1 : 0);
}

function syncHistory(previous = position) {
  syncContext();
  if (traversing) return;
  const depth = workspaceDepth();
  // A veto or a jump over a level can reuse the original forward entry.
  // Do not manufacture a new gesture-less entry inside popstate.
  const delta = Math.min(previous, depth) - position;
  if (delta) {
    traversing = true;
    try {
      history.go(delta);
    } catch {
      // A rejected traversal won't send a completion event.
      traversing = false;
    }
    return;
  }

  while (position < depth) {
    try {
      history.pushState({ workspace: true, depth: position + 1 }, "");
      position++;
    } catch {
      // History may be rate-limited. The in-app button remains available.
      return;
    }
  }
}
const viewChanges = new MutationObserver(() => syncHistory());

function onHistoryChange(event) {
  const previous = position;
  position = historyDepth(event.state);
  if (traversing) {
    // The button already changed the view. Reconcile any intervening clicks.
    traversing = false;
    syncHistory();
    return;
  }

  // One browser traversal delegates at most once, through the actual guards.
  // Suppress intermediate syncs until the button has committed or declined.
  traversing = true;
  try {
    if (position < previous && !document.getElementById("app").inert) {
      const dialog = document.querySelector("dialog[open]");
      if (dialog?.matches(".message-dialog,.dt-picker")) dialog.close();
      else if (!dialog) back()?.click();
    }
  } finally {
    traversing = false;
    syncHistory(previous);
  }
}

function bindEvents() {
  document.querySelector("[data-route=personal]").innerHTML = icon("wallet");
  document.querySelector("nav [data-route=assistant]").insertAdjacentHTML("afterbegin", icon("sparkles"));
  document.addEventListener(
    "click",
    event => {
      const button =
        event.target.closest("button");

      if (!button || button.disabled) {
        return;
      }

      if (button.dataset.profile) return previewCustomer(button);

      /* Quick entry from calendar */

      if (
        button.dataset.quickFinance &&
        state.route === "calendar"
      ) {
        const kind =
          button.dataset.quickFinance;

        if (
          ["income", "expense"].includes(kind)
        ) {
          navigate(kind, {
            initialDate: state.selectedDate,
            returnRoute: "calendar"
          });
        }

        return;
      }

      /* Standard navigation */
      if (button.closest(".bottom-nav") && button.dataset.route === "calendar" && state.route === "calendar" && !wallet && !quick) {
        if (canLeave()) restoreScroll(window.scrollY, render());
        return;
      }

      if (button.dataset.route) {
        if (!wallet && button.closest(".header-actions") && button.classList.contains("active")) {
          if (state.route === button.dataset.route) navigate("resume");
          else back()?.click();
          return;
        }
        navigate(button.dataset.route, button.dataset.kpiMonth
          ? { kpiMonth: button.dataset.kpiMonth, ledgerScroll: window.scrollY }
          : null);

        return;
      }

      if (
        button.dataset.month &&
        state.route === "calendar"
      ) {
        changeMonth(
          Number(button.dataset.month)
        );

        return;
      }

      if (
        button.dataset.date &&
        state.route === "calendar"
      ) {
        state.selectedDate =
          button.dataset.date;

        render();

        return;
      }

      if (
        button.hasAttribute(
          "data-unavailable"
        )
      ) {
        toast(
          "Chức năng chưa được triển khai"
        );
      }
    }
  );

  // Reserve the actual height of stacked warnings when scrolling to a field.
  new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty("--status-height", entry.contentRect.height + "px");
  }).observe(document.getElementById("app-status"));

  // The business day can change while a standalone PWA is in the background.
  function checkDay() {
    if (document.hidden || document.getElementById("header-date").dateTime === today()) return;
    if (!wallet && !quick && state.route === "calendar") render();
    else updateHeader();
  }
  document.addEventListener("visibilitychange", checkDay);
  let careDay = today();
  function refresh() {
    if (document.hidden) return;
    careDay = today();
    refreshCare();
  }
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("pageshow",refresh);
  window.addEventListener("benefits-changed",refresh);
  setInterval(()=>{ if (careDay!==today()) refresh(); },60000);
  refresh();
  setInterval(checkDay, 60000);

  // A message or picker dialog is a single Back boundary, including over a draft.
  new MutationObserver(changes => {
    if (changes.some(change => [...change.addedNodes, ...change.removedNodes]
      .some(node => node.matches?.(".message-dialog,.dt-picker")))) syncHistory();
  }).observe(document.body, { childList: true, subtree: true });
  history.scrollRestoration = "manual";
  window.addEventListener("popstate", onHistoryChange);

  // Fixed elements are anchored to the layout viewport on iOS. Move the save
  // bar up by the portion below the visible viewport when the keyboard opens.
  const viewport = window.visualViewport;
  function syncKeyboard() {
    const occluded = viewport?.scale === 1 ? Math.max(0, innerHeight - viewport.height) : 0;
    const inset = viewport?.scale === 1
      ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
    document.documentElement.style.setProperty("--keyboard", inset + "px");
    // Panning to the caret moves the Dock but must not shrink the personal
    // editor's scroll range. Reserve the full occluded height for that form.
    document.documentElement.style.setProperty("--editor-inset", occluded + "px");
  }
  viewport?.addEventListener("resize", syncKeyboard);
  viewport?.addEventListener("scroll", syncKeyboard);
  syncKeyboard();

  window.addEventListener(
    "online",
    updateConnection
  );

  window.addEventListener(
    "offline",
    updateConnection
  );
}

// Keep the form available for copying even when a screen handles errors generically.
window.addEventListener("data-warning", ({detail}) => {
  let warning = document.getElementById("data-warning");
  if (!warning) {
    warning = document.createElement("div");
    warning.id = "data-warning";
    warning.className = "connection-status";
    warning.role = "alert";
    document.getElementById("connection-status").after(warning);
  }
  warning.textContent = detail;
});

/* STARTUP */

async function init() {
  try {
    await openDB();
    await loadTheme();

    updateConnection();
    bindEvents();
    render();

  } catch (error) {
    const status =
      document.getElementById(
        "startup-status"
      );

    if (status) {
      status.textContent =
        "Không thể khởi tạo ứng dụng. " +
        error.message + " Vui lòng tải lại trang.";
    }
  }
}

init();

/* SERVICE WORKER */

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  const banner =
    document.getElementById(
      "update-banner"
    );

  const updateButton =
    document.getElementById(
      "update-button"
    );

  const laterButton =
    document.getElementById(
      "update-later"
    );

  let updateRequested = false;

  try {
    const registration =
      await navigator.serviceWorker.register(
        "./sw.js"
      );

    let deferredWorker = null;
    let checking = false;
    let nextCheck = 0;
    const shell = document.getElementById("app");

    function waitingUpdate() {
      // The first install can briefly have a waiting worker before clients.claim().
      const current = navigator.serviceWorker.controller;
      const waiting = registration.waiting;
      if (!current || current !== registration.active || waiting === current ||
          waiting?.state !== "installed") return null;
      return waiting;
    }

    function syncUpdateBanner() {
      if (updateRequested) return;
      const worker = waitingUpdate();
      updateAvailable = Boolean(worker);
      const status = main.querySelector("[data-update-state]");
      if (status) status.textContent = updateStatus();
      banner.hidden = !worker || worker === deferredWorker;
    }

    function watchInstalling() {
      const worker = registration.installing;
      worker?.addEventListener("statechange", syncUpdateBanner);
    }

    async function checkUpdate() {
      syncUpdateBanner();
      if (checking || updateRequested || !navigator.onLine || Date.now() < nextCheck) return;
      checking = true;
      nextCheck = Date.now() + 60000;
      try {
        await registration.update();
      } catch {
        // Network failures must not interrupt local work.
      } finally {
        checking = false;
        syncUpdateBanner();
      }
    }

    registration.addEventListener("updatefound", watchInstalling);
    watchInstalling();
    window.addEventListener("online", checkUpdate);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkUpdate();
    });
    checkUpdate();

    updateButton.addEventListener(
      "click",
      () => {
        const worker = waitingUpdate();
        if (updateRequested || !worker) return;

        if (!canLeave()) return;

        // Prevent a new sale from starting while the worker takes control.
        shell.inert = true;
        updateRequested = true;
        updateButton.disabled = true;

        function unlock() {
          updateRequested = false;
          shell.inert = false;
          updateButton.disabled = false;
          syncUpdateBanner();
        }
        try {
          worker.postMessage({ type: "SKIP_WAITING" });
          window.setTimeout(unlock, 15000);
        } catch {
          unlock();
        }
      }
    );

    laterButton.addEventListener(
      "click",
      () => {
        if (updateRequested) return;
        deferredWorker = registration.waiting;
        syncUpdateBanner();
      }
    );

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (updateRequested) {
          window.location.reload();
        } else {
          // Another tab may have activated the waiting worker.
          syncUpdateBanner();
        }
      }
    );

  } catch {
    console.error(
      "Service Worker registration failed"
    );
  }
}

registerServiceWorker();

/* END APPLICATION CONTROLLER */
