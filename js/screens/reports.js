import { rounded, value, percentage } from "../report-format.js";
export { percentage };
import { healthLink } from "./health.js";
import { moneyInput, parseMoney, moneyChanged } from "../money.js";
import { icon, rankBadge } from "../icons.js";
import { inclusiveDays, reportPeriod, shiftDay } from "../services/report-period.js";
import { readReport, compareMetric, saveMonthlyGoal } from "../services/reports.js";
import { formatMoney, formatDate, today } from "../utils.js";

const types = { day: "Ngày", week: "Tuần", month: "Tháng", year: "Năm", custom: "Tùy chọn" };
const MIN_DATE = "1000-01-01";
const MAX_DATE = "9998-12-31";
const MAX_DAYS = 366;
const boundaryMessage = "Kỳ báo cáo phải nằm trong khoảng 01/01/1000 – 31/12/9998.";

function checkedPeriod(options) {
  const { type, start, end, date } = options;
  const dates = type === "custom" ? [start, end] : [date];
  if (dates.some(day => !day)) throw new Error("Vui lòng chọn đầy đủ ngày hợp lệ.");
  if (dates.some(day => day < MIN_DATE || day > MAX_DATE || day.length !== 10))
    throw new Error(boundaryMessage);
  if (type === "custom" && start > end)
    throw new Error("Ngày kết thúc phải từ ngày bắt đầu trở đi.");

  // Reject oversized input before reportPeriod derives the comparison dates.
  if (type === "custom" && inclusiveDays(start, end) > MAX_DAYS)
    throw new Error(`Vui lòng chọn tối đa ${MAX_DAYS} ngày, tính cả ngày bắt đầu và kết thúc.`);
  const period = reportPeriod(options);
  const { selected } = period;
  if (selected.start < MIN_DATE || selected.end > MAX_DATE) throw new Error(boundaryMessage);
  return period;
}

// Keep the historic identifiers. Index 1 belonged to KPI.
const tabs = { 0: "Tài chính", 2: "Dịch vụ", 3: "Khách hàng" };
const pref = "hombeauty.reports.v1";
let trackingOptions = {};
function preferences() {
  try {
    const { type, tab, date, start, end } = JSON.parse(localStorage.getItem(pref));
    if (!Object.hasOwn(types, type) || !Number.isInteger(tab) || !Object.hasOwn(tabs, tab)) return {};
    checkedPeriod({ type, date, start, end });
    checkedPeriod({ type: "custom", start, end });
    checkedPeriod({ type: "day", date });
    return { type, tab, date, start, end };
  } catch { return {}; }
}
const span = ({ start, end }) => start === end ? formatDate(start) : formatDate(start) + " – " + formatDate(end);

function growth(n) {
  return n ? ` (${percentage(n)})` : "";
}

function finance({ current, previous }) {
  const f = current.finance;
  function metric(key, label) {
    const extreme = key === "highest" || key === "lowest";
    const count = key === "zeroDays";
    const get = data => extreme ? data[key]?.revenue ?? null : data[key];
    const show = data => (extreme && data[key] ? formatDate(data[key].date) + " · " : "") +
      value(get(data), count);
    let comparison = "";
    if (previous) {
      const p = previous.finance;
      const change = compareMetric(get(f), get(p));
      comparison = `<small>Kỳ trước ${show(p)}<br>Thay đổi ${value(change?.difference, count)}${growth(change?.growth)}</small>`;
    }
    return `<div class="rp-metric" data-metric="${key}">${label}<strong>${show(f)}</strong>${comparison}</div>`;
  }
  return `${f.hasData ? "" : "<p>Không có giao dịch hoặc chi phí trong kỳ.</p>"}
    <section class="rp-summary">
      ${metric("revenue", "Doanh thu sau hoàn tiền")}
      <div class="rp-metric">Phải thu cuối kỳ<strong>${formatMoney(f.debt.balance)}</strong>
        <small>Phát sinh ${formatMoney(f.debt.added)} · Đã thu ${formatMoney(f.debt.collected)}</small></div>
      ${metric("expenses", "Tổng chi phí")}
      ${metric("balance", "Chênh lệch thu chi")}
      <details><summary>Cách tính thu chi</summary>
        <small>Doanh thu sau hoàn trừ chi phí đã ghi nhận. Dữ liệu EasySalon cũ có thể thiếu chi phí. Chênh lệch này không thể hiện lợi nhuận.</small>
      </details>
    </section>
    <section><h3>Doanh thu ròng từng ngày</h3>
      <output></output><div class="rp-chart"></div>
      <small>Chạm vào cột để xem chi tiết · Chấm tròn biểu thị 0 ₫</small>
    </section>
    <section><h3>Chỉ số chi tiết</h3>
      ${metric("calendarAverage", "Bình quân / ngày lịch")}
      ${metric("positiveAverage", "Bình quân / ngày có doanh thu dương")}
      ${metric("highest", "Doanh thu cao nhất")}
      ${metric("lowest", "Doanh thu thấp nhất")}
      ${metric("zeroDays", "Doanh thu ròng bằng 0")}
    </section>`;
}

