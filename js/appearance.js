// Run before first paint. Display mode and header identity are device-local.
// The theme remains in IndexedDB and follows the existing backup/restore path.
(() => {
  const key = "hombeauty.displayMode";
  const system = matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const valid = value => ["light", "dark", "system"].includes(value);

  function apply(value) {
    const preference = valid(value) ? value : "light";
    root.dataset.preference = preference;
    root.dataset.mode = preference === "system" ? (system.matches ? "dark" : "light") : preference;
    for (const button of document.querySelectorAll("[data-mode-choice]")) {
      button.setAttribute("aria-pressed", String(button.dataset.modeChoice === preference));
    }
  }

  try {
    apply(localStorage.getItem(key));
  } catch {
    apply("light");
  }

  system.addEventListener("change", () => {
    if (root.dataset.preference === "system") apply("system");
  });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener("click", event => {
    const mode = event.target.closest("[data-mode-choice]")?.dataset.modeChoice;
    if (!valid(mode)) return;
    apply(mode);
    const status = document.getElementById("mode-status");
    try {
      localStorage.setItem(key, mode);
      status.textContent = "";
    } catch {
      status.textContent = "Không thể lưu chế độ. Lựa chọn chỉ áp dụng đến khi tải lại.";
    }
  });
})();
