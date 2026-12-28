import { closeDialog } from "./form-fields.js";
import { el, btn, input, field, checkField } from "./form-fields.js";
import { icon, rankBadge } from "../icons.js";
import { moneyInput, readMoney } from "../money.js";
import { formatMoney } from "../utils.js";
import { criteriaKeys, upperRanks, rankKeys, rankColors, rankIcons } from "../services/ranks.js";
import { loadRankSettings, saveRankSettings } from "../services/rank-settings.js";

const hint = text => el("p", "form-hint", text);
const symbols = ["Không dùng", "Ngôi sao", "Trái tim", "Bông hoa", "Lấp lánh", "Vương miện"];

function describe(key, tiers, groups) {
  if (key === "new") return "1 lượt, chưa đạt " + tiers.potential.name;
  if (key === "returning") return "Từ 2 lượt, chưa đạt hạng trên";
  const tier = tiers[key];
  const tests = [];
  if (tier.visits !== null) tests.push("≥ " + tier.visits + " lượt");
  if (tier.spent !== null) tests.push("≥ " + formatMoney(tier.spent));
  if (tier.groupIds) {
    const names = tier.groupIds.map(id => groups.find(g => g.id === id)?.name ?? "Nhóm đã xóa");
    tests.push("đã dùng " + names.join(" / "));
  }
  const gate = key === "potential" ? "Đúng 1 lượt" : "Tối thiểu " + tier.minimum + " lượt";
  const mode = tier.mode === "all" ? " VÀ " : " HOẶC ";
  return gate + "\n" + tests.join(mode);
}

function numberInput(value, label) {
  const control = input("text", value);
  control.required = true;
  control.inputMode = "numeric";
  control.pattern = "[0-9]+";
  control.setAttribute("aria-label", label);
  return control;
}

function choices(label, options, value, onChange, style) {
  const box = el("div", "rank-options " + style);
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", label);
  function sync() {
    for (const button of box.children) {
      button.setAttribute("aria-pressed", String(button.value === value));
    }
  }
  for (const [id, name] of options) {
    const button = btn("", "btn-text", () => {
      value = id;
      sync();
      onChange(id);
    });
    button.value = id;
    button.setAttribute("aria-label", name);
    button.title = name;
    if (style === "rank-colors") {
      button.dataset.color = id;
      button.innerHTML = icon("check");
    } else button.textContent = style === "rank-symbols" ? id || "∅" : name;
    box.append(button);
  }
  sync();
  return box;
}

function criteria(body, key, draft, groups) {
  const first = key === "potential";
  const gate = numberInput(draft.minimum, "Số lượt tối thiểu");
  const section = el("section", "rank-gate");
  if (first) section.append(el("strong", "", "Chỉ xét đúng 1 lượt phục vụ"));
  else section.append(field("Số lượt tối thiểu", gate), hint("Bắt buộc từ 2 lượt, xét trước các tiêu chí dưới đây."));
  body.append(section, el("strong", "form-label", "Kết hợp tiêu chí"),
    choices("Kết hợp tiêu chí", [["any", "Đạt bất kỳ"], ["all", "Đạt tất cả"]],
      draft.mode, mode => { draft.mode = mode; }, "rank-mode"));

  function toggle(label, active, content) {
    const { wrap, control } = checkField(label, active);
    const line = el("div", "rank-criterion");
    const sync = () => {
      content.hidden = !control.checked;
      if (content.tagName === "INPUT") content.disabled = !control.checked;
    };
    control.onchange = sync;
    sync();
    line.append(wrap, content);
    body.append(line);
    return control;
  }

  const visits = numberInput(draft.visits ?? draft.minimum, "Ngưỡng số lượt");
  if (first) visits.readOnly = true;
  const useVisits = toggle("Số lượt phục vụ", draft.visits !== null, visits);
  if (first) {
    const note = hint("Mọi khách đến lần đầu đều đạt khi bật số lượt ở chế độ “Đạt bất kỳ”.");
    const sync = () => { note.hidden = !useVisits.checked || draft.mode !== "any"; };
    body.append(note);
    body.querySelector(".rank-mode").addEventListener("click", sync);
    useVisits.addEventListener("change", sync);
    sync();
  }
  const money = moneyInput(draft.spent);
  money.setAttribute("aria-label", "Ngưỡng chi tiêu (₫)");
  const useMoney = toggle("Tổng chi tiêu tích lũy", draft.spent !== null, money);
  const list = el("div", "rank-groups");
  const missing = draft.groupIds?.filter(id => !groups.some(group => group.id === id));
  if (missing?.length) {
    list.append(hint(missing.length + " nhóm đã bị xóa. Chọn nhóm còn lại hoặc tắt tiêu chí này. Khi lưu, hạng này sẽ bỏ nhóm đã xóa."));
  }
  const checks = groups.map(group => {
    const { control, wrap } = checkField(group.name + (group.isActive ? "" : " (đã ẩn)"),
      draft.groupIds?.includes(group.id) ?? false);
    list.append(wrap);
    return { control, id: group.id };
  });
  const useGroups = toggle("Đã dùng dịch vụ thuộc một trong các nhóm", !!draft.groupIds, list);
  return () => {
    draft.minimum = first ? 1 : Number(gate.value);
    draft.visits = useVisits.checked ? Number(visits.value) : null;
    draft.spent = useMoney.checked ? readMoney(money, "Chi tiêu") : null;
    draft.groupIds = useGroups.checked ? checks.filter(c => c.control.checked).map(c => c.id) : null;
  };
}

