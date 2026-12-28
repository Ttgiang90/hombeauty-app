import { dateValue } from "./date-time.js";
import { today, createId, formatDate, formatMoney as money } from "../utils.js";
import { moneyInput, readMoney } from "../money.js";
import { protection, markIncluded } from "../services/fund.js";
import { breakdown, flowNames, validateFlows } from "../services/cashflow.js";
import { el, btn, input, field, checkField } from "./form-fields.js";
import { action, group, line, panel, select, scheduleWarning } from "./fund-fields.js";
import { dayField, periodField } from "./finance.js";

const tierNames = ["Vận hành và dự phòng","Sinh hoạt bắt buộc","Trả nợ đến hạn"];

function impact(before, after) {
  if (after.shortage == null) return "";
  const affected = tierNames.filter((_,i) => after.gaps[i] > before.gaps[i]);
  const savingsGap = s => Math.max(0,s.savingsHeld - Math.max(0,s.actual));
  if (savingsGap(after) > savingsGap(before)) affected.push("Tiết kiệm");
  // Paying a reserved debt can move a shortfall into operating funds.
  if (!affected.length && after.shortage <= (before.shortage ?? 0)) return "";
  if (after.actual < 0) affected.push("Quỹ chung âm");
  return "Thiếu " + money(after.shortage) + " · " + affected.join(", ");
}

const hint = text => el("small","text-secondary",text);
const warning = text => el("small","fund-warning",text);
const optional = value => {
  const control = moneyInput(value || null);
  control.required = false;
  control.placeholder = "0";
  return control;
};
const read = control => control.value ? readMoney(control,"Số tiền") : 0;