function chart(root, days) {
  const plot = root.querySelector(".rp-chart");
  const output = root.querySelector("output");
  let low = 0, high = 0;
  for (const { revenue } of days) {
    low = Math.min(low, Number(revenue));
    high = Math.max(high, Number(revenue));
  }
  const scale = 120 / (high - low || 1);
  const baseline = 10 + high * scale;
  plot.style.setProperty("--zero", baseline + "px");
  const step = days.length > 31 ? 7 : days.length > 7 ? 3 : 2;
  const bars = days.map(({ date, revenue }, i) => {
    const height = Math.max(3, Math.abs(Number(revenue)) * scale);
    const top = baseline - (revenue > 0n ? height : revenue ? 0 : 3);
    const button = document.createElement("button");
    button.setAttribute("aria-label", `${formatDate(date)} · ${formatMoney(revenue)}`);
    const bar = document.createElement("i");
    bar.className = revenue < 0n ? "negative" : revenue ? "" : "zero";
    bar.style.top = top + "px";
    bar.style.height = height + "px";
    button.append(bar);
    if (i % step === 0) button.append(formatDate(date).slice(0, 5));
    return button;
  });
  plot.replaceChildren(...bars);
  function select(button) {
    plot.querySelector("[aria-pressed]")?.removeAttribute("aria-pressed");
    button.setAttribute("aria-pressed", "true");
    output.textContent = button.getAttribute("aria-label");
  }
  plot.onclick = e => {
    const button = e.target.closest("button");
    if (button) select(button);
  };
  select(plot.firstElementChild);
}

function shareBar(amount, total) {
  if (total <= 0 || amount < 0 || amount > total) return "";
  return `<progress aria-hidden="true" max="1000" value="${rounded({
    numerator: BigInt(amount) * 1000n, denominator: BigInt(total)
  })}"></progress>`;
}

function customerReport({ current, previous, tiers }) {
  const flatten = ({ customers }) => ({ ...customers, ...customers.categories });
  const now = flatten(current);
  const before = previous && flatten(previous);
  const count = n => n.toLocaleString("vi-VN") + " lượt";
  function daily(n) {
    if (!n) return "—";
    const scaled = rounded(n, 100n);
    return `${n.numerator < 0n ? "-" : ""}${(scaled / 100n).toLocaleString("vi-VN")},${String(scaled % 100n).padStart(2, "0")} lượt`;
  }
  function metric(key, label, format = count) {
    let comparison = "";
    if (before) {
      const change = compareMetric(now[key], before[key]);
      comparison = `<small>Kỳ trước ${format(before[key])}<br>Thay đổi ${change ? format(change.difference) : "—"}${growth(change?.growth)}</small>`;
    }
    const category = Object.hasOwn(current.customers.categories, key);
    const ratio = category && now.visits ? percentage({
      numerator: BigInt(now[key]) * 100n, denominator: BigInt(now.visits)
    }) : "—";
    const share = category ? `<span class="rp-share">${ratio}</span>${shareBar(now[key], now.visits)}` : "";
    return `<div class="rp-metric" data-metric="${key}" data-rank="${key}" data-color="${tiers[key]?.color ?? ""}">${label}<strong>${format(now[key])}</strong>${share}${comparison}</div>`;
  }
  return `<section class="rp-summary">
    ${metric("visits", "Tổng lượt phục vụ")}
    ${metric("perVisit", "Thực thu bình quân / lượt phục vụ", value)}
    ${metric("perDay", "Bình quân / ngày lịch", daily)}
    <small>Đã trừ tiền hoàn của các lượt trong kỳ, kể cả hoàn khác kỳ.</small>
  </section>
  <section class="rp-customers"><h3>Cơ cấu lượt khách</h3>
    <details><summary>Cách tính và phân hạng</summary>
      <small>Tính tại từng lượt, trừ tiền hoàn ở lượt gốc. Bán gói chỉ tính tiền, dùng gói tính lượt và thu thêm.
      Lượt đầu chỉ xét hai hạng đầu. Từ lượt thứ hai, xét các hạng cao theo thứ tự ưu tiên.
      Xem ngưỡng và nhóm dịch vụ tại Khách hàng → Phân hạng khách hàng.
      Khách lẻ không gắn hồ sơ.</small>
    </details>
    ${Object.keys(current.customers.categories).filter(key => key !== "walkIn")
      .map(key => metric(key, rankBadge(key, tiers[key]).outerHTML)).join("")}
    ${metric("walkIn", "Khách lẻ")}
  </section>`;
}