export async function openRankSettings(root, onSaved) {
  if (root.querySelector("dialog[open]")) return;
  const title = "Phân hạng khách hàng";
  const dialog = el("dialog", "card quick-customer rank-settings");
  dialog.setAttribute("aria-label", title);
  const form = el("form");
  const heading = el("div", "rank-heading");
  const body = el("div", "customer-fields");
  const error = el("p", "form-hint");
  error.setAttribute("role", "alert");
  const actions = el("div", "customer-editor-actions");
  const close = closeDialog(dialog);
  heading.append(el("h2", "card-title", title));
  body.append(hint("Đang tải…"));
  actions.append(close);
  form.append(heading, body, error, actions);
  dialog.append(form);
  root.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.oncancel = event => {
    if (form.inert || editing) event.preventDefault();
    if (!form.inert && editing) showList();
  };
  let editing = false;
  const focusTarget = dialog.querySelector("section, .rank-heading");
  focusTarget.tabIndex = -1;
  focusTarget.autofocus = true;
  dialog.showModal();

  let state;
  try { state = await loadRankSettings(); }
  catch (e) {
    body.replaceChildren();
    error.textContent = e.message;
    return;
  }
  if (!dialog.open || !dialog.isConnected) return;

  async function commit(rules) {
    if (form.inert) return;
    form.inert = true;
    try {
      state.revision = await saveRankSettings(rules, state.revision);
      state.rules = rules;
      showList();
      if (root.isConnected) onSaved();
    } catch (e) { error.textContent = e.message; }
    finally { form.inert = false; }
  }

  function showList() {
    editing = false;
    form.onsubmit = null;
    error.textContent = "";
    const { tiers } = state.rules;
    heading.replaceChildren(el("h2", "card-title", title));
    body.replaceChildren(hint("Chưa có lượt thì chưa phân hạng. Chạm để chỉnh sửa."));
    for (const key of rankKeys) {
      const row = btn("", "rank-row", () => edit(key));
      row.dataset.tier = key;
      row.append(rankBadge(key, tiers[key]), el("span", "", describe(key, tiers, state.groups)));
      row.insertAdjacentHTML("beforeend", icon("next"));
      body.append(row);
    }
    body.append(hint("Từ lượt thứ hai, xét lần lượt " +
      [...upperRanks].reverse().map(key => tiers[key].name).join(" → ") + ". Chi tiêu đã trừ hoàn tiền."));
    const reset = btn("Khôi phục mặc định", "btn-text", () => {
      if (confirm("Khôi phục tên, màu, biểu tượng và điều kiện mặc định của cả 6 hạng?")) {
        commit(state.defaults);
      }
    });
    actions.replaceChildren(reset, close);
    body.scrollTop = 0;
  }

  function edit(key) {
    editing = true;
    error.textContent = "";
    const rules = structuredClone(state.rules);
    const draft = rules.tiers[key];
    const name = input("text", draft.name);
    name.required = true;
    name.maxLength = 32;
    const preview = el("div", "rank-preview");
    preview.setAttribute("aria-live", "polite");
    function paint() {
      draft.name = name.value.trim();
      preview.replaceChildren(rankBadge(key, { ...draft, name: draft.name || "Tên hạng" }));
    }
    name.oninput = paint;
    paint();
    heading.replaceChildren(el("h2", "card-title", "Chỉnh sửa hạng"), preview);
    body.replaceChildren(field("Tên phân hạng", name), el("strong", "form-label", "Màu nhận diện"),
      choices("Màu nhận diện", Object.entries(rankColors), draft.color,
        color => { draft.color = color; paint(); }, "rank-colors"),
      el("strong", "form-label", "Biểu tượng"),
      choices("Biểu tượng", rankIcons.map((id, index) => [id, symbols[index]]), draft.icon,
        symbol => { draft.icon = symbol; paint(); }, "rank-symbols"));
    const read = criteriaKeys.includes(key) ? criteria(body, key, draft, state.groups) : null;
    if (!read) body.append(hint("Hạng dự phòng · " + describe(key, rules.tiers, state.groups)));
    const save = btn("Lưu", "btn-primary");
    save.type = "submit";
    actions.replaceChildren(btn("Hủy", "btn-text", showList), save);
    body.scrollTop = 0;
    form.onsubmit = event => {
      event.preventDefault();
      try { read?.(); commit(rules); }
      catch (e) { error.textContent = e.message; }
    };
  }
  showList();
}
