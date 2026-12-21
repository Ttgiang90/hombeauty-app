import { actionDock, icon } from "../icons.js";
import { moneyInput, parseMoney } from "../money.js";
import { project, parseRate, ownerCoverage } from "../plan.js";
import { percentage, value } from "../report-format.js";
import { planState, savePlan } from "../services/plans.js";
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
      const plan = (await planState()).row;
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
    plan.append(el("strong", "", "Chưa thiết lập"), hint("Chạm biểu tượng thanh trượt để thiết lập kinh doanh."));
  } else {
    const estimate = project(row.value);
    const { total, ownerGoal, margin, breakEven, target, breakVisits, targetVisits } = estimate;
    plan.append(el("h3", "", "Hòa vốn vận hành dự kiến"), el("strong", "", formatMoney(breakEven)));
    progress(plan, report, breakEven);
    if (breakVisits !== null) metric(plan, "Lượt dự kiến để hòa vốn", formatNumber(breakVisits));
    if (target !== null) {
      metric(plan, "Đủ vận hành và công chủ", formatMoney(target));
      if (targetVisits !== null) metric(plan, "Lượt dự kiến để đạt mục tiêu", formatNumber(targetVisits));
    }
    if (ownerGoal && report.current?.finance.hasData) {
      const covered = ownerCoverage(estimate, report.current.finance.revenue);
      metric(plan, "Đáp ứng công chủ dự kiến", formatMoney(covered) + " / " + formatMoney(ownerGoal));
    }
    if (estimate.savings) metric(plan, "Tích lũy sau công chủ", formatMoney(estimate.savings));
    metric(plan, "Vận hành cố định", formatMoney(total));
    metric(plan, "Tỷ lệ chi biến đổi", pct(row.value.rate));
    metric(plan, "Biên đóng góp dự kiến", pct(margin));
    plan.append(hint("Thực thu sau hoàn trừ chi biến đổi dự kiến, bù vận hành trước rồi mới tính công chủ. Đây là dự toán, không phải số dư."));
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
  ["Hòa vốn vận hành và công chủ", "Chia chi cố định vận hành cho biên đóng góp dạng thập phân, làm tròn lên đồng. Ví dụ 8 triệu chia 0,85 cần 9.411.765 đồng. Rà lại khi tiền thuê đổi. Mốc này loại trừ các dòng công chủ. Thực thu vượt mốc chỉ để tham chiếu."],
  ["Mục tiêu doanh thu và KPI", "Cộng công chủ vào chi vận hành rồi chia cho biên đóng góp, làm tròn lên. Lấy số lớn hơn giữa mục tiêu công chủ và tổng các dòng công chủ. Tích lũy được xét sau hai mốc này. Dùng để cân nhắc kế hoạch khi kỳ vọng thu nhập đổi. KPI ở Thu chi là mục tiêu thực thu tự đặt riêng, cả hai đều không bảo đảm thu nhập."],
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

function editor(root, { row, revision }, guard, navigate, toast) {
  const form = el("form", "card plan-editor");
  const costs = el("div", "fixed-costs");
  const sum = el("strong");
  const rate = input("text");
  rate.inputMode = "decimal";
  rate.required = true;
  const owner = moneyInput(), average = moneyInput();
  owner.required = average.required = false;
  function total() {
    let value = 0n, pay = 0n, savings = 0n;
    for (const control of costs.querySelectorAll("[data-money]")) {
      const n = parseMoney(control.value);
      if (!Number.isSafeInteger(n)) {
        sum.textContent = "Chưa đủ số tiền";
        return;
      }
      const kind = control.closest(".plan-cost").querySelector("select").value;
      if (kind === "owner") pay += BigInt(n);
      else if (kind === "savings") savings += BigInt(n);
      else value += BigInt(n);
    }
    sum.textContent = "Vận hành " + formatMoney(value) + " · Công chủ " + formatMoney(pay) + " · Tích lũy " + formatMoney(savings);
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
    const kind = el("select");
    kind.setAttribute("aria-label", "Phân loại chi phí");
    kind.add(new Option("Vận hành bắt buộc", "operating"));
    kind.add(new Option("Tiền công chủ salon", "owner"));
    kind.add(new Option("Tích lũy và tái đầu tư", "savings"));
    kind.value = item?.kind ?? "operating";
    line.append(field("Khoản chi", name), field("VND", amount), remove, kind);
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
  form.append(el("strong", "", "Chi cố định mỗi tháng"), costs,
    btn("+ Thêm khoản chi", "btn-text", () => { guard.dirty = true; add().focus(); total(); }), sum,
    hint("Quy đổi về tháng. Đặt hạn thanh toán cho chi vận hành trong Thiết lập ví → Khoản cần thanh toán."),
    field("Chi biến đổi (% doanh thu dịch vụ)", rate),
    field("Công chủ mong muốn (tổng, tùy chọn)", owner),
    hint("Lấy số lớn hơn giữa mục tiêu và tổng các dòng công chủ để tránh tính trùng."),
    field("Doanh thu dự kiến / lượt (VND, tùy chọn)", average),
    hint("Tham khảo thực thu bình quân / lượt. Cân nhắc ảnh hưởng của Gói trả trước."));
  fill(row?.value);
  form.oninput = form.onchange = () => { guard.dirty = true; total(); };
  const error = el("p", "form-error");
  error.setAttribute("role", "alert");
  async function commit(plan) {
    if (guard.busy) return;
    guard.busy = form.inert = true;
    try {
      await savePlan(plan, revision);
    } catch (e) {
      error.textContent = e.message;
      error.scrollIntoView({ block: "center" });
      return;
    } finally { guard.busy = form.inert = false; }
    guard.dirty = false;
    navigate("resume");
    toast(plan ? "Đã lưu thiết lập" : "Đã xóa thiết lập");
  }
  if (row) form.append(btn("Xóa thiết lập", "btn-text text-danger", () => {
    if (confirm("Xóa thiết lập cho mọi tháng và bỏ bản nháp?")) commit(null);
  }));
  const save = btn("Lưu", "btn-primary");
  save.type = "submit";
  form.append(error, actionDock(btn("Hủy", "btn-secondary", () => navigate("resume")), save));
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const fixed = [...costs.children].map(line => ({
        id: line.dataset.id, label: line.querySelector("input").value.trim(),
        amount: parseMoney(line.querySelector("[data-money]").value),
        ...(line.querySelector("select").value === "operating" ? {} : {kind:line.querySelector("select").value})
      }));
      const plan = { version: 2, fixed, rate: parseRate(rate.value),
        owner: parseMoney(owner.value), average: parseMoney(average.value) };
      const { total, ownerGoal } = project(plan);
      if ((row || !total || !plan.rate) && !confirm("Lưu thiết lập cho mọi tháng" +
        "?\nVận hành " + formatMoney(total) + " · Công chủ " + formatMoney(ownerGoal) + " · Chi biến đổi " + pct(plan.rate))) return;
      commit(plan);
    } catch (e) { error.textContent = e.message; error.scrollIntoView({ block: "center" }); }
  };
  root.append(form);
}

