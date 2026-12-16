import { actionDock, icon } from "../icons.js";
import { moneyInput, parseMoney } from "../money.js";
import { project, parseRate } from "../plan.js";
import { percentage, value } from "../report-format.js";
import { earlierPlan, readPlan, planState, savePlan } from "../services/plans.js";
import { readReport } from "../services/reports.js";
import { reportPeriod, shiftDay } from "../services/report-period.js";
import { createId, formatDate, formatMoney, formatNumber } from "../utils.js";
import { btn, el, field, input } from "./form-fields.js";

const monthLabel = month => "Tháng " + month.split("-").reverse().join("/");
const pct = points => formatNumber(points / 100) + "%";
const ratio = (amount, total) => ({ numerator: BigInt(amount) * 100n, denominator: BigInt(total) });
const hint = text => el("small", "text-secondary", text);

function progress(parent, report, threshold) {
  if (!threshold || !report.current?.finance.hasData) return;
  const amount = report.current.finance.revenue;
  const bar = el("progress");
  bar.max = 100;
  bar.value = amount <= 0n ? 0 : amount >= threshold ? 100 : Number(amount * 10000n / threshold) / 100;
  bar.setAttribute("aria-hidden", "true");
  parent.append(hint("Tham chiếu thực thu · " + percentage(ratio(amount, threshold))), bar);
}

export async function healthLink(month, report, navigate) {
  const link = btn("", "health-link", () => navigate("health", { month }));
  link.append(el("strong", "", "Sức khỏe kinh doanh"), hint(monthLabel(month)));
  link.insertAdjacentHTML("beforeend", icon("next"));
  if (report) {
    try {
      const plan = await readPlan(month);
      if (plan) {
        const { breakEven } = project(plan.value);
        link.append(el("span", "", "Hòa vốn vận hành dự kiến · " + formatMoney(breakEven)));
        progress(link, report, breakEven);
      } else link.append(hint("Chưa thiết lập"));
    } catch { link.append(hint("Không đọc được dự toán")); }
  }
  return link;
}

function metric(parent, label, text) {
  const row = el("div", "health-metric");
  row.append(el("span", "", label), el("strong", "", text));
  parent.append(row);
}

function summary(parent, row, report) {
  const plan = el("section", "card projection");
  if (!row) {
    plan.append(el("strong", "", "Chưa thiết lập"), hint("Chạm biểu tượng thanh trượt để lập dự toán tháng này."));
  } else {
    const { total, margin, breakEven, target, breakVisits, targetVisits } = project(row.value);
    plan.append(el("h3", "", "Hòa vốn vận hành dự kiến"), el("strong", "", formatMoney(breakEven)));
    progress(plan, report, breakEven);
    if (breakVisits !== null) metric(plan, "Lượt dự kiến để hòa vốn", formatNumber(breakVisits));
    if (target !== null) {
      metric(plan, "Mục tiêu doanh thu dự kiến", formatMoney(target));
      if (targetVisits !== null) metric(plan, "Lượt dự kiến để đạt mục tiêu", formatNumber(targetVisits));
    }
    metric(plan, "Chi cố định", formatMoney(total));
    metric(plan, "Tỷ lệ chi biến đổi", pct(row.value.rate));
    metric(plan, "Biên đóng góp dự kiến", pct(margin));
    plan.append(hint("Phần còn lại để bù chi cố định và công chủ. Đây là dự toán, không xác nhận lợi nhuận."));
  }
  const data = el("section", "card");
  const { actual } = report.period;
  data.append(el("h3", "", actual ? "Ghi nhận đến " + formatDate(actual.end) : "Tháng chưa diễn ra"));
  if (report.current?.finance.hasData) {
    const { finance, customers } = report.current;
    metric(data, "Thực thu sau hoàn", formatMoney(finance.revenue));
    metric(data, "Chi phí đã ghi nhận", finance.expenses ? formatMoney(finance.expenses) : "Chưa ghi nhận");
    metric(data, "Chênh lệch thu chi", formatMoney(finance.balance));
    metric(data, "Lượt phục vụ", formatNumber(customers.visits));
    metric(data, "Thực thu bình quân / lượt", customers.perVisit ? value(customers.perVisit) : "Chưa có dữ liệu");
    const { total, returning } = customers.recordedReturn;
    metric(data, "Khách cũ theo lịch sử ghi nhận", total
      ? returning + "/" + total + " · " + percentage(ratio(returning, total)) : "Chưa có dữ liệu");
    data.append(hint("Gói tính tiền lúc bán, lúc dùng chỉ tính thu thêm. EasySalon có thể thiếu chi phí và hồ sơ khách."));
  } else data.append(hint("Chưa có dữ liệu thực tế."));
  parent.append(plan, data);
}