function serviceReport(root, { current, previous }, sort, onSort) {
  const total = data => ({ revenue: data.finance.revenue-data.finance.debt.collected, performed: data.services.performed });
  const now = total(current);
  const before = previous && total(previous);
  const counts = n => n.toLocaleString("vi-VN") + " lượt";

  function comparison(row, prior, key, format) {
    if (!previous) return "";
    const old = prior?.[key] ?? 0n;
    const change = compareMetric(row[key], old);
    return `<small>Kỳ trước ${format(old)}<br>Thay đổi ${format(change.difference)}${growth(change.growth)}</small>`;
  }

  const groups = current.services.groups;
  root.innerHTML = `<section class="rp-summary">
    <div class="rp-metric">Doanh thu dịch vụ sau hoàn tiền<strong>${formatMoney(now.revenue)}</strong>
      ${comparison(now, before, "revenue", formatMoney)}</div>
    <div class="rp-metric">Lượt thực hiện dịch vụ<strong>${counts(now.performed)}</strong>
      ${comparison(now, before, "performed", counts)}</div>
    </section>
    ${groups.length ? "" : "<p>Không có phát sinh dịch vụ trong kỳ.</p>"}
    <section class="rp-services"><h3>Chi tiết dịch vụ</h3>
      <label>Sắp xếp giảm dần theo<select>
        <option value="revenue">Doanh thu</option>
        <option value="performed">Lượt thực hiện</option>
      </select></label></section>`;
  const list = root.querySelector(".rp-services");
  const select = list.querySelector("select");
  select.value = sort;
  select.onchange = () => onSort(select.value);
  if (!groups.length && !previous?.services.groups.length) return list.remove();

  function append(parent, rows, earlier = [], level = 0) {
    const old = new Map(earlier.map(row => [row.id, row]));
    const pairs = rows.map(row => {
      const prior = old.get(row.id);
      old.delete(row.id);
      return [row, prior];
    });
    // Insert previous-only rows at zero, ahead of negative current revenue.
    const negative = rows.findIndex(row => row[sort] < 0n);
    const split = negative < 0 ? rows.length : negative;
    const missing = Array.from(old.values(), prior => [{
      name: prior.name, revenue: 0n, performed: 0n, children: []
    }, prior]);
    const ordered = missing.length ? pairs.slice(0, split).concat(missing, pairs.slice(split)) : pairs;
    for (const [row, prior] of ordered) {
      const nested = row.children.length || prior?.children.length;
      const item = document.createElement(nested ? "details" : "div");
      const heading = document.createElement(nested ? "summary" : "div");
      heading.dataset.level = level;
      heading.className = "rp-service";
      const share = " · Tỷ trọng " + (now.revenue > 0n ? percentage(row.share) || "0,0%" : "—");
      heading.innerHTML = `<b></b><strong>${formatMoney(row.revenue)}${share}</strong>
        ${shareBar(row.revenue, now.revenue)}${comparison(row, prior, "revenue", formatMoney)}
        <span>${counts(row.performed)}</span>
        ${comparison(row, prior, "performed", counts)}`;
      heading.querySelector("b").textContent = row.name;
      item.append(heading);
      parent.append(item);
      if (nested) append(item, row.children, prior?.children, level + 1);
    }
  }
  append(list, groups, previous?.services.groups);
}