export function renderHealth(main, route, options, navigate, toast) {
  let { month } = options;
  const root = el("section", "screen health");
  const titles = { health: "Sức khỏe kinh doanh", guide: "Cẩm nang", plan: "Thiết lập kinh doanh" };
  const heading = el("div", "screen-heading");
  const title = el("h2", "", titles[route]);
  title.dataset.workspaceTitle = "";
  const back = btn("", "", () => navigate("resume"));
  back.dataset.workspaceBack = "";
  heading.append(title, back);
  root.append(heading);
  main.replaceChildren(root);
  const guard = () => !guard.busy && (!guard.dirty || confirm("Bỏ thay đổi thiết lập chưa lưu?"));
  guard.context = () => ({ month });
  const content = el("div", "health-body");
  let request = 0;
  async function load() {
    const token = ++request;
    content.textContent = "Đang tải…";
    try {
      const [plan, data] = await Promise.all([planState(),
        route === "plan" ? null
        : readReport({ date: month + "-01", health: true })]);
      if (!root.isConnected || token !== request) return;
      content.replaceChildren();
      if (route === "plan") editor(content, plan, guard, navigate, toast);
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
    picker.setAttribute("aria-label", "Tháng báo cáo");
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
      tool("Thiết lập kinh doanh", "sliders", () => navigate("plan", { month })));
    controls.append(bar);
    root.append(controls, content);
    select(month);
  } else {
    root.append(content);
    guard.ready = load();
  }
  return guard;
}
