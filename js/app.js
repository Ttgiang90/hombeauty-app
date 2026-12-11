/**
 * HÔM BEAUTY APP
 * Application Controller
 * Version 0.2.1
 */

import { CONFIG } from "./config.js";
import { today } from "./utils.js";

import {
  renderCatalogScreen
} from "./screens/catalog.js";

import {
  openDB,
  getById,
  updateRecord
} from "./db.js";

const main = document.getElementById("main-content");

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
  savingTheme: false
};

function applyTheme(theme) {
  if (!THEMES.some(item => item.id === theme)) {
    theme = "olive";
  }

  state.theme = theme;
  document.documentElement.dataset.theme = theme;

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

  applyTheme(setting?.value || "olive");
}

async function saveTheme(theme) {
  if (state.savingTheme) return;

  if (!THEMES.some(item => item.id === theme)) {
    return;
  }

  state.savingTheme = true;

  try {
    await updateRecord("settings", {
      id: "theme",
      key: "theme",
      value: theme,
      updatedAt: new Date().toISOString()
    });

    applyTheme(theme);
    render();
    toast("Đã đổi màu giao diện");

  } catch {
    toast("Không thể lưu màu giao diện", true);
  } finally {
    state.savingTheme = false;
  }
}

function toast(message, error = false) {
  const root = document.getElementById(
    "toast-root"
  );

  const item = document.createElement("div");

  item.className = error
    ? "toast toast-error"
    : "toast toast-success";

  item.textContent = message;

  root.appendChild(item);

  setTimeout(() => item.remove(), 2500);
}

function updateConnection() {
  const status = document.getElementById(
    "connection-status"
  );

  status.hidden = navigator.onLine;
}

function navigate(route) {
  const routes = [
    "calendar",
    "customers",
    "add",
    "reports",
    "more",
    "settings",
    "service-catalog",
    "expense-catalog"
  ];

  if (!routes.includes(route)) return;

  state.route = route;

  render();
  window.scrollTo(0, 0);
}

function updateNavigation() {
  document.querySelectorAll(
    ".bottom-nav .nav-item"
  ).forEach(button => {

    const route = [
      "settings",
      "service-catalog",
      "expense-catalog"
    ].includes(state.route)
      ? "more"
      : state.route;

    const active = button.dataset.route === route;

    button.classList.toggle("active", active);

    if (active) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });
}

function changeMonth(offset) {
  const [year, month] = state.month
    .split("-").map(Number);

  const date = new Date(
    Date.UTC(year, month - 1 + offset, 1)
  );

  state.month = date.toISOString().slice(0, 7);

  state.selectedDate =
    today().startsWith(state.month)
      ? today()
      : state.month + "-01";

  render();
}

function renderCalendar() {
  const [year, month] = state.month
    .split("-").map(Number);

  const firstDay = new Date(
    Date.UTC(year, month - 1, 1)
  );

  const days = new Date(
    Date.UTC(year, month, 0)
  ).getUTCDate();

  const offset =
    (firstDay.getUTCDay() + 6) % 7;

  let cells = "";

  for (let i = 0; i < offset; i++) {
    cells += '<div aria-hidden="true"></div>';
  }

  for (let day = 1; day <= days; day++) {
    const key = state.month + "-" +
      String(day).padStart(2, "0");

    const classes = ["calendar-day"];

    if (key === today()) {
      classes.push("today");
    }

    if (key === state.selectedDate) {
      classes.push("selected");
    }

    cells += `
      <button
        type="button"
        class="${classes.join(" ")}"
        data-date="${key}"
        aria-label="${key}"
        aria-pressed="${key === state.selectedDate}">
        <span class="calendar-day-number">
          ${day}
        </span>
      </button>
    `;
  }

  const weekdays = [
    "T2", "T3", "T4", "T5",
    "T6", "T7", "CN"
  ].map(day => `
    <div class="calendar-weekday">${day}</div>
  `).join("");

  const dateLabel = state.selectedDate
    .split("-").reverse().join("/");

  return `
    <section class="screen">

      <div class="month-navigation">
        <button data-month="-1"
          aria-label="Tháng trước">‹</button>

        <div class="month-title">
          Tháng ${month}, ${year}
        </div>

        <button data-month="1"
          aria-label="Tháng sau">›</button>
      </div>

      <div class="month-summary">
        <div class="summary-grid">

          <div class="summary-item">
            <span class="summary-label">Tổng thu</span>
            <span class="summary-value summary-income">
              —
            </span>
          </div>

          <div class="summary-item">
            <span class="summary-label">Tổng chi</span>
            <span class="summary-value summary-expense">
              —
            </span>
          </div>

        </div>

        <div class="summary-balance">
          <span class="summary-label">
            Chênh lệch thu chi
          </span>
          <span class="summary-value">—</span>
        </div>
      </div>

      <div class="calendar-card">
        <div class="calendar-weekdays">
          ${weekdays}
        </div>

        <div class="calendar-grid">
          ${cells}
        </div>

        <div class="calendar-legend">
          <span class="legend-item">
            <span class="legend-dot legend-income"></span>
            Thu
          </span>

          <span class="legend-item">
            <span class="legend-dot legend-expense"></span>
            Chi
          </span>
        </div>
      </div>

      <div class="daily-section">
        <h3 class="daily-title">${dateLabel}</h3>

        <div class="card empty-state">
          <div class="empty-state-icon">♡</div>
          <div class="empty-state-title">
            Sổ thu chi của Hôm
          </div>
          <div class="empty-state-description">
            Chức năng ghi thu chi sẽ được
            hoàn thiện trong V0.2.
          </div>
        </div>
      </div>

    </section>
  `;
}

