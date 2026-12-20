import { icon, actionDock } from "../icons.js";
import { dayField } from "./finance.js";
import { reportPeriod, shiftDay } from "../services/report-period.js";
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

export function renderPersonal(main, exit, toast, sync) {
  const root = el("section", "screen personal");
  main.replaceChildren(root);
  let saved, book, dirty = false, saving = false;
  let settings = false, day = today(), period = "month", returnScroll = 0;
  const expanded = new Set();
  const guard = () => !saving && (!dirty || confirm("Bỏ thay đổi chưa lưu?"));
  guard.dirty = () => dirty || saving;
  guard.ready = loadPersonal().then(row => {
    saved = row;
    book = row.value;
    if (root.isConnected) show();
  }).catch(error => {
    root.append(el("p", "card", error.message), action("Quay lại", exit));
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
  function show(configure = settings) {
    if (!guard()) return;
    dirty = false;
    settings = configure;
    if (settings) {
      header("Thiết lập ví · " + formatDate(today()).slice(3), () => show(false), 2);
      planning();
    } else {
      root.replaceChildren();
      guard.depth = 1;
      sync();
      historyView();
    }
    window.scrollTo(0, returnScroll);
    returnScroll = 0;
  }
  async function commit(change) {
    if (saving) return;
    saving = true;
    try {
      const next = structuredClone(book);
      change(next);
      saved = await savePersonal(saved, next);
      book = saved.value;
      guard.saved = true;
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
    returnScroll = window.scrollY;
    header(title, () => show(), settings ? 3 : 2);
    const form = el("form", "card");
    form.oninput = form.onchange = () => { dirty = true; };
    form.onsubmit = e => { e.preventDefault(); commit(change); };
    const save = btn("Lưu", "btn-primary btn-block");
    save.type = "submit";
    save.setAttribute("form", "personal-editor");
    form.id = "personal-editor";
    root.append(form, actionDock(save));
    window.scrollTo(0, 0);
    return form;
  }
  function actions() {
    const dock = actionDock(...["income", "expense"].map(kind => {
      const button = btn(labels[kind], "fund-" + kind, () => entry(kind));
      button.insertAdjacentHTML("afterbegin", icon(kind));
      return button;
    }));
    dock.classList.add("wallet-actions");
    return dock;
  }
  function dashboard() {
    // The period filter scopes transactions. Budget and reserves always cover the month.
    const month = day.slice(0, 7);
    const current = month === today().slice(0, 7);
    const cutoff = reportPeriod({ type:"month", date:day }).actual.end;
    const summary = overview(book, cutoff);
    const plan = planFor(book, month);
    const hero = panel(current ? "Còn được phép chi" : "Cuối tháng " + formatDate(cutoff).slice(3));
    hero.classList.add("fund-hero");
    if (current) {
      hero.append(el("strong", "", summary.available == null ? "Chưa có số dư" : money(summary.available)));
      if (summary.daily !== null) hero.append(line("Mỗi ngày đến hết tháng", summary.daily));
    }
    const transfer = btn("Chuyển quỹ", "btn-text fund-fromStore", () => entry("fromStore"));
    transfer.insertAdjacentHTML("afterbegin", icon("transfer"));
    const balanceRow = line(current ? "Số dư cá nhân" : "Số dư cuối tháng", summary.balance);
    balanceRow.classList.add("wallet-balance");
    const balanceActions = group(transfer);
    if (current && summary.balance === null) balanceActions.prepend(action("Thiết lập số dư", () => balance(false)));
    hero.append(balanceRow, balanceActions);
    const details = panel("Ngân sách tháng " + formatDate(cutoff).slice(3));
    const meter = el("progress");
    meter.max = plan.budget;
    meter.value = Math.min(plan.budget, summary.spent);
    meter.setAttribute("aria-label", "Tiến độ chi tiêu tháng");
    details.append(line("Đã chi · " + Math.round(100 * summary.spent / plan.budget) + "%", summary.spent),
      meter, line("Ngân sách", plan.budget), line("Hạn mức còn lại", summary.remaining));
    if (summary.reserved) details.append(line("Cần thanh toán", summary.reserved));
    if (plan.savings) details.append(line("Dành tiết kiệm", plan.savings));
    root.append(hero, details);
    for (const warning of summary.warnings) root.append(el("strong", "fund-warning", warning));
    if (current) for (const b of summary.pending) root.append(action("Thanh toán " + billLabel(b),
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
    const link = field("Liên kết khoản dự kiến", bill);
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
      link.hidden = !choices.length && !old?.bill && !key;
    }
    bills(old?.bill ? billKey(old.bill, paymentMonth(old)) : payment?.key);
    date.onchange = () => { bills(bill.value); preview(); };
    const warning = el("p", "entry-warning");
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
    amount.classList.add("amount-input");
    form.classList.add("wallet-entry");
    const estimate = el("div", "entry-estimate");
    const result = new Text();
    const message = new Text();
    const value = el("strong");
    value.append(result);
    warning.append(message);
    estimate.append(el("span", "text-secondary", "Còn được chi sau khi lưu"), value, warning);
    if (kind === "expense") estimate.classList.add("with-limits");
    form.append(field("Số tiền", amount), estimate,
      field(transfer ? "Hướng chuyển" : "Danh mục", category));
    if (!transfer) {
      const counts = new Map();
      for (const e of book.entries) if (e.kind === kind) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
      const frequent = [...counts].sort((a,b) => b[1] - a[1]).slice(0, 3);
      if (frequent.length) {
        const quick = el("div", "fund-quick");
        for (const [name] of frequent) quick.append(btn(name, "btn-secondary", () => {
          category.value = name;
          category.dispatchEvent(new Event("input", { bubbles:true }));
        }));
        form.append(quick);
      }
    }
    form.append(field("Ghi chú (tùy chọn)", note), dayField("Ngày giao dịch", date));
    if (kind === "expense") form.append(link);
    if (transfer) form.append(el("p", "form-hint", "Chuyển nội bộ được ghi ở cả hai sổ và loại khỏi doanh thu, chi phí."));
    // Keep the field, live region and caret mounted throughout numeric input.
    function preview() {
      let available = "—";
      let notice = "";
      if (date.value && amount.value) {
        try {
          const next = { ...book };
          apply(next);
          const stats = overview(next);
          available = stats.available == null ? "Chưa thiết lập số dư cá nhân" : money(stats.available);
          if (kind === "expense") {
            const periodEnd = reportPeriod({type:"month", date:date.value}).actual?.end;
            const period = periodEnd && periodEnd !== today() ? overview(next, periodEnd) : stats;
            notice = period.warnings.join(" • ");
            if (stats.available === 0) notice += (notice ? " · " : "") + "Không còn tiền chi linh hoạt";
          }
        } catch (error) { notice = error.message; }
      }
      if (result.data !== available) result.data = available;
      if (message.data !== notice) message.data = notice;
    }
    for (const control of [amount, category, bill]) control.addEventListener("input", preview);
    preview();
    amount.focus({preventScroll:true});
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
    date.min = "0002-01-01";
    const {selected, previous} = reportPeriod({type:period, date:day});
    const rows = book.entries.filter(e => e.date >= selected.start && e.date <= selected.end)
      .reverse().sort((a,b) => b.date.localeCompare(a.date));
    const controls = el("div", "rp-row rp-period wallet-period");
    range.name = "period";
    range.setAttribute("aria-label", "Kỳ giao dịch");
    function step(label, glyph, target) {
      const button = btn("", "btn-text", () => { day = target; show(); });
      button.setAttribute("aria-label", label);
      button.innerHTML = icon(glyph);
      button.disabled = !target || target > today() || target < date.min;
      return button;
    }
    const picker = dayField("", date);
    date.setAttribute("aria-label", "Ngày trong kỳ");
    const display = picker.querySelector(".entry-day");
    if (period === "month") display.textContent = day.slice(0,7).split("-").reverse().join("/");
    if (period === "week") display.textContent = [selected.start,selected.end].map(d=>formatDate(d).slice(0,5)).join(" – ");
    controls.append(range, step("Kỳ trước", "back", previous?.start), picker,
      step("Kỳ sau", "next", shiftDay(selected.end, 1)));
    const report = el("div", "card");
    if (period !== "month") report.append(el("h3", "", period === "day" ?
      "Giao dịch " + formatDate(day) : "Tuần " + display.textContent));
    const sums = group(line("Thu", totals(rows, "income")), line("Chi", totals(rows, "expense")));
    sums.classList.add("fund-sums");
    report.append(sums);
    const byCategory = el("details", "wallet-breakdown");
    byCategory.append(el("summary", "", "Chi theo danh mục"));
    for (const c of book.expense) {
      const spent = totals(rows.filter(e => e.category === c), "expense");
      if (spent) byCategory.append(line(c, spent));
    }
    if (byCategory.childElementCount > 1) report.append(byCategory);
    const configure = btn("", "btn-text", () => show(true));
    configure.setAttribute("aria-label", "Thiết lập ví");
    configure.innerHTML = icon("sliders");
    controls.append(configure);
    root.append(controls);
    dashboard();
    root.append(report, actions());
    if (!rows.length) root.append(el("p", "text-secondary", "Chưa có giao dịch trong kỳ"));
    let current, section;
    for (const e of rows) {
      if (current !== e.date) {
        current = e.date;
        section = panel(formatDate(current));
        section.classList.add("fund-day");
        root.append(section);
      }
      const item = el("div", "fund-record fund-" + e.kind);
      const description = el("div");
      description.append(el("strong", "", e.category ?? labels[e.kind]));
      if (e.note) description.append(el("small", "text-secondary", e.note));
      item.append(description, el("strong", "", money(signed(e))));
      if (e.kind !== "adjustment") {
        const edit = btn("", "btn-text", () => entry(e.kind, e));
        edit.innerHTML = icon("edit");
        edit.setAttribute("aria-label", "Sửa hoặc xóa");
        item.append(edit);
      }
      section.append(item);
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
    const summary = overview(book);
    function fold(title, value) {
      const block = el("details", "fund-fold");
      const heading = el("summary", "", title);
      heading.append(el("small", "text-secondary", value));
      block.append(heading);
      block.open = expanded.has(title);
      block.ontoggle = () => {
        if (block.isConnected) block.open ? expanded.add(title) : expanded.delete(title);
      };
      return block;
    }
    const fund = fold("Thiết lập và đối soát số dư", summary.balance === null ? "Chưa thiết lập" : money(summary.balance));
    fund.append(line("Ban đầu", book.opening), group(action("Đặt số dư", () => balance(false))));
    if (book.opening !== null) fund.append(action("Đối chiếu thực tế", () => balance(true)));
    const budget = fold("Ngân sách tháng", money(plan.budget));
    const savingsGoal = fold("Mục tiêu tiết kiệm", money(plan.savings));
    const categories = fold("Danh mục và hạn mức", book.expense.length + " nhóm chi · " + book.income.length + " nhóm thu");
    budget.append(line("Tháng " + month.slice(5), plan.budget));
    savingsGoal.append(line("Dành riêng", plan.savings));
    for (const l of plan.limits) categories.append(line(l.category, l.amount));
    function editPlan() {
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
    }
    budget.append(action("Chỉnh ngân sách", editPlan));
    savingsGoal.append(action("Chỉnh tiết kiệm", editPlan));
    categories.append(action("Chỉnh hạn mức", editPlan));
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
    const bills = fold("Khoản cần thanh toán", money(summary.reserved));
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
    const list = el("div", "card wallet-settings");
    list.append(budget, bills, categories, savingsGoal, fund);
    root.append(list);
  }
  return guard;
}
