import { el, btn } from "./form-fields.js";
import { formatMoney as money } from "../utils.js";

function select(options, value) {
  const control = el("select");
  for (const [key, title] of options) control.add(new Option(title, key));
  if (value != null) control.value = value;
  return control;
}

const action = (title, fn, primary = false) => btn(title, primary ? "btn-primary" : "btn-secondary", fn);
function group(...nodes) {
  const bar = el("div", "fund-actions");
  bar.append(...nodes);
  return bar;
}
function line(label, value) {
  const row = el("div", "fund-line");
  row.append(el("span", "text-secondary", label), el("strong", "", value == null ? "—" : money(value)));
  return row;
}
function panel(title) {
  const card = el("div", "card");
  card.append(el("h3", "", title));
  return card;
}

export {select, action, group, line, panel};

export function scheduleWarning() {
  return el("small","fund-warning","Còn dư nợ chưa lên lịch. Tiền cần giữ chưa đầy đủ.");
}
