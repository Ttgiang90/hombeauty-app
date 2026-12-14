import { icon } from "./icons.js";
import { renderCsv } from "./screens/csv-export.js";
import { renderBackup, showBackupStatus } from "./screens/backup.js";
import { renderRestore } from "./screens/restore.js";
import { renderReports } from "./screens/reports.js";
/**
 * HÔM BEAUTY APP
 * Application Controller - V0.4.2
 */

import { renderCardScreen } from "./screens/cards.js";
import { renderAppointments } from "./screens/appointments.js";
import { CONFIG } from "./config.js";
import { today } from "./utils.js";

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

const THEMES = [
  { id: "olive", name: "Xanh ô liu" },
  { id: "pink", name: "Hồng phấn" },
  { id: "lavender", name: "Tím lavender" },
  { id: "blue", name: "Xanh pastel" },
  { id: "caramel", name: "Be caramel" },
  { id: "teal", name: "Xanh ngọc" }
];

const state = {
  route: CONFIG.DEFAULT_ROUTE,
  theme: "olive",
  selectedDate: today(),
  month: today().slice(0, 7),
  savingTheme: false,
  editTarget: null,
  financeOptions: null
};

let leaveGuard = null;

/* THEME */

function applyTheme(theme) {
  if (!THEMES.some(t => t.id === theme)) {
    theme = "olive";
  }

  state.theme = theme;

  document.documentElement.dataset.theme =
    theme;

  syncBrowserColor();
}

function syncBrowserColor() {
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

  applyTheme(setting?.value || "olive");
}