const topics = [
  ["Thực thu và doanh thu dịch vụ", "Thực thu là tiền nhận trong tháng trừ tiền hoàn trong tháng. Bán Gói thu trước tạo dòng tiền ngay, lượt dùng sau chỉ tính phần thu thêm. Khi bán nhiều Gói, xem cả lịch phục vụ vì số thu tháng này có thể khác giá trị dịch vụ đã làm."],
  ["Chi cố định, biến đổi và hỗn hợp", "Tiền thuê thường cố định. Hóa chất tăng theo lượt, ước tỷ lệ bằng chi biến đổi chia doanh thu dịch vụ. Điện có thể có cả phần nền và phần tăng thêm. Tách hai phần, chia khoản trả năm cho 12 và rà lại khi giá hoặc cơ cấu dịch vụ đổi. Chi chưa ghi không có nghĩa là không tốn tiền."],
  ["Chênh lệch thu chi", "Lấy thực thu sau hoàn trừ chi phí đã ghi nhận để xem dòng tiền. Khi chênh lệch tăng, kiểm tra khoản thu trước và hóa đơn chưa ghi. Khoản này chưa phản ánh đầy đủ lợi nhuận, nhất là với dữ liệu EasySalon cũ."],
  ["Biên đóng góp và biên lợi nhuận", "Mỗi 100 đồng doanh thu còn 85 đồng nếu tỷ lệ biến đổi là 15%. Biên đóng góp bằng 100% trừ tỷ lệ ấy, dùng để bù chi cố định và công chủ. Rà lại khi đổi vật tư. Biên lợi nhuận cần lợi nhuận chia doanh thu cùng kỳ, app chưa có đủ dữ liệu để xác định."],
  ["Hòa vốn vận hành và công chủ", "Chia tổng chi cố định cho biên đóng góp dạng thập phân, làm tròn lên đồng. Ví dụ 8 triệu chia 0,85 cần 9.411.765 đồng. Rà lại khi tiền thuê đổi. Mốc này chưa gồm thu nhập mong muốn nếu chưa tính công chủ trong chi cố định. Thực thu vượt mốc chỉ để tham chiếu."],
  ["Mục tiêu doanh thu và KPI", "Cộng công chủ mong muốn vào chi cố định rồi chia cho biên đóng góp, làm tròn lên. Chỉ cộng phần chưa tính trong chi cố định. Dùng để cân nhắc kế hoạch khi kỳ vọng thu nhập đổi. KPI ở Thu chi là mục tiêu thực thu tự đặt riêng, cả hai đều không bảo đảm thu nhập."],
  ["Bình quân và số lượt cần đạt", "Bình quân lấy thu của lượt phục vụ trong tháng trừ hoàn gắn với các lượt đó kể cả khác kỳ, chia số lượt. Bán Gói không tính lượt, dùng Gói có thể thu thêm rất ít. Khi xếp lịch, lấy từng mốc chia bình quân dự kiến do bạn nhập và làm tròn lên lượt. Một khách có thể đến nhiều lần."],
  ["Khách cũ quay lại", "Đếm hồ sơ có lượt trong tháng đến ngày báo cáo và từng có lượt trước đầu tháng, chia cho số hồ sơ có lượt trong tháng. Mỗi hồ sơ tính một lần, bỏ khách lẻ và bán Gói. Khi tỷ lệ đổi, kiểm tra lịch sử còn thiếu. Đây không phải tỷ lệ giữ chân một nhóm khách hay phân hạng."],
  ["Cơ cấu dịch vụ", "Trong Báo cáo Dịch vụ, xem tỷ trọng thu từng nhóm trên tổng sau hoàn khi tổng dương và đối chiếu số lượt thực hiện. Khi nhiều lượt nhưng thu ít, kiểm tra Gói đã bán trước và khoản hoàn. Tỷ trọng thu chưa cho biết nhóm nào sinh lời."]
];

