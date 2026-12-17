import { el, btn, input, field, checkField } from "./form-fields.js";
import { rankBadge } from "../icons.js";
import { moneyInput, readMoney } from "../money.js";
import { formatMoney } from "../utils.js";
import { ranks, upperRanks } from "../services/ranks.js";
import { loadRankSettings, saveRankSettings } from "../services/rank-settings.js";

export async function openRankSettings(root, onSaved) {
  if (root.querySelector("dialog[open]")) return;
  const title = "Phân hạng khách hàng";
  const dialog = el("dialog", "card quick-customer rank-settings");
  dialog.setAttribute("aria-label", title);
  const form = el("form");
  const body = el("div", "customer-fields");
  const error = el("p", "form-hint");
  error.setAttribute("role", "alert");
  const actions = el("div", "customer-editor-actions");
  const close = btn("Đóng", "btn-text", () => dialog.close());
  const heading = el("h2", "card-title", title);
  body.append(heading, el("p", "", "Đang tải…"));
  actions.append(close);
  form.append(body, error, actions);
  dialog.append(form);
  root.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.oncancel = event => { if (form.inert) event.preventDefault(); };
  dialog.showModal();

  let state;
  try { state = await loadRankSettings(); }
  catch (e) {
    body.replaceChildren(heading);
    error.textContent = e.message;
    return;
  }
  if (!dialog.open || !dialog.isConnected) return;
  const { rules, groups, defaults, revision } = state;
  const hint = text => el("p", "form-hint", text);

  function explain() {
    form.onsubmit = null;
    error.textContent = "";
    const names = groups.filter(group => rules.groupIds.includes(group.id)).map(group => group.name);
    const table = el("table");
    function row(key, text) {
      const tr = el("tr");
      const th = el("th");
      th.scope = "row";
      th.append(rankBadge(key));
      tr.append(th, el("td", "", text));
      table.append(tr);
    }
    row("unranked", "Chưa có lượt phục vụ");
    row("new", "1 lượt, chưa đạt Tiềm năng");
    row("potential", "1 lượt, chi từ " + formatMoney(rules.potential) +
      (names.length ? " hoặc đã làm dịch vụ thuộc nhóm " + names.join(", ") : ""));
    row("returning", "Từ 2 lượt, chưa đạt hạng cao hơn");
    for (const key of upperRanks) {
      const { visits, spent } = rules[key];
      row(key, visits + " lượt hoặc " + formatMoney(spent));
    }
    body.replaceChildren(heading, table, hint("Từ lượt thứ hai mới xét VIP, Thân thiết và Quen, theo thứ tự đó. Chi tiêu tích lũy đã trừ hoàn tiền."));
    actions.replaceChildren(close, btn("Chỉnh sửa", "btn-primary", () => edit(rules)));
    body.scrollTop = 0;
  }

  function edit(draft) {
    error.textContent = "";
    const amount = moneyInput(draft.potential);
    const checks = groups.map(group => {
      const { control, wrap } = checkField(group.name + (group.isActive ? "" : " (đã ẩn)"),
        draft.groupIds.includes(group.id));
      return { control, wrap, id: group.id };
    });
    const choices = el("div", "rank-groups");
    choices.append(...checks.map(item => item.wrap));
    body.replaceChildren(heading, rankBadge("potential"), hint("Chỉ áp dụng khi có đúng 1 lượt phục vụ."),
      field("Chi tiêu Tiềm năng (₫)", amount),
      el("strong", "form-label", "Hoặc đã làm dịch vụ thuộc một trong các nhóm"), choices,
      hint("Từ 2 lượt, đạt số lượt hoặc chi tiêu là đủ. Các ngưỡng phải tăng dần."));
    const inputs = {};
    for (const key of upperRanks) {
      const visits = input("text", draft[key].visits);
      visits.inputMode = "numeric";
      visits.required = true;
      visits.pattern = "[0-9]+";
      visits.setAttribute("aria-label", "Số lượt " + ranks[key]);
      const spent = moneyInput(draft[key].spent);
      spent.setAttribute("aria-label", "Chi tiêu " + ranks[key]);
      inputs[key] = { visits, spent };
      const line = el("div", "rank-limits");
      line.append(field("Số lượt", visits), field("Chi tiêu (₫)", spent));
      body.append(rankBadge(key), line);
    }
    body.append(btn("Khôi phục mặc định", "btn-text btn-block", () => edit(defaults)));
    const save = btn("Lưu", "btn-primary");
    save.type = "submit";
    actions.replaceChildren(btn("Hủy", "btn-text", explain), save);
    body.scrollTop = 0;
    form.onsubmit = async event => {
      event.preventDefault();
      if (form.inert) return;
      try {
        const value = { version: 1, potential: readMoney(amount, "Chi tiêu Tiềm năng"),
          groupIds: checks.filter(item => item.control.checked).map(item => item.id) };
        for (const key of upperRanks) {
          const { visits, spent } = inputs[key];
          value[key] = { visits: Number(visits.value), spent: readMoney(spent, "Chi tiêu " + ranks[key]) };
        }
        form.inert = true;
        await saveRankSettings(value, revision);
        dialog.close();
        if (root.isConnected) onSaved();
      } catch (e) {
        error.textContent = e.message;
      } finally { form.inert = false; }
    };
  }
  explain();
}