function renderPlaceholder(title, icon, description) {
  return `
    <section class="screen">
      <h2 class="screen-title">${title}</h2>

      <div class="card empty-state">
        <div class="empty-state-icon">${icon}</div>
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

function renderAdd() {
  return `
    <section class="screen">
      <h2 class="screen-title">Thêm mới</h2>

      <div class="transaction-type-selector">
        <button class="transaction-type"
          data-unavailable>↙ Ghi thu</button>

        <button class="transaction-type"
          data-unavailable>↗ Ghi chi</button>

        <button class="transaction-type"
          data-unavailable>♡ Bán thẻ</button>

        <button class="transaction-type"
          data-unavailable>＋ Đặt lịch</button>
      </div>

      <p class="text-secondary text-center">
        Các chức năng sẽ được bổ sung
        theo lộ trình phát triển.
      </p>
    </section>
  `;
}

function renderMore() {
  const items = [
    ["Lịch hẹn", "◷"],
    ["Danh mục dịch vụ", "✂", "service-catalog"],
    ["Danh mục chi phí", "▦", "expense-catalog"],
    ["Thẻ dịch vụ", "♡"],
    ["Mục tiêu doanh thu", "◎"],
    ["Sao lưu dữ liệu", "↑"],
    ["Khôi phục dữ liệu", "↓"],
    ["Xuất dữ liệu CSV", "⇩"],
    ["Thùng rác", "□"]
  ];

  return `
    <section class="screen">
      <h2 class="screen-title">Khác</h2>

      <div class="card text-center">
        <h1 class="text-primary">Hôm Beauty</h1>
        <p class="text-secondary">
          Cuốn sổ kinh doanh của Hôm
        </p>
      </div>

      <div class="list">
        <button class="list-item"
          data-route="settings">
          <span class="list-item-icon">◉</span>
          <span class="list-item-content">
            <span class="list-item-title">
              Màu giao diện
            </span>
          </span>
          <span class="list-item-arrow">›</span>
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
            <span class="list-item-arrow">›</span>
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

function renderSettings() {
  return `
    <section class="screen">
      <div class="screen-heading">
        <h2 class="screen-title">Màu giao diện</h2>

        <button class="icon-button"
          data-route="more"
          aria-label="Quay lại">‹</button>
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
              <span class="theme-preview-header"></span>
              <span class="theme-preview-card"></span>
              <span class="theme-preview-footer"></span>
            </span>

            <span class="theme-option-name">
              ${theme.name}
              ${state.theme === theme.id ? " ✓" : ""}
            </span>

          </button>
        `).join("")}

      </div>
    </section>
  `;
}

function render() {
  switch (state.route) {

    case "calendar":
      main.innerHTML = renderCalendar();
      break;

    case "customers":
      main.innerHTML = renderPlaceholder(
        "Khách hàng",
        "♡",
        "Sổ tay khách hàng sẽ được hoàn thiện trong V0.3."
      );
      break;

    case "add":
      main.innerHTML = renderAdd();
      break;

    case "reports":
      main.innerHTML = renderPlaceholder(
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

function bindEvents() {
  document.addEventListener("click", event => {
    const button = event.target.closest("button");

    if (!button) return;

    if (button.dataset.route) {
      navigate(button.dataset.route);
      return;
    }

    if (button.dataset.month) {
      changeMonth(Number(button.dataset.month));
      return;
    }

    if (button.dataset.date) {
      state.selectedDate = button.dataset.date;
      render();
      return;
    }

    if (button.dataset.themeChoice) {
      saveTheme(button.dataset.themeChoice);
      return;
    }

    if (button.hasAttribute("data-unavailable")) {
      toast("Chức năng chưa được triển khai");
    }
  });

  window.addEventListener(
    "online", updateConnection
  );

  window.addEventListener(
    "offline", updateConnection
  );
}

async function init() {
  try {
    await openDB();
    await loadTheme();

    updateConnection();
    bindEvents();
    render();

  } catch (error) {
    console.error("Application startup failed", error);

    const status = document.getElementById(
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

/* PWA SERVICE WORKER */

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  const banner = document.getElementById(
    "update-banner"
  );

  const updateButton = document.getElementById(
    "update-button"
  );

  const laterButton = document.getElementById(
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
      "updatefound", () => {
        const worker = registration.installing;

        if (!worker) return;

        worker.addEventListener(
          "statechange", () => {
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

    updateButton.addEventListener("click", () => {
      if (!registration.waiting) return;

      updateRequested = true;
      updateButton.disabled = true;

      registration.waiting.postMessage({
        type: "SKIP_WAITING"
      });
    });

    laterButton.addEventListener("click", () => {
      banner.hidden = true;
    });

    navigator.serviceWorker.addEventListener(
      "controllerchange", () => {
        if (updateRequested) {
          window.location.reload();
        }
      }
    );

  } catch (error) {
    console.error(
      "Service Worker registration failed",
      error
    );
  }
}

registerServiceWorker();

/* END APPLICATION CONTROLLER */