async function saveTheme(theme) {
  if (state.savingTheme) return;

  if (!THEMES.some(t => t.id === theme)) {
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

    toast("Đã đổi màu giao diện");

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

function updateHeader() {
  const actions = document.getElementById("header-quick-actions");
  if (!actions.hasChildNodes()) {
    actions.innerHTML = `
      <button type="button" data-quick-finance="income">${icon("income")}Ghi thu</button>
      <button type="button" data-quick-finance="expense">${icon("expense")}Ghi chi</button>`;
  }

  actions.hidden =
    state.route !== "calendar";
}

/* NAVIGATION */

function canLeave() {
  // The quick customer editor is a modal alongside the parent form.
  if (main.querySelector("dialog[open]") || state.savingTheme) return false;
  return !leaveGuard || leaveGuard();
}

function navigate(route, options = null) {
  const routes = [
    "appointments", "book",
    "cards", "use-card", "card-detail", "sell-card",
    "calendar",
    "customers",
    "add",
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

  if (
    route === "edit-finance" &&
    !state.editTarget
  ) return;

  if (!canLeave()) return;

  leaveGuard = null;

  state.route = route;

  state.financeOptions =
    ["income", "expense"].includes(route)
      ? options
      : null;

  if (route !== "edit-finance") {
    state.editTarget = null;
  }

  state.cardOrigin = options?.origin?.route;
  state.bookingOrigin = options?.customerId ? "customers" : "add";
  render(options);

  window.scrollTo(0, 0);
}

function updateNavigation() {
  let route = state.route;
  if (route === "appointments") route = "more";
  if (route === "book") route = state.bookingOrigin;
  if (route === "use-card" || route === "sell-card" || route === "card-detail") {
    route = state.cardOrigin || "add";
  }

  if ([
    "cards",
    "settings",
    "backup",
    "csv",
    "restore",
    "service-catalog",
    "expense-catalog",
    "trash"
  ].includes(route)) {
    route = "more";
  }

  if (
    ["income", "expense"].includes(route)
  ) {
    route = state.financeOptions?.returnRoute || "add";
  }

  if (route === "edit-finance") {
    route = "calendar";
  }

  document.querySelectorAll(
    ".bottom-nav .nav-item"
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

/* ADD MENU */

function renderAdd() {
  return `
    <section class="screen">

      <h2 class="screen-title">
        Thêm mới
      </h2>

      <div class="transaction-type-selector">

        <button
          class="transaction-type income"
          data-route="income">
          ${icon("income")} Ghi thu
        </button>

        <button
          class="transaction-type expense"
          data-route="expense">
          ${icon("expense")} Ghi chi
        </button>

        <button
          class="transaction-type"
          data-route="sell-card">
          ${icon("card")} Bán thẻ
        </button>

        <button
          class="transaction-type"
          data-route="book">
          ${icon("book")} Đặt lịch
        </button>

      </div>
    </section>
  `;
}

/* MORE MENU */

function renderMore() {
  const items = [
    ["Lịch hẹn", "appointments", "appointments"],

    [
      "Danh mục dịch vụ",
      "services",
      "service-catalog"
    ],

    [
      "Danh mục chi phí",
      "categories",
      "expense-catalog"
    ],

    ["Thẻ dịch vụ", "card", "cards"],
    ["Mục tiêu doanh thu", "target"],
    ["Sao lưu dữ liệu", "backup", "backup"],
    ["Khôi phục dữ liệu", "restore", "restore"],
    ["Xuất dữ liệu CSV", "download", "csv"],
    ["Thùng rác", "trash", "trash"]
  ];

  return `
    <section class="screen">

      <h2 class="screen-title">
        Khác
      </h2>

      <div class="card text-center">

        <h1 class="text-primary">
          Hôm Beauty
        </h1>

        <p class="text-secondary">
          Cuốn sổ kinh doanh của Hôm
        </p>

      </div>

      <div class="list">

        <button
          class="list-item"
          data-route="settings">

          <span class="list-item-icon">
            ${icon("appearance")}
          </span>

          <span class="list-item-content">
            <span class="list-item-title">
              Màu giao diện
            </span>
          </span>

          <span class="list-item-arrow">
            ${icon("next")}
          </span>

        </button>

        ${items.map(([name, symbol, route]) => `
          <button class="list-item"
            ${route
              ? `data-route="${route}"`
              : "data-unavailable"}>

            <span class="list-item-icon">
              ${icon(symbol)}
            </span>

            <span class="list-item-content">
              ${name}
              ${route === "backup" ? '<small class="backup-note" data-backup-status></small>' : ""}
            </span>

            <span class="list-item-arrow">
              ${icon("next")}
            </span>

          </button>
        `).join("")}

      </div>

      <div class="app-version">
        Hôm Beauty · V${CONFIG.APP_VERSION}
        <br>
        Phiên bản phát triển
      </div>

    </section>
  `;
}

/* THEME SCREEN */

function renderSettings() {
  return `
    <section class="screen">

      <div class="screen-heading">

        <h2 class="screen-title">
          Màu giao diện
        </h2>

        <button
          class="icon-button"
          data-route="more"
          aria-label="Quay lại">
          ${icon("back")}
        </button>

      </div>

      <div class="settings-section">
        <h3 id="mode-label" class="settings-section-title">Chế độ hiển thị</h3>
        <div class="mode-picker" role="group" aria-labelledby="mode-label">
          ${[["light", "Sáng"], ["dark", "Tối"], ["system", "Theo hệ thống"]].map(([id, label]) => `
            <button type="button" data-mode-choice="${id}"
              aria-pressed="${document.documentElement.dataset.preference === id}">${label}</button>
          `).join("")}
        </div>
        <p class="form-hint">Chế độ chỉ lưu trên thiết bị này.</p>
        <p id="mode-status" class="form-error" role="status"></p>
      </div>

      <div class="theme-grid">
        ${THEMES.map(theme => `
          <button type="button" class="theme-option" data-theme-choice="${theme.id}"
            aria-pressed="${state.theme === theme.id}">
            <span class="theme-preview" data-theme-preview="${theme.id}" aria-hidden="true">
              <span class="theme-preview-header"></span>
              <span class="theme-preview-card"></span>
              <span class="theme-preview-footer"></span>
            </span>
            <span class="theme-option-name">${theme.name} ${icon("check")}</span>
          </button>
        `).join("")}
      </div>

    </section>
  `;
}

/* FINANCE CALLBACKS */

function openProfile(customerId) {
  navigate("customers", { customerId });
}

function onFinanceSaved(date, customerId) {
  if (state.financeOptions?.appointment) return state.financeOptions.onBack();
  if (state.financeOptions?.initialCustomerId && customerId) {
    openProfile(customerId);
    return;
  }

  leaveGuard = null;

  state.selectedDate = date;
  state.month = date.slice(0, 7);

  navigate("calendar");
}

function onEditFinance(kind, id) {
  state.editTarget = { kind, id };

  navigate("edit-finance");
}

/* MAIN RENDER */

function render(options) {
  updateHeader();

  switch (state.route) {

    case "calendar":
      renderLedger(
        main,
        state,
        toast,
        onEditFinance,
        link => navigate(link.fromLedger ? "use-card" : "card-detail", { ...link, origin: { route: "calendar" } })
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
        options?.cardsTab
      );
      break;

    case "cards":
    case "use-card":
    case "sell-card":
    case "card-detail":
      leaveGuard = renderCardScreen(main, state.route, options, navigate, toast);
      break;

    case "add":
      main.innerHTML = renderAdd();
      break;

    case "income":
    case "expense":
      leaveGuard = renderFinanceEntry(
        main,
        state.route,
        toast,
        onFinanceSaved,
        state.financeOptions || {}
      );
      break;

    case "edit-finance":
      leaveGuard = renderLedgerEditor(
        main,
        state.editTarget,
        toast,
        onFinanceSaved
      );
      break;

    case "trash":
      leaveGuard = renderTrash(
        main,
        toast
      );
      break;

    case "reports":
      leaveGuard = renderReports(main);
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

    case "more":
      main.innerHTML = renderMore();
      showBackupStatus(main.querySelector("[data-backup-status]"));
      break;

    case "settings":
      main.innerHTML = renderSettings();
      break;

    case "service-catalog":
      leaveGuard = renderCatalogScreen(
        main,
        "service",
        toast
      );
      break;

    case "expense-catalog":
      leaveGuard = renderCatalogScreen(
        main,
        "expense",
        toast
      );
      break;
  }

  updateNavigation();
}

/* EVENTS */

function bindEvents() {
  document.addEventListener(
    "click",
    event => {
      const button =
        event.target.closest("button");

      if (!button || button.disabled) {
        return;
      }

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

      if (button.dataset.route) {
        navigate(button.dataset.route);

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

      if (button.dataset.themeChoice) {
        saveTheme(
          button.dataset.themeChoice
        );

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
