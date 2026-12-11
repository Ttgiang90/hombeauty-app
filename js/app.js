/**
 * HÔM BEAUTY APP
 * Application Controller
 * Version 0.2.5
 */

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
  editTarget: null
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

  const color = getComputedStyle(
    document.documentElement
  ).getPropertyValue("--primary").trim();

  document.querySelector(
    'meta[name="theme-color"]'
  )?.setAttribute("content", color);
}

async function loadTheme() {
  const setting = await getById(
    "settings", "theme"
  );

  applyTheme(
    setting?.value || "olive"
  );
}

async function saveTheme(theme) {
  if (state.savingTheme) return;

  if (
    !THEMES.some(t => t.id === theme)
  ) return;

  state.savingTheme = true;

  try {
    await updateRecord("settings", {
      key: "theme",
      value: theme,
      updatedAt: new Date().toISOString()
    });

    applyTheme(theme);

    if (state.route === "settings") {
      render();
    }

    toast("Đã đổi màu giao diện");

  } catch {
    toast(
      "Không thể lưu màu giao diện",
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

/* NAVIGATION */

function navigate(route) {
  const routes = [
    "calendar",
    "customers",
    "add",
    "reports",
    "more",
    "settings",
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

  if (leaveGuard && !leaveGuard()) return;

  leaveGuard = null;

  state.route = route;

  if (route !== "edit-finance") {
    state.editTarget = null;
  }

  render();

  window.scrollTo(0, 0);
}

function updateNavigation() {
  let route = state.route;

  if ([
    "settings",
    "service-catalog",
    "expense-catalog",
    "trash"
  ].includes(route)) {
    route = "more";
  }

  if (
    ["income", "expense"].includes(route)
  ) {
    route = "add";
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
    Date.UTC(
      year,
      month - 1 + offset,
      1
    )
  );

  state.month =
    date.toISOString().slice(0, 7);

  state.selectedDate =
    today().startsWith(state.month)
      ? today()
      : state.month + "-01";

  render();
}

/* PLACEHOLDER */

function renderPlaceholder(
  title,
  icon,
  description
) {
  return `
    <section class="screen">
      <h2 class="screen-title">
        ${title}
      </h2>

      <div class="card empty-state">
        <div class="empty-state-icon">
          ${icon}
        </div>

        <div class="empty-state-title">
          Đang phát triển
        </div>

        <div class="empty-state-description">
          ${description}
        </div>
      </div>
    </section>
  `;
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
          ↙ Ghi thu
        </button>

        <button
          class="transaction-type expense"
          data-route="expense">
          ↗ Ghi chi
        </button>

        <button class="transaction-type"
          data-unavailable>
          ♡ Bán thẻ
        </button>

        <button class="transaction-type"
          data-unavailable>
          ＋ Đặt lịch
        </button>

      </div>

    </section>
  `;
}

/* MORE MENU */

function renderMore() {
  const items = [
    ["Lịch hẹn", "◷"],

    [
      "Danh mục dịch vụ",
      "✂",
      "service-catalog"
    ],

    [
      "Danh mục chi phí",
      "▦",
      "expense-catalog"
    ],

    ["Thẻ dịch vụ", "♡"],
    ["Mục tiêu doanh thu", "◎"],
    ["Sao lưu dữ liệu", "↑"],
    ["Khôi phục dữ liệu", "↓"],
    ["Xuất dữ liệu CSV", "⇩"],
    ["Thùng rác", "□", "trash"]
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
            ◉
          </span>

          <span class="list-item-content">
            <span class="list-item-title">
              Màu giao diện
            </span>
          </span>

          <span class="list-item-arrow">
            ›
          </span>

        </button>

        ${items.map(([name, icon, route]) => `
          <button class="list-item"
            ${route
              ? `data-route="${route}"`
              : "data-unavailable"}>

            <span class="list-item-icon">
              ${icon}
            </span>

            <span class="list-item-content">
              ${name}
            </span>

            <span class="list-item-arrow">
              ›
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
          ‹
        </button>

      </div>

      <p class="text-secondary">
        Chọn màu bạn yêu thích.
      </p>

      <div class="theme-grid">

        ${THEMES.map(theme => `
          <button
            class="theme-option ${
              state.theme === theme.id
                ? "selected" : ""
            }"
            data-theme-choice="${theme.id}"
            data-theme-preview="${theme.id}"
            aria-pressed="${state.theme === theme.id}">

            <span class="theme-preview">

              <span
                class="theme-preview-header">
              </span>

              <span
                class="theme-preview-card">
              </span>

              <span
                class="theme-preview-footer">
              </span>

            </span>

            <span class="theme-option-name">
              ${theme.name}
              ${state.theme === theme.id
                ? " ✓" : ""}
            </span>

          </button>
        `).join("")}

      </div>

    </section>
  `;
}

/* FINANCE CALLBACKS */

function onFinanceSaved(date) {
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

function render() {
  switch (state.route) {

    case "calendar":
      renderLedger(
        main,
        state,
        toast,
        onEditFinance
      );
      break;

    case "customers":
      main.innerHTML =
        renderPlaceholder(
          "Khách hàng",
          "♡",
          "Sổ tay khách hàng sẽ được hoàn thiện trong V0.3."
        );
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
        onFinanceSaved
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
      main.innerHTML =
        renderPlaceholder(
          "Báo cáo",
          "▥",
          "Báo cáo kinh doanh sẽ được hoàn thiện trong V0.6."
        );
      break;

    case "more":
      main.innerHTML = renderMore();
      break;

    case "settings":
      main.innerHTML = renderSettings();
      break;

    case "service-catalog":
      renderCatalogScreen(
        main,
        "service",
        toast
      );
      break;

    case "expense-catalog":
      renderCatalogScreen(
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

      if (!button || button.disabled) return;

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
    "online", updateConnection
  );

  window.addEventListener(
    "offline", updateConnection
  );
}

/* STARTUP */

async function init() {
  try {
    await openDB();
    await loadTheme();

    updateConnection();
    bindEvents();
    render();

  } catch {
    const status =
      document.getElementById(
        "startup-status"
      );

    if (status) {
      status.textContent =
        "Không thể khởi tạo ứng dụng. " +
        "Vui lòng tải lại trang.";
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

    function showUpdate() {
      banner.hidden = false;
      updateButton.disabled = false;
    }

    if (registration.waiting) {
      showUpdate();
    }

    registration.addEventListener(
      "updatefound",
      () => {
        const worker =
          registration.installing;

        if (!worker) return;

        worker.addEventListener(
          "statechange",
          () => {
            if (
              worker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              showUpdate();
            }
          }
        );
      }
    );

    updateButton.addEventListener(
      "click",
      () => {
        if (!registration.waiting) return;

        if (
          leaveGuard &&
          !leaveGuard()
        ) return;

        updateRequested = true;
        updateButton.disabled = true;

        registration.waiting.postMessage({
          type: "SKIP_WAITING"
        });
      }
    );

    laterButton.addEventListener(
      "click",
      () => {
        banner.hidden = true;
      }
    );

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (updateRequested) {
          window.location.reload();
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