const modes = { month: "Toàn tháng", week: "Theo tuần", ten: "Theo 10 ngày", custom: "Tùy chọn" };

function stageLines(stage) {
  const lines = [span(stage.selected)];
  if (stage.actual) {
    lines.push("Thực tế " + span(stage.actual) + " · " + value(stage.revenue));
  } else lines.push("Chưa diễn ra");
  if (stage.target) {
    lines.push("Mục tiêu cả kỳ · " + value(stage.displayTarget) +
      (stage.completion ? " · " + percentage(stage.completion) : ""));
    if (stage.expected) lines.push("Kỳ vọng đến hôm nay · " + value(stage.expected));
  }
  return lines;
}

function progressBar(rate, label) {
  if (!rate) return "";
  const scaled = rate.numerator < 0n ? 0n : rounded(rate, 10n);
  return `<progress aria-label="${label}" max="1000" value="${scaled > 1000n ? 1000 : scaled}"></progress>`;
}

function trackingControls(section, kpi, update, expanded, canLeave) {
  const { mode, selected, stages } = kpi;
  const picker = (name, label) => {
    const options = Array.from({ length: selected.days }, (_, i) => {
      const date = shiftDay(selected.start, i);
      return `<option value="${date}" ${date === stages[0].selected[name] ? "selected" : ""}>${formatDate(date)}</option>`;
    });
    return `<label>${label}<select name="${name}">${options.join("")}</select></label>`;
  };
  section.insertAdjacentHTML("beforeend", `
    <label class="rp-mode">Theo dõi KPI<select name="mode">${Object.entries(modes).map(([key, label]) =>
      `<option value="${key}" ${mode === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    ${mode === "custom" ? `<div>${picker("start", "Từ")}${picker("end", "Đến")}</div>` : ""}
    <details ${expanded ? "open" : ""}><summary>Chi tiết giai đoạn (${stages.length})</summary>
    ${stages.map(stage => {
      const [title, ...lines] = stageLines(stage);
      return `<article><b>${title}</b><br>${lines.join("<br>")}${progressBar(stage.completion, title)}</article>`;
    }).join("")}</details>`);
  section.querySelectorAll("select").forEach(select => {
    select.onchange = () => {
      if (!canLeave()) {
        select.value = select.name === "mode" ? mode : stages[0].selected[select.name];
        return;
      }
      if (select.name === "mode") return update(select.value);
      const range = { start: section.querySelector('[name=start]').value, end: section.querySelector('[name=end]').value };
      if (range.start > range.end) range[select.name === "start" ? "end" : "start"] = select.value;
      update(mode, range);
    };
  });
}

function kpiRows(kpi) {
  if (!kpi.actual) return kpi.goal ? [["Mục tiêu dự kiến", value(kpi.goal)]] : [];
  const rows = [["Doanh thu sau hoàn tiền", value(kpi.revenue)]];
  if (kpi.goal !== null) {
    rows.unshift(["Mục tiêu", value(kpi.goal)]);
    rows.push(["Hoàn thành", percentage(kpi.completion)], ["Còn thiếu", value(kpi.shortfall)]);
    if (kpi.expected) {
      rows.push(["Kỳ vọng đến hôm nay", value(kpi.expected) + " · " + percentage(kpi.expectedPercent)],
        [kpi.status, value(kpi.delta), kpi.delta.numerator < 0n ? "behind" : "pace"]);
    }
    if (kpi.remainingDays) rows.push(["Còn lại", value(kpi.remainingDays, true)],
      ["Cần đạt / ngày", value(kpi.requiredPerDay), "pace required"]);
  }
  return rows;
}

const kpiTitle = kpi => "KPI tháng " + kpi.month.split("-").reverse().join("/");

function cumulativeChart(kpi, days) {
  if (!kpi.goal || !days?.length || days[0].date !== kpi.selected.start ||
      days.at(-1).date !== kpi.actual?.end) return "";
  let sum = 0n;
  const totals = [0];
  for (const day of days) {
    sum += day.revenue;
    totals.push(Number(sum));
  }
  const goal = Number(kpi.goal);
  const low = Math.min(...totals);
  const high = Math.max(goal, ...totals);
  const y = value => 96 - 90 * (value - low) / (high - low);
  const points = totals.map((value, i) => (300 * i / kpi.selected.days) + "," + y(value));
  return `<figure class="cumulative">
    <figcaption>Lũy kế · <b>Doanh thu sau hoàn</b> / Mục tiêu (nét đứt)</figcaption>
    <svg viewBox="-3 0 306 102" role="img" aria-label="Doanh thu lũy kế đến ${formatDate(kpi.actual.end)} so với mục tiêu tháng">
      <path d="M0 ${y(0)} H300" stroke="var(--border)"/>
      <path d="M0 ${y(0)} L300 ${y(goal)}" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4"/>
      <polyline fill="none" stroke="var(--primary)" stroke-width="3" points="${points.join(" ")}"/>
    </svg>
    <small>Ngày 01 — ${kpi.selected.days}</small>
  </figure>`;
}

function showGoal(root, kpi, update, expanded, canLeave, save, days, heading) {
  const section = document.createElement("section");
  section.className = "rp-kpi";
  section.innerHTML = `<h3>${kpiTitle(kpi)}</h3>
    <small>${kpi.actual ? "Thực tế " + span(kpi.actual) : "Chưa diễn ra"}</small>
    ${progressBar(kpi.actual && kpi.completion, "Hoàn thành tháng")}
    ${kpi.actual && !kpi.remainingDays ? "<small>Kết quả cuối kỳ</small>" : ""}
    ${kpiRows(kpi).map(([label, amount, style = ""]) =>
      `<div class="${style}">${label}<strong>${amount}</strong></div>`).join("")}
    <button>${kpi.goal === null ? "Đặt" : "Sửa"} mục tiêu</button>`;
  trackingControls(section, kpi, update, expanded, canLeave);
  section.insertAdjacentHTML("beforeend", cumulativeChart(kpi, days));
  root.append(section);
  const edit = section.querySelector("button");
  edit.onclick = () => {
    edit.hidden = true;
    heading.textContent = kpi.goal ? "Sửa mục tiêu KPI" : "Đặt mục tiêu KPI";
    const form = document.createElement("form");
    form.innerHTML = `<label>Mục tiêu (VND)</label>
      <small role="alert"></small><div><button>Lưu</button><button type="button">Hủy</button>
      ${kpi.goal ? '<button type="button">Bỏ mục tiêu</button>' : ""}</div>`;
    edit.after(form);
    const input = moneyInput(kpi.goal);
    form.querySelector("label").append(input);
    input.focus();
    const [, cancel, remove] = form.querySelectorAll("button");
    cancel.dataset.cancelGoal = "";
    cancel.onclick = () => {
      if (!canLeave()) return;
      form.remove();
      edit.hidden = false;
      heading.textContent = "KPI";
    };
    form.onsubmit = e => {
      e.preventDefault();
      const amount = parseMoney(input.value);
      if (Number.isSafeInteger(amount) && amount > 0) save(amount);
      else form.querySelector("small").textContent = "Nhập số nguyên dương hợp lệ.";
    };
    if (remove) remove.onclick = () => {
      if (confirm("Bỏ mục tiêu " + kpiTitle(kpi) + "?")) save(null);
    };
  };
}

// Render only aggregate rows into detached containers. Never read the live page,
// profile map, chart, editor, notes or customer records into clipboard text.
function reportText(report, type, sort) {
  const { period, previous, kpi } = report;
  const lines = ["HÔM BEAUTY · " + types[type] + " · " + span(period.selected)];
  if (period.actual === null) {
    lines.push("Kỳ chưa diễn ra, chưa có dữ liệu thực tế.");
    if (kpi.goal !== null) {
      const label = type === "month" ? "Mục tiêu dự kiến" : "Mục tiêu tháng hiện tại";
      lines.push("", kpiTitle(kpi), label + " · " + value(kpi.goal));
    }
    return lines.join("\n");
  }
  lines.push("Thực tế " + span(period.actual));
  if (previous) lines.push("Đối chiếu " + span(period.previous));
  const root = document.createElement("div");
  function metrics(title) {
    for (const br of root.querySelectorAll("br")) br.replaceWith(" · ");
    lines.push("", title);
    for (const row of root.querySelectorAll(".rp-metric")) {
      const ratio = row.querySelector(".rp-share");
      lines.push(row.firstChild.textContent.trim() + " · " + row.querySelector("strong").textContent +
        (ratio ? " · " + ratio.textContent : ""));
      const comparison = row.querySelector("small");
      if (comparison) lines.push("  " + comparison.textContent);
    }
  }
  root.innerHTML = finance(report);
  metrics("TÀI CHÍNH");
  serviceReport(root, report, sort);
  metrics("DỊCH VỤ");
  for (const row of root.querySelectorAll(".rp-service")) {
    const level = Number(row.dataset.level);
    const indent = "  ".repeat(level);
    lines.push(indent + ["Nhóm", "Dịch vụ", "Phân loại"][level] + " · " + row.firstElementChild.textContent);
    for (const item of Array.from(row.children).slice(1))
      if (item.textContent) lines.push(indent + "  " + item.textContent);
  }
  root.innerHTML = customerReport(report);
  metrics("KHÁCH HÀNG");
  lines.push("", kpiTitle(kpi), "Thực tế " + span(kpi.actual));
  for (const [label, amount] of kpiRows(kpi)) lines.push(label + " · " + amount);
  lines.push("Theo dõi KPI · " + modes[kpi.mode]);
  for (const stage of kpi.stages) lines.push(...stageLines(stage));
  return lines.join("\n");
}

function showCopy(root, report, type, sort) {
  const panel = document.createElement("div");
  panel.className = "rp-copy";
  panel.innerHTML = `<button aria-label="Sao chép báo cáo">${icon("copy")}</button><div role="status"></div>`;
  root.closest(".reports").querySelector(".rp-tools").append(panel);
  const button = panel.firstElementChild;
  const status = panel.lastElementChild;
  button.onclick = async () => {
    const text = reportText(report, type, sort);
    button.disabled = true;
    status.replaceChildren();
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Đã sao chép báo cáo.";
    } catch {
      status.innerHTML = '<label>Hãy chọn và sao chép thủ công<textarea readonly rows="6"></textarea></label>';
      const field = status.querySelector("textarea");
      field.value = text;
      field.focus();
      field.select();
    } finally {
      button.disabled = false;
    }
  };
}

export function renderReports(main, saved, tracking, navigate) {
  main.innerHTML = `<section class="screen reports">
    ${tracking ? '<div class="screen-heading"><h2 data-workspace-title>KPI</h2><button data-workspace-back></button></div>' : ""}
    <div class="rp-filter"></div><div aria-live="polite"></div></section>`;
  const filter = main.querySelector(".rp-filter");
  const result = filter.nextElementSibling;
  if (!tracking) {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "btn btn-secondary";
    link.textContent = "Dòng tiền tổng thể";
    link.onclick = () => navigate("cashflow");
    filter.before(link);
  }
  const ledgerScroll = saved?.ledgerScroll;
  let { tab = 0, type = "month", compare = false, date = today(),
    start = date, end = date, sort = "revenue", kpiMonth = today().slice(0, 7),
    kpiMode = "month", kpiRange, expanded = false } = { ...preferences(), ...trackingOptions, ...saved };
  const heading = main.querySelector("[data-workspace-title]");
  let reopenGoal = saved?.editing;
  if (tracking) {
    main.querySelector("[data-workspace-back]").onclick = () => {
      const cancel = result.querySelector("[data-cancel-goal]");
      if (cancel) cancel.click();
      else navigate("calendar");
    };
  }
  let request = 0;
  canLeave.context = () => ({ tab, type, compare, date, start, end, sort, ledgerScroll,
    editing: tracking && !!result.querySelector(".rp-kpi form") && !moneyChanged(result.querySelector(".rp-kpi form input")),
    kpiMonth, kpiMode, kpiRange, expanded: result.querySelector(".rp-kpi details")?.open ?? expanded });

  function canLeave() {
    const input = result.querySelector(".rp-kpi form input");
    if (!input) return true;
    if (input.form.inert) return false;
    return !moneyChanged(input) || window.confirm("Bỏ thay đổi KPI chưa lưu?");
  }

  function buttons(items, selected, attr) {
    return Object.entries(items).map(([key, label]) =>
      `<button data-${attr}="${key}" aria-pressed="${key === String(selected)}">${label}</button>`).join("");
  }

  function monthPicker() {
    return `<div class="rp-row kpi-month">
      <button aria-label="Tháng trước" data-action="back">${icon("back")}</button>
      <label>${kpiMonth.slice(5)}/${kpiMonth.slice(0, 4)}
        <input type="month" name="kpiMonth" value="${kpiMonth}" min="1000-01" max="9998-12" aria-label="Tháng KPI">
      </label>
      <button aria-label="Tháng sau" data-action="next">${icon("next")}</button>
      <button data-action="now">Hiện tại</button>
    </div>`;
  }

  async function refresh() {
    filter.querySelector(".rp-copy")?.remove();
    if (tracking) heading.textContent = "KPI";
    const token = ++request;
    const reference = today();
    const options = tracking
      ? { type: "month", date: kpiMonth + "-01", reference }
      : { type, date, start, end, compare, sort, reference };
    const custom = type === "custom";
    const field = (key, label, day) => {
      const display = type === "month" && day ? "Tháng " + day.slice(0, 7).split("-").reverse().join("/") : formatDate(day);
      return `<label class="compact-day">${label}<strong class="entry-day">${display || "dd/mm/yyyy"}</strong>
        <input type="date" aria-label="${label || "Ngày trong kỳ"}" min="${MIN_DATE}" max="${MAX_DATE}" name="${key}" value="${day}"></label>`;
    };
    filter.innerHTML = tracking ? monthPicker() : `
      <div class="rp-row">${buttons(tabs, tab, "tab")}</div>
      ${custom ? `<div class="rp-row rp-dates">${field("start", "Từ", start) + field("end", "Đến", end)}</div>` : ""}
      <div class="rp-row rp-period">
        <select name="period" aria-label="Kỳ báo cáo">${Object.entries(types).map(([key, label]) =>
          `<option value="${key}" ${key === type ? "selected" : ""}>${label}</option>`).join("")}</select>
        <button aria-label="Kỳ trước" data-action="back">${icon("back")}</button>
        <div><b></b>${custom ? "" : field("date", "", date)}</div>
        <button aria-label="Kỳ sau" data-action="next">${icon("next")}</button></div>
      <div class="rp-tools"><small></small>
        <button data-action="now" aria-label="Hiện tại">${icon("current")}</button>
        <button aria-pressed="${compare}" data-action="compare" aria-label="So sánh kỳ trước">${icon("compare")}</button>
      </div>`;
    let period;
    try {
      period = checkedPeriod(options);
    } catch (error) {
      result.textContent = error.message;
      return;
    }
    try {
      const { selected, actual, previous } = period;
      if (!tracking) {
        try { localStorage.setItem(pref, JSON.stringify({ tab, type, date, start, end })); } catch { /* Session only. */ }
        if (custom) filter.querySelector("b").textContent = selected.days + " ngày";
        else if (type === "week" || type === "year") {
          filter.querySelector(".entry-day").textContent = type === "week" ? span(selected) : "Năm " + date.slice(0, 4);
        }
        const cutoff = actual && (custom || compare || actual.end !== selected.end);
        filter.querySelector("small").textContent = !actual ? "Chưa đến kỳ này" :
          (cutoff ? "Thực tế " + span(actual) : "") + (compare ? "\nĐối chiếu " + span(previous) : "");
      }
      result.textContent = "Đang tải báo cáo…";
      // Export still uses the report month (today's month for non-month periods).
      // A custom range belongs only to its own month, even across tab changes.
      const kpiDate = options.type === "month" ? options.date : reference;
      const range = kpiRange?.start.startsWith(kpiDate.slice(0, 7)) ? kpiRange : undefined;
      const report = await readReport({ ...options, kpiDate, kpiMode, kpiRange: range });
      if (token !== request || !result.isConnected) return;
      if (tracking) {
        result.replaceChildren();
        showGoal(result, report.kpi, (mode, range) => {
          kpiMode = mode;
          kpiRange = range;
          expanded = true;
          trackingOptions = { kpiMode, kpiRange, expanded };
          refresh();
        }, expanded, canLeave, async amount => {
          if (token !== request) return;
          const form = result.querySelector(".rp-kpi form");
          if (!form || form.inert) return;
          form.inert = true;
          try {
            await saveMonthlyGoal(report.kpi.month, amount, report.goalRevision);
            if (token === request && result.isConnected) refresh();
          } catch (error) {
            form.inert = false;
            form.querySelector("small").textContent = error.message || "Không lưu được mục tiêu.";
          }
        }, report.current?.finance.days, heading);
        if (reopenGoal) {
          reopenGoal = false;
          result.querySelector(".rp-kpi > button").click();
        }
        return;
      }
      if (!actual) {
        result.innerHTML = "<p>Chưa có dữ liệu thực tế.</p>";
      } else if (tab === 3) {
        result.innerHTML = customerReport(report);
      } else if (tab === 2) {
        serviceReport(result, report, sort, key => {
          sort = key;
          refresh();
        });
      } else {
        result.innerHTML = finance(report);
        chart(result, report.current.finance.days);
      }
      showCopy(result, report, type, sort);
      if (tab === 0) {
        const link = await healthLink(kpiDate.slice(0, 7), type === "month" ? report : null, navigate);
        if (token === request && result.isConnected) result.firstElementChild.after(link);
      }
    } catch {
      if (token === request) result.textContent = "Không thể đọc báo cáo. Kiểm tra kỳ đã chọn và thử lại.";
    }
  }

  filter.onchange = ({ target }) => {
    if (!canLeave()) {
      target.value = target.defaultValue;
      return;
    }
    if (target.name === "kpiMonth") {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(target.value) || target.value < "1000-01" || target.value > "9998-12") {
        target.value = kpiMonth;
        return;
      }
      kpiMonth = target.value;
    }
    if (target.name === "period") type = target.value;
    if (target.name === "date") date = target.value;
    if (target.name === "start") start = target.value;
    if (target.name === "end") end = target.value;
    refresh();
  };
  filter.onclick = e => {
    const button = e.target.closest("button");
    if (!button || button.closest(".rp-copy") || !canLeave()) return;
    const data = button.dataset;
    if (data.tab != null) {
      expanded = result.querySelector(".rp-kpi details")?.open ?? expanded;
      tab = Number(data.tab);
    }

    if (data.action === "compare") compare = !compare;
    if (data.action === "now" || data.action === "back" || data.action === "next") {
      const candidate = tracking ? { type: "month", date: kpiMonth + "-01" } : { type, date, start, end };
      try {
        if (data.action === "now" && candidate.type !== "custom") {
          candidate.date = today();
        } else {
          const { selected } = checkedPeriod(candidate);
          const forward = data.action === "next";
          if (data.action === "now") {
            candidate.end = today();
            candidate.date = candidate.end;
            candidate.start = shiftDay(candidate.end, 1 - selected.days);
          } else if (candidate.type === "custom") {
            const offset = forward ? selected.days : -selected.days;
            candidate.start = shiftDay(start, offset);
            candidate.end = shiftDay(end, offset);
          } else {
            candidate.date = forward ? shiftDay(selected.end, 1) : shiftDay(selected.start, -1);
          }
        }
        // Commit both endpoints together only after checking the destination.
        checkedPeriod(candidate);
        if (tracking) kpiMonth = candidate.date.slice(0, 7);
        else ({ date, start, end } = candidate);
      } catch (error) {
        ++request;
        filter.querySelector(".rp-copy")?.remove();
        result.textContent = error.message;
        return;
      }
    }
    refresh();
  };
  canLeave.ready = refresh();
  return canLeave;
}