function guide(root) {
  for (const [title, body] of topics) {
    const topic = el("details", "card");
    topic.append(el("summary", "", title), el("p", "", body));
    root.append(topic);
  }
  const sources = el("details", "card");
  sources.append(el("summary", "", "Tham khảo công thức · SBA"),
    hint("https://www.sba.gov/counseling/plan-your-business/break-even-point-calculator/"),
    hint("https://legacy.sba.gov/business-guide/plan-your-business/calculate-your-startup-costs/break-even-point"));
  root.append(sources);
}

function editor(root, month, { row, revision }, previous, guard, navigate, toast) {
  const form = el("form", "card plan-editor");
  const costs = el("div", "fixed-costs");
  const sum = el("strong");
  const rate = input("text");
  rate.inputMode = "decimal";
  rate.required = true;
  const owner = moneyInput(), average = moneyInput();
  owner.required = average.required = false;
  function total() {
    let value = 0n;
    for (const control of costs.querySelectorAll("[data-money]")) {
      const n = parseMoney(control.value);
      if (!Number.isSafeInteger(n)) {
        sum.textContent = "Chưa đủ số tiền";
        return;
      }
      value += BigInt(n);
    }
    sum.textContent = "Tổng cố định · " + formatMoney(value);
  }
  function add(item) {
    const line = el("div", "plan-cost");
    line.dataset.id = item?.id || createId();
    const name = input("text", item?.label);
    name.required = true;
    name.maxLength = 120;
    const amount = moneyInput(item?.amount);
    const remove = btn("", "btn-text", () => {
      line.remove();
      if (!costs.childElementCount) add();
      guard.dirty = true;
      total();
    });
    remove.setAttribute("aria-label", "Xóa dòng");
    remove.innerHTML = icon("trash");
    line.append(field("Khoản chi", name), field("VND", amount), remove);
    costs.append(line);
    return name;
  }
  function fill(plan) {
    costs.replaceChildren();
    if (plan) plan.fixed.forEach(add);
    else add();
    rate.value = plan ? formatNumber(plan.rate / 100) : "";
    owner.value = plan?.owner != null ? formatNumber(plan.owner) : "";
    average.value = plan?.average != null ? formatNumber(plan.average) : "";
    total();
  }
  form.append(el("h3", "", monthLabel(month)));
  if (previous) form.append(btn("Dùng dự toán tháng trước", "btn-secondary", () => {
    const preview = [monthLabel(previous.month), ...previous.fixed.map(i => i.label + " · " + formatMoney(i.amount)),
      "Chi biến đổi · " + pct(previous.rate), "Công chủ · " + value(previous.owner),
      "Bình quân · " + value(previous.average), "Thay bản nháp? Chỉ ghi khi bấm Lưu."];
    if (!confirm(preview.join("\n"))) return;
    fill(previous);
    guard.dirty = true;
  }));
  form.append(el("strong", "", "Chi cố định mỗi tháng"), costs,
    btn("+ Thêm khoản chi", "btn-text", () => { guard.dirty = true; add().focus(); total(); }), sum,
    hint("Quy đổi khoản định kỳ về tháng. Nếu không có chi cố định, ghi rõ tên và nhập 0."),
    field("Chi biến đổi (% doanh thu dịch vụ)", rate),
    field("Công chủ mong muốn (VND, tùy chọn)", owner),
    hint("Bỏ trống phần đã tính trong chi cố định."),
    field("Doanh thu dự kiến / lượt (VND, tùy chọn)", average),
    hint("Tham khảo thực thu bình quân / lượt. Cân nhắc ảnh hưởng của Gói trả trước."));
  fill(row?.value);
  form.oninput = () => { guard.dirty = true; total(); };
  const error = el("p", "form-error");
  error.setAttribute("role", "alert");
  async function commit(plan) {
    if (guard.busy) return;
    guard.busy = form.inert = true;
    try {
      await savePlan(month, plan, revision);
    } catch (e) {
      error.textContent = e.message;
      error.scrollIntoView({ block: "center" });
      return;
    } finally { guard.busy = form.inert = false; }
    guard.dirty = false;
    navigate("resume");
    toast(plan ? "Đã lưu dự toán" : "Đã xóa dự toán");
  }
  if (row) form.append(btn("Xóa dự toán", "btn-text text-danger", () => {
    if (confirm("Xóa dự toán " + monthLabel(month) + " và bỏ bản nháp?")) commit(null);
  }));
  const save = btn("Lưu", "btn-primary");
  save.type = "submit";
  form.append(error, actionDock(btn("Hủy", "btn-secondary", () => navigate("resume")), save));
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const fixed = [...costs.children].map(line => ({
        id: line.dataset.id, label: line.querySelector("input").value.trim(),
        amount: parseMoney(line.querySelector("[data-money]").value)
      }));
      const plan = { version: 1, month, fixed, rate: parseRate(rate.value),
        owner: parseMoney(owner.value), average: parseMoney(average.value) };
      const { total } = project(plan);
      if ((row || !total || !plan.rate) && !confirm("Lưu dự toán " + monthLabel(month) +
        "?\nChi cố định " + formatMoney(total) + " · Chi biến đổi " + pct(plan.rate))) return;
      commit(plan);
    } catch (e) { error.textContent = e.message; error.scrollIntoView({ block: "center" }); }
  };
  root.append(form);
}

