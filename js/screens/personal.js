import { monthGrid } from "./month-grid.js";
import { dateValue, dateTimeField } from "./date-time.js";
import { renderFlow } from "./cashflow.js";
import { select, action, group, line, panel, scheduleWarning } from "./fund-fields.js";
import { icon, actionDock } from "../icons.js";
import { dayField, periodField } from "./finance.js";
import { reportPeriod, shiftDay } from "../services/report-period.js";
import { el, btn, input, field, checkField } from "./form-fields.js";
import { today, formatMoney as money, formatDate, createId } from "../utils.js";
import { moneyInput, readMoney } from "../money.js";
import { planState } from "../services/plans.js";
import { cashSource, markIncluded, defaults, protection, offset, carryEnabled, reconcile } from "../services/fund.js";
import { loadShop, loadPersonal, savePersonal, overlaps, firstEditable, reviseSchedule, overview, totals, planFor, due, billKey, paymentMonth, nextMonth, labels, signed } from "../services/personal.js";

function billLabel(b) {
  return b.name + " · " + b.period + " · Còn " + money(b.outstanding);
}

function optionalMoney(value) {
  const control = moneyInput(value);
  control.required = false;
  control.placeholder = "Không đặt";
  return control;
}

export function renderPersonal(main, exit, toast, sync, fromReports = false) {
  const root = el("section", "screen personal");
  main.replaceChildren(root);
  let saved, book, shop, source, fixed, dirty = false, saving = false;
  let flow = fromReports, walletScroll = 0;
  const flowView = {period:"month", date:today(), expanded:new Set()};
  let filterDay = true;
  let settings = false, day = today(), period = "month", returnScroll = 0;
  const expanded = new Set();
  const guard = () => !saving && (!dirty || confirm("Bỏ thay đổi chưa lưu?"));
  guard.dirty = () => dirty || saving;
  guard.ready = Promise.all([loadPersonal(), loadShop(), planState()]).then(([row, store, plan]) => {
    shop = store;
    source = cashSource(shop,plan.row?.value.fixed);
    fixed = plan.row?.value.fixed.filter(item => !item.kind && item.amount) ?? [];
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
      if (fromReports) header("Dòng tiền tổng thể",exit,1);
      else {
        root.replaceChildren();
        guard.depth = 1;
        sync();
        const tabs = el("div","profile-actions benefit-tabs wallet-tabs");
        for (const [value,title] of [[false,"Chi tiêu"],[true,"Dòng tiền"]]) {
          const tab = btn(title,"btn-secondary",()=>{
            if (flow===value) return;
            if (value) walletScroll=window.scrollY;
            else returnScroll=walletScroll;
            flow=value;
            show();
          });
          tab.setAttribute("aria-pressed",String(value===flow));
          tabs.append(tab);
        }
        root.append(tabs);
      }
      if (flow) {
        renderFlow(root,book,source,flowView,editor,commit,sharedBalance);
        if (!fromReports) {
          const summary=root.querySelector(".fund-hero");
          summary.append(action("Thiết lập ví",()=>show(true)));
          const state=protection(book,source);
          summary.append(line("Ngân sách tháng",state.budget),line("Ngân sách còn lại",state.remaining));
          const bills=obligations(state);
          if (bills) summary.after(bills);
        }
      } else historyView();
    }
    window.scrollTo(0, returnScroll);
    returnScroll = 0;
  }
  async function commit(change) {
    if (saving) return;
    saving = true;
    try {
      const next = structuredClone(book);
      if (change(next) === false) return;
      saved = await savePersonal(saved, next, shop);
      book = saved.value;
      guard.saved = true;
      dirty = saving = false;
      show();
      toast(flow ? "Đã lưu dòng tiền" : "Đã lưu sổ cá nhân");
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
    const state = protection(book, source);
    const known = state.flexible !== null;
    const hero = panel(!known ? "Ngân sách còn lại" : state.provisional ? "Linh hoạt · Tạm tính" : "Có thể chi linh hoạt");
    hero.classList.add("fund-hero");
    const tools = group(hero.firstChild);
    const info = btn("", "btn-text", () => {
      explanation.hidden = !explanation.hidden;
      info.setAttribute("aria-expanded", !explanation.hidden);
    });
    info.innerHTML = icon("info");
    info.setAttribute("aria-label", "Cách tính khả năng chi");
    info.setAttribute("aria-expanded", "false");
    const settingsButton = btn("", "btn-text", () => show(true));
    settingsButton.innerHTML = icon("sliders");
    settingsButton.setAttribute("aria-label", "Thiết lập ví");
    tools.classList.add("wallet-tools");
    tools.append(info, settingsButton);
    const explanation = el("div", "fund-explain");
    explanation.hidden = true;
    explanation.append(el("p", "", "Lấy số nhỏ hơn giữa quỹ sau khi giữ tiền và ngân sách sau các khoản bắt buộc, tối thiểu 0 đ."),
      line("Tiết kiệm giữ trong quỹ",state.savingsHeld), line("Quỹ sau khi giữ", state.free), line("Còn lại trong ngân sách", state.remaining),
      line("Cần trả trong ngân sách", state.committed), line("Hạn mức linh hoạt", state.limit),
      line("Chi thiết yếu", state.essential), line("Chi linh hoạt", state.discretionary),
      el("small", "", "Bình quân chia cho số ngày còn lại, gồm hôm nay. Tiết kiệm đã tách khỏi quỹ không bị trừ lại."));
    const status = {provisional:"",ok:"Trong kế hoạch",fast:"Chi nhanh hoặc gần hết ngân sách",
      danger:"Cần điều chỉnh",unknown:"Chưa xác định khả năng chi thực tế"};
    const message = el("span","fund-state " + state.status,status[state.status]);
    hero.append(tools, el("strong","",money(state.flexible ?? Math.max(0,state.remaining))),
      line(known ? "Bình quân mỗi ngày" : "Gợi ý/ngày theo ngân sách", state.daily), explanation);
    hero.querySelector(":scope > .fund-line").classList.add("daily-guide");
    if (message.textContent && state.status!=="ok") hero.append(message);
    if (state.provisional) hero.append(scheduleWarning());
    if (!known && state.status !== "unknown") hero.append(el("small","","Chưa xác định khả năng chi thực tế"));
    const usage = el("div","fund-line");
    usage.append(el("span","","Đã chi " + money(state.spent) + " / " + money(state.budget)),
      el("strong","", state.budget ? Math.round(100 * state.spent / state.budget) + "%" : "—"));
    const meter = el("progress");
    meter.max = state.budget || 1;
    meter.value = Math.min(state.spent, meter.max);
    meter.setAttribute("aria-label","Tiến độ ngân sách tháng này");
    explanation.append(usage,meter);

    if (state.budgetShortage) hero.append(el("span","fund-warning danger",
      "Ngân sách thiếu " + money(state.budgetShortage) + " cho khoản bắt buộc"));
    if (state.remaining < 0) hero.append(line("Vượt ngân sách",-state.remaining));
    for (const warning of state.categoryWarnings) {
      hero.append(el("small","fund-warning",warning));
    }
    if (day!==today()) hero.prepend(el("small","text-secondary","Hiện tại · "+formatDate(today())));
    if (!known) hero.append(el("small","text-secondary","Chưa có số dư chung"));
    if (state.shortage) hero.append(el("span","fund-state danger","Còn thiếu " + money(state.shortage)));
    const first = state.debts.filter(d=>d.held).map(d=>d.next.date).sort()[0];
    if (first) hero.append(el("small",first<today()?"fund-state danger":"fund-warning",
      (first<today()?"Nợ quá hạn từ ":"Kỳ nợ gần nhất · ")+formatDate(first)));
    const bills=obligations(state);
    if (bills) hero.append(bills);
    root.append(hero);
  }
  function obligations(state) {
    if (state.held.length) {
      const bills = el("details","wallet-obligations");
      const first=state.held[0];
      const deadline=first.deadline ? (first.deadline<today() ? "quá hạn " : "")+formatDate(first.deadline) : first.period;
      bills.append(el("summary","fund-warning",state.held.length+" khoản bắt buộc · "+deadline));
      const more = el("details");
      more.append(el("summary","", "Xem thêm " + (state.held.length - 2) + " khoản"));
      state.held.forEach((b,i) => {
        const when = b.deadline ? (b.deadline < today() ? "Quá hạn · " : "") + formatDate(b.deadline)
          : b.period + " · Chưa đặt ngày";
        const button = btn("", "btn-text pay-item", () => pay(b));
        button.append(line(b.name, b.outstanding), el("small","text-secondary", (b.shop ? "Cửa hàng" : "Cá nhân") + " · " + when));
        (i < 2 ? bills : more).append(button);
      });
      if (state.held.length > 2) bills.append(more);
      return bills;
    }
  }
  function pay(b) {
    if (b.shop) linkShop(b);
    else entry("expense",null,b);
  }
  function horizon() {
    const until = shiftDay(today(), book.fund?.days ?? 30).slice(0,7);
    return [until,nextMonth(today().slice(0,7))].sort().at(-1);
  }
  function entry(kind, old, payment) {
    const transfer = ["fromStore", "toStore"].includes(kind);
    const date = input("date", old?.date ?? (payment || transfer ? today() : day));
    date.required = true;
    date.max = today();
    const amount = moneyInput(old?.amount ?? payment?.outstanding);
    const category = transfer ? select(["fromStore", "toStore"].map(k => [k, labels[k]]), kind) :
      select(book[kind].map(c => [c, c]), old?.category);
    const note = input("text", old?.note ?? payment?.name ?? "");
    note.maxLength = 200;
    const bill = el("select");
    const link = field("Liên kết khoản dự kiến", bill);
    const essential = checkField("Chi thiết yếu", !!old?.essential);
    const anchor = book.fund?.checks.at(-1);
    const id = old?.id ?? createId();
    const cashKey = "personal:" + id;
    const settled = checkField("Đã tính trong số dư đối soát", !!anchor?.marked?.includes(cashKey));
    let choices = [];
    function bills(key) {
      settled.wrap.hidden = transfer || dateValue(date) !== anchor?.day ||
        !!anchor?.known?.includes(cashKey);
      bill.replaceChildren(new Option("Không liên kết", ""));
      choices = kind === "expense" && dateValue(date)
        ? due(book, horizon(), today(), old?.id).filter(b => !b.shop && b.outstanding &&
          (b.period <= dateValue(date).slice(0,7) || b.deadline && (b.key === key || b.deadline <= shiftDay(dateValue(date),book.fund?.days ?? 30))))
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
    function apply(next) {
      if (!settled.wrap.hidden && settled.control.checked !== !!anchor.marked?.includes(cashKey)) {
        markIncluded(next,cashKey,settled.control.checked);
      }
      const row = { id, date: dateValue(date), amount: readMoney(amount, "Số tiền"),
        kind: transfer ? category.value : kind, note: note.value.trim() };
      if (!transfer) row.category = category.value;
      if (kind === "expense" && essential.control.checked) row.essential = true;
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
    const original = protection(book,source);
    function forecast(next) {
      const current = protection(next,source);
      const cutoff = reportPeriod({type:"month",date:dateValue(date)}).actual?.end;
      if (!cutoff) throw Error("Kiểm tra ngày giao dịch");
      const period = cutoff === today() ? current : protection(next,source,cutoff);
      const alerts = [];
      if (kind === "expense") {
        const before = original;
        const prior = cutoff === today() ? before : protection(book,source,cutoff);
        if (period.remaining < Math.min(0,prior.remaining)) alerts.push("Vượt ngân sách " + money(-period.remaining));
        if (current.shortage > (before.shortage ?? 0)) alerts.push("Thiếu tiền cần giữ " + money(current.shortage));
        if (current.budgetShortage > before.budgetShortage)
          alerts.push("Ngân sách thiếu " + money(current.budgetShortage) + " cho khoản bắt buộc");
      }
      return {current,period,alerts};
    }
    const form = editor(transfer ? "Chuyển quỹ" : labels[kind], next => {
      apply(next);
      const {alerts} = forecast(next);
      if (alerts.length && !confirm(alerts.join(" · ") + ". Vẫn ghi chi?")) return false;
    });
    amount.classList.add("amount-input");
    form.classList.add("wallet-entry");
    const estimate = el("div", "entry-estimate");
    const message = new Text();
    warning.append(message);
    const results = (kind === "expense" ? ["Quỹ chung", "Ngân sách kỳ chi", original.provisional ? "Linh hoạt tạm tính" : "Linh hoạt hiện tại"] : ["Quỹ chung sau khi lưu"]).map(label => {
      const row = line(label,null);
      estimate.append(row);
      return row.lastChild.firstChild;
    });
    estimate.append(warning);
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
    if (kind === "expense") form.append(link,essential.wrap);
    if (!transfer && anchor) form.append(settled.wrap);
    if (transfer) form.append(el("p", "form-hint", "Chuyển nội bộ được ghi ở cả hai sổ và loại khỏi doanh thu, chi phí."));
    // Keep the field, live region and caret mounted throughout numeric input.
    function preview() {
      let values = [], notice = "";
      let danger = false;
      if (dateValue(date) && amount.value) {
        try {
          const next = { ...book };
          apply(next);
          const {current,period,alerts} = forecast(next);
          values = [current.actual,period.remaining,current.flexible];
          if (kind === "expense") {
            danger = !!alerts.length || !!current.budgetShortage;
            notice = alerts.join(" · ") || (current.budgetShortage ?
              "Ngân sách thiếu " + money(current.budgetShortage) + " cho khoản bắt buộc" : period.warnings.join(" • "));
            if (!notice && current.actual == null) notice = "Chưa xác định khả năng chi thực tế";
          }
        } catch (error) { notice = error.message; }
      }
      results.forEach((node,i) => {
        const text = values[i] == null ? "—" : money(values[i]);
        if (node.data !== text) node.data = text;
      });
      warning.classList.toggle("danger",danger);
      if (message.data !== notice) message.data = notice;
    }
    for (const control of [amount, category, bill, settled.control]) control.addEventListener("input", preview);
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
    function choose(value, filter = true) {
      day = value;
      filterDay = filter;
      show();
    }
    range.onchange = () => {
      period = range.value;
      choose(day);
    };
    date.onchange = () => {
      if (date.value && date.validity.valid) choose(date.value);
    };
    function inMonth(month) {
      const end = shiftDay(nextMonth(month)+"-01",-1);
      return [month+day.slice(7),end,today()].sort()[0];
    }
    date.min = "0002-01-01";
    const {selected, previous} = reportPeriod({type:period, date:day});
    const rows = book.entries.filter(e => e.date >= selected.start && e.date <= selected.end)
      .reverse().sort((a,b) => b.date.localeCompare(a.date));
    const controls = el("div", "rp-row rp-period wallet-period");
    range.name = "period";
    range.setAttribute("aria-label", "Kỳ giao dịch");
    function step(label, glyph, target) {
      const button = btn("", "btn-text", () => {
        const offset = target < day ? -7 : 7;
        const value = period === "month" ? inMonth(target.slice(0,7)) :
          period === "week" ? shiftDay(day,offset) : target;
        choose(value > today() ? today() : value, period !== "month");
      });
      button.setAttribute("aria-label", label);
      button.innerHTML = icon(glyph);
      button.disabled = !target || target > today() || target < "0002-01-01";
      return button;
    }
    const picker = periodField("", date);
    if (period==="month") {
      date.type="month";
      date.min="0002-01";
      date.max=today().slice(0,7);
      date.value=day.slice(0,7);
      date.onchange=()=>{
        if (!date.value || !date.validity.valid) return;
        choose(inMonth(date.value), false);
      };
    }
    date.setAttribute("aria-label", "Ngày trong kỳ");
    const display = picker.querySelector(".entry-day");
    if (period === "month") display.textContent = day.slice(0,7).split("-").reverse().join("/");
    if (period === "week") display.textContent = [selected.start,selected.end].map(d=>formatDate(d).slice(0,5)).join(" – ");
    controls.append(range, step("Kỳ trước", "back", previous?.start), picker,
      step("Kỳ sau", "next", shiftDay(selected.end, 1)));
    const report = el("div", "wallet-analysis");
    if (period !== "month") report.append(el("h3", "", period === "day" ?
      "Giao dịch " + formatDate(day) : "Tuần " + display.textContent));
    const spent = totals(rows, "expense");
    const sums = group(line("Thu", totals(rows, "income")), line("Chi", spent));
    sums.classList.add("fund-sums");
    if (day !== today()) sums.insertBefore(btn("Hôm nay","btn-text",()=>choose(today())),sums.lastChild);
    if (spent) {
      const amounts = new Map();
      for (const e of rows) if (e.kind === "expense") {
        amounts.set(e.category, (amounts.get(e.category) ?? 0) + e.amount);
      }
      const breakdown = el("details", "wallet-breakdown");
      breakdown.append(el("summary", "form-label", "Chi theo danh mục"));
      for (const [name, amount] of [...amounts].sort((a,b) => b[1] - a[1])) {
        const share = el("progress");
        share.max = spent;
        share.value = amount;
        share.setAttribute("aria-label", "Tỷ trọng " + name);
        breakdown.append(line(name, amount), share);
      }
      report.append(breakdown);
    }
    dashboard();
    const block=el("section","wallet-ledger");
    block.append(root.querySelector(".fund-hero"),controls,sums);
    root.append(block,actions());
    if (period==="month") {
      const daily = new Map();
      for (const row of rows) {
        if (!["expense","income"].includes(row.kind)) continue;
        const d=daily.get(row.date) ?? {income:0,expense:0,records:[]};
        d[row.kind]+=row.amount;
        d.records.push(row);
        daily.set(row.date,d);
      }
      const grid=monthGrid(day.slice(0,7),filterDay ? day : null,today(),daily);
      for (const cell of grid.querySelectorAll("[data-date]")) {
        const value=cell.dataset.date;
        delete cell.dataset.date;
        cell.disabled=value>today();
        cell.onclick=()=>{
          returnScroll=window.scrollY;
          choose(value);
        };
      }
      block.append(grid);
      const view = el("div","fund-actions wallet-scope");
      view.append(el("strong","",filterDay ? formatDate(day) : "Cả tháng " + display.textContent));
      if (filterDay) view.append(btn("Xem cả tháng","btn-secondary",()=>choose(day,false)));
      root.append(view);
    }
    const visible = period==="month" && filterDay ? rows.filter(row=>row.date===day) : rows;
    if (!visible.length) root.append(el("p", "text-secondary",
      period==="month" && filterDay ? "Chưa có giao dịch ngày này" : "Chưa có giao dịch trong kỳ"));
    let current, section;
    for (const e of visible) {
      if (current !== e.date) {
        current = e.date;
        section = period==="month" && filterDay ? el("div","card") : panel(formatDate(current));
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
    if (report.childElementCount) root.append(report);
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
  function sharedBalance() {
    const amount = moneyInput();
    const actual = protection(book,source).actual;
    const form = editor("Đối soát quỹ chung", next => {
      const value = readMoney(amount,"Số dư chung");
      reconcile(next,source,value);
    });
    if (actual !== null) form.append(line("Theo sổ",actual));
    form.append(field("Số dư chung thực tế hiện tại",amount),
      el("p","form-hint","Nhập tổng tiền đang theo dõi. Giao dịch đã ghi hoặc có ngày trước hôm nay không tính lại. Nếu nhập bù cùng ngày, đánh dấu khoản đã tính khi ghi vào Ví hoặc trong Quỹ chung và đối soát."));
  }
  function protectionSettings() {
    const config = book.fund ?? defaults();
    const days = input("number",config.days);
    days.min = 0;
    days.max = 365;
    days.required = true;
    const reserve = moneyInput(config.reserve);
    const form = editor("Tiền cần bảo vệ",next => {
      next.fund ??= defaults();
      next.fund.days = days.valueAsNumber;
      next.fund.reserve = readMoney(reserve,"Dự phòng");
    });
    form.append(field("Số ngày bảo vệ (0–365)",days),field("Dự phòng vận hành tối thiểu",reserve),
      el("small","text-secondary","Chỉ nhập khoản còn nằm trong quỹ chung, ngoài hóa đơn đã lên lịch. Không nhập lại tiền đã tách riêng."));
  }
  function carrySettings(month) {
    const following = nextMonth(month);
    const enabled = checkField("Trừ phần vượt từ tháng sau",carryEnabled(book,month));
    const automatic = checkField("Tự tính theo tháng trước",book.fund?.offsets[month] == null);
    const adjustment = moneyInput(offset(book,month));
    const preview = line("Dự kiến giảm tháng " + following,0);
    const update = () => {
      adjustment.disabled = automatic.control.checked;
      const carry = {...book.fund?.carry,[month]:enabled.control.checked};
      preview.lastChild.textContent = money(offset({...book,fund:{...book.fund,carry}},following));
    };
    enabled.control.onchange = automatic.control.onchange = update;
    update();
    const form = editor("Bù trừ ngân sách",next => {
      next.fund ??= defaults();
      next.fund.carry[month] = enabled.control.checked;
      if (automatic.control.checked) delete next.fund.offsets[month];
      else next.fund.offsets[month] = readMoney(adjustment,"Điều chỉnh");
    });
    form.append(enabled.wrap,el("small","text-secondary","Chỉ trừ một lần phần chi vượt ngân sách gốc. Không tạo giao dịch hoặc công nợ."),
      el("h3","","Điều chỉnh tháng " + month),automatic.wrap,field("Số tiền giảm (0 để hủy)",adjustment),
      preview);
  }
  function linkShop(b) {
    const linked = new Set((book.links ?? []).map(l => l.expense));
    const options = shop.expenses.filter(e => !linked.has(e.id) && e.businessDate <= today())
      .sort((a,b) => b.businessDate.localeCompare(a.businessDate))
      .map(e => [e.id,formatDate(e.businessDate) + " · " + money(e.amount) + " · " + e.categoryNameSnapshot + " " + (e.note ?? "")]);
    const choice = select([["","Chọn khoản đã chi"],...options]);
    choice.required = true;
    const form = editor("Liên kết chi cửa hàng", next => {
      (next.links ??= []).push({expense:choice.value,bill:b.id,period:b.period});
    });
    form.append(el("strong","",billLabel(b)),field("Giao dịch cửa hàng",choice),
      el("small","text-secondary","Ghi chi tại Thu chi cửa hàng trước, rồi chọn giao dịch tại đây. Mỗi giao dịch chỉ liên kết một kỳ. Không trừ tiền lần nữa."));
  }
  function schedule(existing, item) {
    const name = input("text", existing?.name ?? item?.label ?? "");
    name.maxLength = 80;
    name.required = true;
    const amount = moneyInput(existing?.amount ?? item?.amount);
    const date = input("date",existing?.deadline ?? "");
    date.required = true;
    const side = select([["personal","Cá nhân"],["shop","Cửa hàng"]], existing?.shop || item ? "shop" : "personal");
    const required = checkField("Bắt buộc",existing?.required !== false);
    const repeat = checkField("Lặp hàng tháng",existing?.repeat ?? !!item);
    const included = checkField("Tính vào ngân sách cá nhân",existing?.inBudget !== false);
    const update = () => { included.wrap.hidden = side.value === "shop"; };
    side.onchange = update;
    update();
    side.disabled = !!existing || !!item;
    const recurring = existing?.repeat;
    const effective = input("month");
    const dueDay = input("number",existing?.day ?? "");
    if (recurring) {
      effective.min = effective.value = firstEditable(book,existing,today().slice(0,7));
      if (existing.end) effective.max = shiftDay(existing.end + "-01",-1).slice(0,7);
      dueDay.min = 1;
      dueDay.max = 31;
      effective.required = dueDay.required = true;
    }
    if (existing) {
      repeat.control.disabled = true;
      date.min = existing.period + "-01";
      date.max = shiftDay(nextMonth(existing.period) + "-01",-1);
    }
    const form = editor(existing ? "Sửa lịch thanh toán" : "Khoản dự kiến", next => {
      const data = {name:name.value.trim(),amount:readMoney(amount,"Số tiền"),day:recurring ? dueDay.valueAsNumber : Number(dateValue(date).slice(-2)),
        shop:side.value === "shop",required:required.control.checked,inBudget:included.control.checked};
      if (recurring) return reviseSchedule(next,existing.id,effective.value,data);
      const target = existing ? next.bills.find(b => b.id === existing.id) :
        {id:createId(),start:dateValue(date).slice(0,7),repeat:repeat.control.checked,...(item ? {source:item.id} : {})};
      Object.assign(target,data);
      if (next.bills.some(b => overlaps(b,target))) throw Error("Khoản này đã có lịch. Hãy sửa lịch hiện tại.");
      if (!existing) next.bills.push(target);
    });
    form.append(field("Tên khoản",name),field("Cần dành lại",amount),
      ...(recurring ? [field("Áp dụng từ tháng",effective),field("Ngày đến hạn trong tháng",dueDay)] : [dateTimeField("Ngày đến hạn",date)]),
      field("Sổ thu chi",side),required.wrap,included.wrap,repeat.wrap,
      el("small","text-secondary","Tháng ngắn dùng ngày cuối tháng. Thay đổi lịch lặp chỉ áp dụng từ kỳ hiệu lực, sau các kỳ đã liên kết. Không tự ghi chi."));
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
    const fund = fold("Thiết lập và đối soát số dư cá nhân", summary.balance === null ? "Chưa thiết lập" : money(summary.balance));
    fund.append(line("Ban đầu", book.opening), group(action("Đặt số dư", () => balance(false))));
    if (book.opening !== null) fund.append(action("Đối chiếu thực tế", () => balance(true)));
    const transfer = btn("Chuyển quỹ", "btn-text fund-fromStore", () => entry("fromStore"));
    transfer.insertAdjacentHTML("afterbegin", icon("transfer"));
    const budget = fold("Ngân sách tháng", money(plan.budget));
    const savingsGoal = fold("Mục tiêu tiết kiệm", money(plan.savings));
    const categories = fold("Danh mục và hạn mức", book.expense.length + " nhóm chi · " + book.income.length + " nhóm thu");
    budget.append(line("Tháng " + month.slice(5), plan.budget));
    savingsGoal.append(line(plan.savingsInFund ? "Giữ trong quỹ chung" : "Đã tách khỏi quỹ", plan.savings));
    for (const l of plan.limits) categories.append(line(l.category, l.amount));
    function editPlan() {
      const cap = moneyInput(plan.budget);
      const savings = optionalMoney(plan.savings || null);
      const retained = checkField("Tiết kiệm còn trong quỹ chung", !!plan.savingsInFund);
      const limits = book.expense.map(category => [category,
        optionalMoney(plan.limits.find(l => l.category === category)?.amount)]);
      const form = editor("Ngân sách " + month, next => {
        next.plans[month] = { budget: readMoney(cap, "Ngân sách"),
          savingsInFund: retained.control.checked,
          savings: savings.value ? readMoney(savings, "Tiết kiệm") : 0,
          limits: limits.filter(([, control]) => control.value).map(([category, control]) =>
            ({ category, amount: readMoney(control, category) })) };
      });
      form.append(field("Ngân sách tháng", cap), field("Tiền dành riêng tiết kiệm", savings), retained.wrap,
        el("small","text-secondary","Bỏ chọn nếu đã tách tiền. Không nhập lại khoản này vào dự phòng hoặc hóa đơn."),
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
    const state = protection(book,source);
    const shared = fold("Quỹ chung và đối soát",state.actual == null ? "Chưa thiết lập" : money(state.actual));
    shared.append(action("Đối soát quỹ chung",sharedBalance));
    const anchor = book.fund?.checks.at(-1);
    if (anchor) {
      const known = new Set(anchor.known);
      const candidates = (source.records.get(anchor.day) ?? []).filter(row => row.value && !known.has(row.key));
      if (candidates.length) shared.append(action("Khoản cửa hàng nhập bù", () => {
        const flags = candidates.map(row => checkField(row.label + " · " + money(row.value) +
          " · " + row.key.slice(-6), !!anchor.marked?.includes(row.key)));
        const form = editor("Khoản đã đối soát", next => {
          candidates.forEach((row,i) => markIncluded(next,row.key,flags[i].control.checked));
        });
        form.append(el("p","form-hint","Chỉ chọn các khoản ngày " + formatDate(anchor.day) +
          " đã có trong số dư lúc đối soát. Sổ cửa hàng giữ nguyên."), ...flags.map(f => f.wrap));
      }));
    }
    for (const check of [...(book.fund?.checks ?? [])].reverse()) {
      shared.append(line(new Date(check.at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}),check.actual));
      if (check.difference != null) shared.append(line("Chênh lệch riêng",check.difference));
    }
    const safety = fold("Dự phòng vận hành",money(state.reserve) + " · " + (book.fund?.days ?? 30) + " ngày");
    safety.append(action("Sửa mức bảo vệ",protectionSettings));
    const carry = fold("Bù trừ ngân sách", "Giảm tháng này " + money(offset(book,month)));
    carry.append(action("Chỉnh bù trừ",() => carrySettings(month)));
    const bills = fold("Khoản cần thanh toán", "Cần giữ " + money(state.protectedAmount - state.reserve - state.savingsHeld));
    bills.append(action("Thêm khoản dự kiến", () => schedule()),
      el("small","text-secondary","Khoản cũ chưa có ngày vẫn được giữ từ tháng đến hạn. Chọn một khoản vận hành để tạo lịch một lần."));
    for (const item of fixed) {
      if (!book.bills.some(b => b.source === item.id && (!b.end || b.end > month))) {
        bills.append(action("Đặt hạn · " + item.label, () => schedule(null,item)));
      }
    }
    const until = state.through.slice(0,7);
    const occurrences = due(book,until,today(),null,shop.expenses,true);
    for (const future of book.bills.filter(b => b.start > until)) {
      occurrences.push(...due({...book,bills:[future]},future.start,today(),null,shop.expenses,true));
    }
    const shown = new Set();
    for (const b of occurrences.sort((a,b) => a.period.localeCompare(b.period))) {
      if (b.period < month && !b.outstanding) continue;
      const label = (b.shop ? "Cửa hàng" : "Cá nhân") + " · " + (b.deadline ? formatDate(b.deadline) : b.period) +
        (b.repeat ? " · Hàng tháng" : "") + (b.required === false ? " · Tùy chọn" : "");
      bills.append(el("small","text-secondary",label),line(b.name,b.amount));
      if (b.paid) bills.append(line(b.outstanding ? "Đã trả" : "Đã thanh toán",b.paid));
      if (b.outstanding) bills.append(action("Thanh toán " + billLabel(b), () => pay(b)));
      if (shown.has(b.id)) continue;
      shown.add(b.id);
      if (!b.repeat || !b.end || firstEditable(book,b,month) < b.end)
        bills.append(action("Sửa lịch · " + b.name, () => schedule(b)));
      const linked = book.entries.some(e => e.bill === b.id) || book.links?.some(l => l.bill === b.id);
      const preserve = linked || (b.repeat && b.start < month);
      if (!preserve || (b.repeat && !b.end)) bills.append(action(preserve ? "Dừng từ tháng sau" : "Bỏ dự kiến", () => {
        if (!confirm("Dừng khoản dự kiến này?")) return;
        commit(next => {
          const item = next.bills.find(row => row.id === b.id);
          if (!preserve) next.bills = next.bills.filter(row => row.id !== b.id);
          else item.end = nextMonth([month,item.start,...next.entries.filter(e=>e.bill===b.id).map(paymentMonth),
            ...(next.links ?? []).filter(l=>l.bill===b.id).map(l=>l.period)].sort().at(-1));
        });
      }));
    }
    for (const l of book.links ?? []) {
      const e = shop.expenses.find(e => e.id === l.expense);
      const bill = book.bills.find(b => b.id === l.bill);
      bills.append(action("Gỡ liên kết · " + bill.name + " · " + l.period + " · " + (e ? money(e.amount) : "Đã xóa"),() => {
        if (confirm("Gỡ liên kết và giữ nguyên giao dịch cửa hàng?"))
          commit(next => { next.links = next.links.filter(x => x.expense !== l.expense); });
      }));
    }
    const list = el("div", "card wallet-settings");
    list.append(budget,shared,bills,safety,categories,savingsGoal,carry,fund,transfer);
    root.append(list);
  }
  return guard;
}
