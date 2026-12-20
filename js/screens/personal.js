import { el, btn, input, field } from "./form-fields.js";
import { today, formatMoney as money, formatDate, createId } from "../utils.js";
import { moneyInput, readMoney } from "../money.js";
import { loadPersonal, savePersonal, overview, totals, planFor, due, billKey, paymentMonth, nextMonth, labels, signed } from "../services/personal.js";

function billLabel(b) {
  return b.name + " · " + b.period + " · Còn " + money(b.outstanding);
}

function select(options, value) {
  const control = el("select");
  for (const [key, title] of options) control.add(new Option(title, key));
  if (value != null) control.value = value;
  return control;
}

export function spacePicker(route, navigate) {
  const control = select([["calendar", "Cửa hàng"], ["personal", "Cá nhân"]], route);
  control.className = "space-picker";
  control.setAttribute("aria-label", "Không gian thu chi");
  control.onchange = () => {
    const target = control.value;
    control.value = route;
    navigate(target);
  };
  return control;
}

const tabs = ["Tổng quan", "Giao dịch", "Kế hoạch"];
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
function optionalMoney(value) {
  const control = moneyInput(value);
  control.required = false;
  control.placeholder = "Không đặt";
  return control;
}

export function renderPersonal(main, navigate, toast, options, sync) {
  const root = el("section", "screen personal");
  main.replaceChildren(root);
  let saved, book, dirty = false, saving = false;
  let tab = options?.tab ?? 0, day = options?.day ?? today(), period = options?.period ?? "month";
  const guard = () => !saving && (!dirty || confirm("Bỏ thay đổi chưa lưu?"));
  guard.context = () => ({ tab, day, period });
  guard.ready = loadPersonal().then(row => {
    saved = row;
    book = row.value;
    if (root.isConnected) show();
  }).catch(error => {
    root.append(el("p", "card", error.message), action("Cửa hàng", () => navigate("calendar")));
  });
  function header(title, back, depth) {
    root.replaceChildren();
    const heading = el("div", "screen-heading");
    const anchor = el("h2", "screen-title", title);
    const button = action("Quay lại", back);
    anchor.dataset.workspaceTitle = button.dataset.workspaceBack = "";
    heading.append(anchor, button);
    root.append(heading);
    guard.depth = depth;
    sync();
  }
  function show(next = tab) {
    if (!guard()) return;
    dirty = false;
    tab = next;
    header("Thu chi cá nhân", () => tab ? show(0) : navigate("calendar"), tab ? 2 : 1);
    root.append(group(spacePicker("personal", navigate), el("strong", "", formatDate(today()))),
      group(...tabs.map((name, i) => action(name, () => show(i), i === tab))));
    if (tab === 0) dashboard();
    if (tab === 1) historyView();
    if (tab === 2) planning();
  }
  async function commit(change) {
    if (saving) return;
    saving = true;
    try {
      const next = structuredClone(book);
      change(next);
      saved = await savePersonal(saved, next);
      book = saved.value;
      dirty = saving = false;
      show();
      toast("Đã lưu sổ cá nhân");
    } catch (error) {
      toast(error.message, true);
    } finally {
      saving = false;
    }
  }
  function editor(title, change) {
    header(title, () => show(), tab ? 3 : 2);
    const form = el("form", "card");
    form.oninput = form.onchange = () => { dirty = true; };
    form.onsubmit = e => { e.preventDefault(); commit(change); };
    const save = btn("Lưu", "btn-primary btn-block");
    save.type = "submit";
    save.setAttribute("form", "personal-editor");
    form.id = "personal-editor";
    root.append(form, save);
    window.scrollTo(0, 0);
    return form;
  }
  function actions() {
    return group(action("Ghi chi", () => entry("expense"), true),
      action("Ghi thu", () => entry("income")), action("Chuyển quỹ", () => entry("fromStore")));
  }
  function dashboard() {
    const summary = overview(book);
    const hero = panel("Có thể chi linh hoạt");
    hero.classList.add("fund-hero");
    hero.append(el("strong", "", summary.available == null ? "Chưa có số dư" : money(summary.available)),
      line("Mỗi ngày đến hết tháng", summary.daily));
    if (summary.balance === null) hero.append(action("Thiết lập số dư", () => balance(false)));
    const details = panel("Quỹ tháng " + today().slice(5, 7));
    details.append(line("Số dư theo sổ", summary.balance), line("Đã chi", summary.spent),
      line("Ngân sách còn lại", summary.remaining), line("Chờ thanh toán", summary.reserved),
      line("Dành riêng tiết kiệm", planFor(book, today().slice(0, 7)).savings));
    root.append(hero, actions());
    for (const warning of summary.warnings) root.append(el("strong", "text-primary", warning));
    root.append(details);
    for (const b of summary.pending) root.append(action("Thanh toán " + billLabel(b),
      () => entry("expense", null, b)));
  }
  function entry(kind, old, payment) {
    const transfer = ["fromStore", "toStore"].includes(kind);
    const date = input("date", old?.date ?? today());
    date.required = true;
    date.max = today();
    const amount = moneyInput(old?.amount ?? payment?.outstanding);
    const category = transfer ? select(["fromStore", "toStore"].map(k => [k, labels[k]]), kind) :
      select(book[kind].map(c => [c, c]), old?.category);
    const note = input("text", old?.note ?? payment?.name ?? "");
    note.maxLength = 200;
    const bill = el("select");
    let choices = [];
    function bills(key) {
      bill.replaceChildren(new Option("Không liên kết", ""));
      choices = kind === "expense" && date.value
        ? due(book, date.value.slice(0, 7), undefined, old?.id).filter(b => b.outstanding)
        : [];
      for (const b of choices) bill.add(new Option(billLabel(b), b.key));
      if (key && !choices.some(b => b.key === key)) {
        bill.add(new Option("Kỳ không hợp lệ · Chọn lại", key));
      }
      bill.value = key ?? "";
    }
    bills(old?.bill ? billKey(old.bill, paymentMonth(old)) : payment?.key);
    date.onchange = () => { bills(bill.value); preview(); };
    const warning = el("p", "text-primary");
    warning.setAttribute("role", "status");
    const id = old?.id ?? createId();
    function apply(next) {
      const row = { id, date: date.value, amount: readMoney(amount, "Số tiền"),
        kind: transfer ? category.value : kind, note: note.value.trim() };
      if (!transfer) row.category = category.value;
      if (kind === "expense" && bill.value) {
        const selected = choices.find(b => b.key === bill.value);
        if (!selected) throw Error("Chọn lại kỳ thanh toán phù hợp với ngày giao dịch.");
        row.bill = selected.id;
        const legacy = old?.bill === selected.id && old.billMonth == null &&
          old.amount === row.amount && old.date === row.date && paymentMonth(old) === selected.period;
        if (!legacy) {
          if (row.amount > selected.outstanding) throw Error("Kỳ này chỉ còn phải trả " + money(selected.outstanding));
          row.billMonth = selected.period;
        }
      }
      next.entries = next.entries.filter(e => e.id !== id).concat(row);
    }
    const form = editor(transfer ? "Chuyển quỹ" : labels[kind], apply);
    form.append(field("Số tiền", amount), field(transfer ? "Hướng chuyển" : "Danh mục", category),
      field("Ngày giao dịch", date));
    if (kind === "expense") form.append(field("Khoản đã thanh toán", bill), warning);
    if (transfer) form.append(el("p", "form-hint", "Chuyển nội bộ được ghi ở cả hai sổ và loại khỏi doanh thu, chi phí."));
    form.append(field("Ghi chú", note));
    function preview() {
      warning.textContent = "";
      if (kind !== "expense" || !date.value || !amount.value) return;
      try {
        const next = { ...book };
        apply(next);
        const stats = overview(next, date.value);
        warning.textContent = stats.warnings.join(" • ");
        if (stats.available === 0) warning.append((warning.textContent ? " · " : "") + "Không còn tiền chi linh hoạt");
      } catch (e) { warning.textContent = e.message; }
    }
    form.addEventListener("input", preview);
    preview();
    if (old) form.append(btn("Xóa giao dịch", "btn-text", () => {
      if (confirm("Xóa giao dịch này" + (transfer ? " ở cả hai sổ" : "") + "?")) {
        commit(next => { next.entries = next.entries.filter(e => e.id !== id); });
      }
    }));
  }
  function historyView() {
    const date = input("date", day);
    date.max = today();
    const range = select([["day", "Ngày"], ["week", "Tuần"], ["month", "Tháng"]], period);
    range.onchange = date.onchange = () => {
      if (date.value && date.validity.valid) {
        day = date.value;
        period = range.value;
        show();
      }
    };
    const start = new Date(day);
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    const rows = book.entries.filter(e => {
      if (period === "day") return e.date === day;
      if (period === "month") return e.date.startsWith(day.slice(0, 7));
      const offset = new Date(e.date) - start;
      return offset >= 0 && offset < 7 * 86400000;
    }).reverse().sort((a, b) => b.date.localeCompare(a.date));
    const report = panel("Thu chi theo kỳ");
    report.append(line("Thu", totals(rows, "income")), line("Chi", totals(rows, "expense")));
    for (const c of book.expense) {
      const spent = totals(rows.filter(e => e.category === c), "expense");
      if (spent) report.append(line(c, spent));
    }
    root.append(actions(), group(field("Kỳ", range), field("Ngày", date)), report);
    if (!rows.length) root.append(el("p", "text-secondary", "Chưa có giao dịch trong kỳ"));
    for (const e of rows) {
      const item = panel(formatDate(e.date) + " · " + labels[e.kind]);
      item.append(line(e.category ?? labels[e.kind], signed(e)));
      if (e.note) item.append(el("p", "", e.note));
      if (e.kind !== "adjustment") item.append(action("Sửa hoặc xóa", () => entry(e.kind, e)));
      root.append(item);
    }
  }
  function balance(reconcile) {
    const amount = moneyInput(reconcile ? null : book.opening);
    const current = overview(book).balance;
    const form = editor(reconcile ? "Đối chiếu số dư" : "Số dư ban đầu", next => {
      const actual = readMoney(amount, "Số dư");
      if (!reconcile) next.opening = actual;
      else next.entries.push({ id: createId(), date: today(), kind: "adjustment",
        amount: actual - current, note: "Thực tế " + money(actual) });
    });
    if (reconcile) form.append(line("Theo sổ", current));
    form.append(field(reconcile ? "Số dư thực tế" : "Quỹ trước mọi giao dịch", amount));
  }
  function planning() {
    const month = today().slice(0, 7);
    const plan = planFor(book, month);
    const fund = panel("Số dư quỹ");
    fund.append(line("Ban đầu", book.opening), group(action("Đặt số dư", () => balance(false))));
    if (book.opening !== null) fund.append(action("Đối chiếu thực tế", () => balance(true)));
    const budget = panel("Ngân sách " + month);
    budget.append(line("Hạn mức tháng", plan.budget), line("Tiết kiệm", plan.savings));
    for (const l of plan.limits) budget.append(line(l.category, l.amount));
    budget.append(action("Chỉnh ngân sách", () => {
      const cap = moneyInput(plan.budget);
      const savings = optionalMoney(plan.savings || null);
      const limits = book.expense.map(category => [category,
        optionalMoney(plan.limits.find(l => l.category === category)?.amount)]);
      const form = editor("Ngân sách " + month, next => {
        next.plans[month] = { budget: readMoney(cap, "Ngân sách"),
          savings: savings.value ? readMoney(savings, "Tiết kiệm") : 0,
          limits: limits.filter(([, control]) => control.value).map(([category, control]) =>
            ({ category, amount: readMoney(control, category) })) };
      });
      form.append(field("Ngân sách tháng", cap), field("Tiền dành riêng tiết kiệm", savings),
        el("h3", "", "Hạn mức tùy chọn"));
      for (const [category, control] of limits) form.append(field(category, control));
    }));
    const categories = panel("Danh mục");
    for (const type of ["expense", "income"]) {
      const choices = select(book[type].map(c => [c, c]));
      const edit = previous => {
        const name = input("text", previous ?? "");
        name.maxLength = 80;
        name.required = true;
        const form = editor(previous ? "Sửa danh mục" : "Thêm danh mục", next => {
          const value = name.value.trim();
          if (next[type].some(c => c !== previous && c.toLowerCase() === value.toLowerCase())) {
            throw Error("Tên danh mục đã có");
          }
          if (!previous) return next[type].push(value);
          next[type][next[type].indexOf(previous)] = value;
          for (const row of next.entries) {
            if (row.kind === type && row.category === previous) row.category = value;
          }
          if (type === "expense") for (const plan of Object.values(next.plans)) {
            for (const limit of plan.limits) if (limit.category === previous) limit.category = value;
          }
        });
        form.append(field("Tên danh mục", name));
        if (previous) {
          form.append(el("p", "form-hint", "Tên mới cũng hiển thị trong lịch sử cá nhân và hạn mức."));
          const used = book.entries.some(e => e.kind === type && e.category === previous) ||
            (type === "expense" && Object.values(book.plans).some(p => p.limits.some(l => l.category === previous)));
          if (!used && book[type].length > 1) form.append(btn("Xóa danh mục", "btn-text", () => {
            if (confirm("Xóa danh mục " + previous + "?")) commit(next => {
              next[type] = next[type].filter(c => c !== previous);
            });
          }));
        }
      };
      categories.append(field(labels[type], choices), group(
        action(type === "expense" ? "Thêm nhóm chi" : "Thêm nhóm thu", () => edit()),
        action("Sửa tên", () => edit(choices.value))));
    }
    const bills = panel("Khoản cần thanh toán");
    bills.append(el("p", "form-hint", "Chỉ ghi chi khi thanh toán. Có thể liên kết khoản này khi sửa giao dịch."));
    for (const b of due(book, month)) {
      bills.append(line(b.name + " · " + b.period + (b.repeat ? " · Hàng tháng" : ""), b.amount));
      if (b.paid) bills.append(line(b.outstanding ? "Đã trả" : "Đã thanh toán", b.paid));
      if (b.outstanding) bills.append(line("Còn phải trả", b.outstanding));
      if (b.period !== month) continue;
      if (!b.paid || (b.repeat && !b.end)) bills.append(action(b.paid ? "Dừng từ tháng sau" : "Bỏ dự kiến", () => {
        if (!confirm("Dừng khoản dự kiến này?")) return;
        commit(next => {
          const item = next.bills.find(row => row.id === b.id);
          if (b.paid) item.end = nextMonth(month);
          else if (item.start === month) next.bills = next.bills.filter(row => row.id !== b.id);
          else item.end = month;
        });
      }));
    }
    bills.append(action("Thêm khoản dự kiến", () => {
      const amount = moneyInput(), name = input("text"), repeat = input("checkbox");
      name.maxLength = 80;
      const form = editor("Khoản dự kiến", next => next.bills.push({
        id: createId(), start: month, name: name.value.trim(), amount: readMoney(amount, "Số tiền"), repeat: repeat.checked
      }));
      form.append(field("Tên khoản", name), field("Cần dành lại", amount), field("Lặp hàng tháng", repeat));
    }));
    root.append(fund, budget, bills, categories);
  }
  return guard;
}