export function renderHealth(main, route, options, navigate, toast) {
  let { month } = options;
  const root = el("section", "screen health");
  const titles = { health: "Sức khỏe kinh doanh", guide: "Cẩm nang", plan: "Thiết lập dự toán" };
  const heading = el("div", "screen-heading");
  const title = el("h2", "", titles[route]);
  title.dataset.workspaceTitle = "";
  const back = btn("", "", () => navigate("resume"));
  back.dataset.workspaceBack = "";
  heading.append(title, back);
  root.append(heading);
  main.replaceChildren(root);
  const guard = () => !guard.busy && (!guard.dirty || confirm("Bỏ thay đổi dự toán chưa lưu?"));
  guard.context = () => ({ month });
  const content = el("div", "health-body");
  let request = 0;
  async function load() {
    const token = ++request;
    content.textContent = "Đang tải…";
    try {
      const [plan, data] = await Promise.all([planState(month), route === "plan" ? earlierPlan(month)
        : readReport({ date: month + "-01", health: true })]);
      if (!root.isConnected || token !== request) return;
      content.replaceChildren();
      if (route === "plan") editor(content, month, plan, data, guard, navigate, toast);
      else summary(content, plan.row, data);
    } catch { content.textContent = "Không đọc được dữ liệu tháng này. Hãy mở lại."; }
  }
  if (route === "guide") {
    guide(root);
    const topics = [...root.querySelectorAll("details")];
    topics.forEach((topic, i) => { topic.open = !!options.open?.[i]; });
    guard.context = () => ({ month, open: topics.map(topic => topic.open) });
    return guard;
  }
  if (route === "health") {
    const controls = el("div", "rp-filter");
    const bar = el("div", "rp-row kpi-month");
    function tool(label, glyph, action) {
      const button = btn("", "icon-button", action);
      button.setAttribute("aria-label", label);
      button.innerHTML = icon(glyph);
      return button;
    }
    const picker = input("month", month);
    picker.min = "1000-01";
    picker.max = "9998-12";
    picker.setAttribute("aria-label", "Tháng dự toán");
    const label = el("label");
    function select(next) {
      if (next >= picker.min && next <= picker.max && /^\d{4}-(0[1-9]|1[0-2])$/.test(next)) month = next;
      picker.value = month;
      label.replaceChildren(monthLabel(month).slice(6), picker);
      prev.disabled = month === picker.min;
      after.disabled = month === picker.max;
      guard.ready = load();
    }
    function shift(step) {
      const { selected } = reportPeriod({ date: month + "-01" });
      select(shiftDay(step < 0 ? selected.start : selected.end, step).slice(0, 7));
    }
    picker.onchange = () => select(picker.value);
    const prev = tool("Tháng trước", "back", () => shift(-1));
    const after = tool("Tháng sau", "next", () => shift(1));
    bar.append(prev, label, after, tool("Cẩm nang", "guide", () => navigate("guide", { month })),
      tool("Thiết lập dự toán", "sliders", () => navigate("plan", { month })));
    controls.append(bar);
    root.append(controls, content);
    select(month);
  } else {
    root.append(content);
    guard.ready = load();
  }
  return guard;
}