export function renderFlow(root, book, source, view, editor, commit, sharedBalance) {
  const day = today();
  const state = protection(book,source,day);
  const {actual, protectedAmount, free, shortage, debts} = state;
  const anchor = book.fund?.checks.at(-1);
  const hero = panel((shortage ? "Còn thiếu" : "Tiền linh hoạt tổng thể") + (state.provisional ? " · Tạm tính" : ""));
  hero.classList.add("fund-hero");
  hero.append(el("strong",shortage ? "danger" : "",free == null ? "Chưa xác định" : money(Math.abs(free))),
    line("Tổng tiền theo sổ",actual),line("Cần giữ đến " + formatDate(state.through),protectedAmount));
  if (state.provisional) hero.append(scheduleWarning());
  hero.append(action(actual == null ? "Thiết lập quỹ chung" : "Đối soát nhanh",sharedBalance));
  root.append(hero,group(action("Thu khác",() => entry("otherIn")),action("Chi khác",() => entry("otherOut"))));

  function fold(title,key) {
    const details = el("details","fund-fold");
    details.append(el("summary","",title));
    details.open = view.expanded.has(key);
    details.ontoggle = () => {
      if (!details.isConnected) return;
      if (details.open) view.expanded.add(key);
      else view.expanded.delete(key);
    };
    return details;
  }

  const layers = fold("Chi tiết tiền cần giữ","layers");
  tierNames.forEach((label,i) => {
    layers.append(line(label,state.tiers[i]));
    if (state.gaps[i]) layers.append(el("small","danger","Thiếu " + money(state.gaps[i])));
    if (i === 2) {
      for (const d of debts) if (d.held) layers.append(line(d.debt.name,d.held));
    } else {
      for (const b of state.held) if (!!b.shop === (i === 0))
        layers.append(line(b.name + " · " + (b.deadline ? formatDate(b.deadline) : b.period),b.outstanding));
      if (!i && state.reserve) layers.append(line("Dự phòng vận hành",state.reserve));
    }
  });
  if (state.savingsHeld) layers.append(line("Tiết kiệm trong quỹ",state.savingsHeld));
  layers.append(el("hr"),line("Ngân sách cá nhân",state.budget),line("Đã chi thiết yếu",state.essential),
    line("Đã chi linh hoạt",state.discretionary),line("Hạn mức linh hoạt",state.limit),
    line(state.provisional ? "Chi cá nhân tạm tính" : "Có thể chi cá nhân",state.flexible));
  const checks = fold("Lịch sử đối soát","checks");
  for (const check of [...(book.fund?.checks ?? [])].reverse()) {
    checks.append(line(new Date(check.at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}),check.actual));
    if (check.difference != null) checks.append(line("Chênh lệch riêng",check.difference));
  }
  if (!anchor) checks.append(hint("Chưa đối soát quỹ chung."));
  const summary = el("div","card");
  summary.append(layers,checks);
  root.append(summary);

  const ledger = panel("Sổ nợ");
  ledger.append(action("Thêm khoản nợ",() => debtForm()));
  debts.sort((a,b) => (a.next?.date ?? "~").localeCompare(b.next?.date ?? "~"));
  for (const d of debts) {
    const debt = d.debt;
    const block = el("div","debt-item");
    block.append(line(debt.name,d.balance),el("small",d.status === "Quá hạn" ? "danger" : "text-secondary",
      d.status + (d.next ? " · " + formatDate(d.next.date) + " · " + money(d.next.outstanding) : "")));
    block.append(hint(debt.flexible ? "Trả linh hoạt" : debt.schedule.length ? "Có kỳ hạn" : "Chưa xác định kỳ hạn"),
      line("Phải trả đến "+formatDate(state.through),d.held));
    if (debt.target && debt.targetMonth===day.slice(0,7)) block.append(line("Dự định trả tháng này",debt.target));
    if (d.unscheduled) block.append(warning("Chưa lên lịch cho " + money(d.unscheduled)));
    const detail = fold("Lịch và lịch sử trả nợ","debt:"+debt.id);
    detail.append(line((debt.received ? "Vay thực nhận" : "Dư nợ đầu") + " · " + formatDate(debt.date),debt.amount));
    detail.append(line("Đã trả gốc",debt.amount-d.balance),line("Đã trả lãi/phí",d.payments.reduce((n,p)=>n+p.fee,0)));
    if (debt.note) detail.append(hint(debt.note));
    for (const item of d.schedule) detail.append(line(formatDate(item.date) + (item.outstanding ? " · Còn" : " · Đã trả"),
      item.outstanding || item.amount + item.fee));
    detail.append(action("Sửa khoản nợ và lịch",() => debtForm(d)));
    for (const e of d.payments.slice().sort(latest)) detail.append(record(e,d));
    if (!d.payments.length) detail.append(remove("debts",debt));
    block.append(detail);
    if (d.balance || d.next) block.append(action("Trả nợ",() => entry("payment",d),true));
    ledger.append(block);
  }
  root.append(ledger);

  const history = fold("Biến động theo ngày hoặc tháng","period");
  const activity = el("div","card");
  activity.append(history);
  const period = select([["month","Tháng"],["day","Ngày"]],view.period);
  period.setAttribute("aria-label","Kỳ dòng tiền");
  const date = input("date",view.date);
  date.max = day;
  const result = el("div","flow-totals");
  function refresh() {
    if (!date.value || !date.validity.valid) return;
    view.period = period.value;
    view.date = date.value;
    const key = view.date.slice(0,view.period === "day" ? 10 : 7);
    const totals = breakdown(book,source,key);
    result.replaceChildren(hint(view.period === "day" ? formatDate(key) : "Cả tháng " + key.slice(5) + "/" + key.slice(0,4)));
    for (const [kind,label] of Object.entries(flowNames)) {
      result.append(line(label,totals[kind]));
      if (kind==="storeIn") {
        let collected=0;
        for (const [date,rows] of source.records) if (date.startsWith(key))
          for (const row of rows) if (row.type==="collection") collected+=row.value;
        if (collected) result.append(line("Trong đó thu nợ",collected));
      }
    }
    for (const e of (book.flows ?? []).filter(e => !e.debt && e.date.startsWith(key)).sort(latest))
      result.append(record(e));
  }
  period.onchange = date.onchange = refresh;
  history.append(group(period,periodField("Ngày xem",date)),result);
  refresh();
  root.append(activity);

  function latest(a,b) { return b.date.localeCompare(a.date); }
  function record(e,d) {
    const title = formatDate(e.date) + " · " + flowNames[e.kind] + " · " + money(e.amount + (e.fee ?? 0));
    const button = btn(title,"btn-text pay-item",() => entry(e.kind,d,e));
    if (d) button.append(hint("Gốc " + money(e.amount) + " · Lãi/phí " + money(e.fee)));
    if (e.note) button.append(hint(e.note));
    return button;
  }
  function remove(list,row) {
    return btn("Xóa " + (list === "debts" ? "khoản nợ" : "giao dịch"),"btn-text danger",() => {
      if (confirm("Xóa bản ghi này và tính lại quỹ?")) commit(next => {
        next[list] = next[list].filter(e => e.id !== row.id);
      });
    });
  }

  // Same-day backfills can already be in the last bank reading.
  function inclusion(key,date,received) {
    const flag = checkField("Đã tính trong số dư đối soát",anchor?.marked?.includes(key));
    const visible = () => anchor?.day === dateValue(date) && !anchor.known?.includes(key) && (!received || received.checked);
    const update = () => { flag.wrap.hidden = !visible(); };
    date.addEventListener("input",update);
    received?.addEventListener("change",update);
    update();
    return {wrap:flag.wrap, apply(next) {
      const included = visible() && flag.control.checked;
      if (anchor && included !== !!anchor.marked?.includes(key)) markIncluded(next,key,included);
    }};
  }

  function entry(kind,d,old) {
    const id = old?.id ?? createId();
    const date = input("date",old?.date ?? day);
    date.max = day;
    date.required = true;
    if (d) date.min = d.debt.date;
    const amount = moneyInput(old?.amount ?? (d?.next ? d.next.amount - d.next.paid : null));
    const fee = optional(old ? old.fee : d?.next && d.next.fee - d.next.feePaid);
    const note = input("text",old?.note);
    note.maxLength = 500;
    const flag = inclusion("flow:"+id,date);
    function apply(next) {
      if (!dateValue(date) || dateValue(date) > today()) throw Error("Kiểm tra ngày giao dịch.");
      const row = {id,kind,date:dateValue(date),amount:readMoney(amount,"Số tiền"),note:note.value.trim()};
      if (d) Object.assign(row,{debt:d.debt.id,fee:read(fee)});
      next.flows = (next.flows ?? []).filter(e => e.id !== id).concat(row);
      flag.apply(next);
      validateFlows(next);
    }
    const form = editor(flowNames[kind],next => {
      apply(next);
      if (kind === "otherIn") return;
      const alert = impact(state,protection(next,source,day));
      if (alert && !confirm(alert + ". Vẫn ghi giao dịch?")) return false;
    });
    if (d) form.append(line(d.debt.name + " · Dư gốc",d.balance));
    else form.append(hint("Chỉ ghi khoản chưa có trong sổ cửa hàng hoặc cá nhân."));
    form.append(field(d ? "Tiền gốc" : "Số tiền",amount));
    if (d) form.append(field("Lãi/phí",fee),hint("Trừ lần lượt vào kỳ gần nhất, tách riêng gốc và lãi/phí."));
    if (kind !== "otherIn") {
      form.classList.add("wallet-entry");
      const estimate = el("div","entry-estimate flow-estimate");
      const result = line("Linh hoạt sau ghi",null);
      const notice = el("small","entry-warning");
      estimate.setAttribute("aria-live","polite");
      estimate.append(result,notice);
      form.append(estimate);
      function preview() {
        let value = "—", message = "", provisional = state.provisional;
        if (amount.value && dateValue(date)) {
          try {
            // apply replaces flows and markIncluded copies the anchor.
            const next = {...book};
            apply(next);
            const after = protection(next,source,day);
            provisional = after.provisional;
            if (after.free == null) message = "Chưa xác định số dư chung";
            else {
              value = money(Math.max(0,after.free));
              message = impact(state,after);
            }
          } catch (error) { message = error.message; }
        }
        result.firstChild.firstChild.data = provisional ? "Linh hoạt tạm tính" : "Linh hoạt sau ghi";
        result.lastChild.firstChild.data = value;
        notice.textContent = message;
        notice.classList.toggle("danger",!!message);
      }
      form.addEventListener("input",preview);
      form.addEventListener("change",preview);
      preview();
    }
    form.append(dayField("Ngày giao dịch",date),flag.wrap,field("Ghi chú",note));
    if (old) form.append(remove("flows",old));
  }

  function debtForm(d) {
    const old = d?.debt;
    const id = old?.id ?? createId();
    const name = input("text",old?.name);
    name.required = true;
    name.maxLength = 80;
    const amount = moneyInput(old?.amount);
    const date = input("date",old?.date ?? day);
    date.max = day;
    date.required = true;
    const note = input("text",old?.note);
    note.maxLength = 500;
    const received = checkField("Vay mới, cộng tiền thực nhận vào quỹ",!!old?.received);
    const flag = inclusion("loan:"+id,date,received.control);
    const mode=select([["fixed","Nợ có kỳ hạn"],["flex","Trả linh hoạt"]],old?.flexible?"flex":"fixed");
    const target=optional(old?.targetMonth===day.slice(0,7) ? old.target : null);
    const goal=field("Dự định trả tháng này (tùy chọn)",target);
    const rows = el("div","debt-schedule");
    const items = new Map();
    const form = editor(old ? "Sửa khoản nợ" : "Thêm khoản nợ",next => {
      if (!dateValue(date) || dateValue(date) > today()) throw Error("Kiểm tra ngày ghi nhận.");
      const schedule = Array.from(items.values(),get => get());
      const debt = {id,name:name.value.trim(),date:dateValue(date),note:note.value.trim(),
        amount:readMoney(amount,"Dư nợ"),received:received.control.checked,schedule};
      debt.flexible=mode.value==="flex";
      if (debt.flexible && read(target)) Object.assign(debt,{target:read(target),targetMonth:day.slice(0,7)});
      next.debts = (next.debts ?? []).filter(e => e.id !== id).concat(debt);
      flag.apply(next);
    });
    form.append(field("Tên khoản nợ",name),field("Dư nợ ban đầu",amount),dayField("Ngày ghi nhận",date),
      received.wrap,flag.wrap,field("Ghi chú",note),field("Loại nợ",mode),goal,el("h3","","Lịch thanh toán"),rows,
      action("Thêm kỳ trả",() => {
        add();
        form.dispatchEvent(new Event("input"));
        rows.lastChild.scrollIntoView({block:"nearest"});
      }));
    const addButton=rows.nextElementSibling;
    function syncMode() {
      mode.disabled=items.size>0;
      const flexible=mode.value==="flex";
      goal.hidden=target.disabled=!flexible;
      rows.previousElementSibling.hidden=rows.hidden=addButton.hidden=flexible;
    }
    mode.onchange=syncMode;
    for (const item of d?.schedule ?? []) add(item);
    syncMode();
    function add(item) {
      const block = el("div","debt-item");
      const due = input("date",item?.date ?? day);
      due.required = true;
      const principal = moneyInput(item?.amount);
      const fee = optional(item?.fee);
      items.set(block,() => {
        const row = {date:dateValue(due),amount:readMoney(principal,"Gốc theo kỳ"),fee:read(fee)};
        if (row.amount < item?.paid || row.fee < item?.feePaid) throw Error("Không thể giảm kỳ dưới số đã trả.");
        return row;
      });
      if (item && !item.outstanding) block.append(line(formatDate(item.date)+" · Đã trả",item.amount+item.fee));
      else {
        block.append(dayField("Đến hạn",due),field("Gốc theo kỳ",principal),field("Lãi/phí dự kiến",fee));
        if (item?.paid || item?.feePaid) block.append(hint("Đã trả " + money(item.paid+item.feePaid)));
        else block.append(btn("Bỏ kỳ","btn-text danger",() => {
          items.delete(block);
          syncMode();
          block.remove();
          form.dispatchEvent(new Event("input"));
        }));
      }
      rows.append(block);
      syncMode();
    }
  }
}
