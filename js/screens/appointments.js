import { dateValue, dateTimeField, timeValue } from "./date-time.js";
import { readBenefits } from "../services/benefits.js";
import { giftSelect } from "./benefits.js";
import { getById } from "../db.js";
import { editableCustomer, profileButton, appendReminder } from "./customer-editor.js";
import { appointmentPreview, copyWithFallback } from "./messages.js";
import { savedAppointmentText } from "../services/assistant.js";
import { CONFIG } from "../config.js";
import { actionDock, icon, lightAction, withFaceMark } from "../icons.js";
import { cards } from "../services/cards.js";
import { maintenance } from "../services/finance-maintenance.js";
import { today, formatDate, formatMoney } from "../utils.js";
import { appointments } from "../services/appointments.js";
import { listCustomers } from "../services/customers.js";
import { getActiveCatalog } from "../services/catalog.js";
import { el, btn, field, input, optionalField, dayField, buildCustomerPicker, buildServicePicker } from "./finance.js";

const statuses = { pending: "Chờ phục vụ", completed: "Hoàn thành", cancelled: "Đã hủy" };
const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

// Use UTC arithmetic on Vietnam business dates, independent of device timezone.
function shift(date, days) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + days);
  if (value.getUTCFullYear() < 1 || value.getUTCFullYear() > 9999) return null;
  return value.toISOString().slice(0, 10);
}

function monthLength(first) {
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return last.getUTCDate();
}

function dayTitle(day) {
  const name = ["Chủ nhật","Thứ Hai","Thứ Ba","Thứ Tư","Thứ Năm","Thứ Sáu","Thứ Bảy"][new Date(day).getUTCDay()];
  return name + ", " + formatDate(day).slice(0,5);
}

function serviceLabel(item) {
  const group = item.groupNameSnapshot?.trim();
  const name = item.serviceNameSnapshot;
  const repeated = group && name?.toLocaleLowerCase("vi").includes(group.toLocaleLowerCase("vi"));
  return [repeated ? null : group, name, item.variantNameSnapshot]
    .filter(Boolean).join(" · ");
}

export function renderAppointments(main, route, options, navigate, toast) {
  const root = el("section", "screen appointments");
  main.replaceChildren(root);
  const profile = options?.customerId;
  let date = options?.date || today();
  let collapsed = options?.collapsed ?? false;
  let listScroll = options?.listScroll ?? 0;
  let profiles = new Map();
  let packagesById = new Map();
  let detailId;
  let resumeId = options?.detailId;
  let subview;
  canLeave.context = () => ({ ...options, date, weekly, collapsed, listScroll, detailId, subview: dirty ? null : subview });
  let weekly = options?.weekly ?? false;
  let dirty = false;
  let saving = false;
  let generation = 0;

  function canLeave() {
    return !saving && (!dirty || confirm("Bỏ thay đổi chưa lưu?"));
  }

  function exit() {
    if (profile) navigate("customers", { customerId: profile });
    else navigate(options?.returnRoute || "appointments");
  }

  function heading(title, back) {
    generation++;
    subview = null;
    dirty = false;
    const bar = el("div", "screen-heading");
    bar.append(el("h2", "screen-title", title));
    if (back) {
      const button = btn("‹ Quay lại", "btn-text", back);
      button.dataset.workspaceBack = "";
      bar.append(button);
    }
    if (back) bar.firstChild.dataset.workspaceTitle = "";
    root.replaceChildren(...(back ? [bar] : []));
    window.scrollTo(0, 0);
  }

  async function load(request, display) {
    const current = generation;
    const message = el("p", "text-secondary", "Đang tải…");
    root.append(message);
    try {
      const data = await request;
      if (current !== generation || !root.isConnected) return;
      message.remove();
      display(...data);
    } catch {
      if (!message.isConnected && generation === current) root.append(message);
      message.textContent = "Không thể tải lịch hẹn. Vui lòng thử lại.";
    }
  }

  async function write(operation) {
    if (saving) return;
    saving = true;
    root.inert = true;
    try {
      const saved = await operation();
      if (date !== saved.businessDate) listScroll = 0;
      date = saved.businessDate;
      if (route === "book") {
        saving = dirty = false;
        navigate("appointments", { date, customerId: profile });
      } else week();
      toast(saved.status === "cancelled" ? "Đã hủy lịch" : "Đã lưu lịch hẹn");
    } catch (error) {
      toast(error.message || "Không thể lưu lịch hẹn", true);
    } finally {
      root.inert = false;
      saving = false;
    }
  }

  function week() {
    detailId = null;
    const back = profile || options?.returnRoute ? exit : null;
    heading("Lịch hẹn", resumeId ? () => {
      resumeId = null;
      week();
    } : back);
    const monday = shift(date, -((new Date(date).getUTCDay() + 6) % 7));
    const weekDays = weekdays.map((_, i) => shift(monday, i));
    const month = !weekly && !collapsed;
    const first = date.slice(0,7) + "-01";
    const days = month ? Array.from({length:monthLength(first)}, (_,i) => shift(first,i)) : weekDays;
    const groups = new Map();
    let jumpToSelection = false;
    const select = day => {
      date = day;
      week();
    };
    const controls = el("div", "screen-heading agenda-navigation");
    const targetDay = direction => shift(date, direction * (weekly ? 7 : 1));
    function arrow(direction) {
      const button = btn("", "btn-secondary", () => {
        const target = targetDay(direction);
        if (target) select(target);
      });
      button.innerHTML = icon(direction < 0 ? "back" : "next");
      button.setAttribute("aria-label", (weekly ? "Tuần" : "Ngày") + (direction < 0 ? " trước" : " sau"));
      return button;
    }
    const previous = arrow(-1);
    const next = arrow(1);
    function updateArrows() {
      previous.disabled = !targetDay(-1);
      next.disabled = !targetDay(1);
    }
    updateArrows();
    controls.append(previous);
    if (weekly) {
      const sunday = weekDays[6] || "9999-12-31";
      const start = monday.slice(0,4) === sunday.slice(0,4) ? formatDate(monday).slice(0,5) : formatDate(monday);
      controls.append(el("strong","agenda-range",start + " – " + formatDate(sunday)));
    } else {
      const picker = input("month",date.slice(0,7));
      picker.min = "0001-01";
      picker.max = "9999-12";
      picker.setAttribute("aria-label","Chọn tháng");
      picker.onchange = () => {
        if (!picker.value || !picker.validity.valid) return;
        const start = picker.value + "-01";
        select(shift(start, Math.min(Number(date.slice(-2)),monthLength(start)) - 1));
      };
      const title = el("label","entry-day","Tháng " + first.slice(5,7) + "/" + first.slice(0,4));
      title.append(picker);
      const toggle = btn("", "btn-text", () => {
        collapsed = !collapsed;
        week();
      });
      toggle.innerHTML = icon(month ? "up" : "down");
      toggle.dataset.monthToggle = "";
      toggle.setAttribute("aria-label",month ? "Thu gọn lịch tháng" : "Mở rộng lịch tháng");
      toggle.setAttribute("aria-expanded",month);
      controls.append(title,toggle);
    }
    controls.append(next);
    const grid = el("div", "appointment-week");
    if (weekly) grid.classList.add("agenda-week");
    if (month) {
      grid.classList.add("month-grid");
      grid.append(...weekdays.map(label => el("strong", "text-secondary", label)));
      for (let i = (new Date(first).getUTCDay() + 6) % 7; i; i--) grid.append(el("span"));
    }
    function jump(day) {
      const group = groups.get(day);
      if (group) group.scrollIntoView({block:"start"});
      else toast("Không có lịch " + formatDate(day) + ". Chọn Ngày để xem.");
    }
    const buttons = days.map((day, i) => {
      if (!day) return el("span");
      const button = btn(month ? "" : weekdays[i], "appointment-day", () => {
        if (!weekly) return select(day);
        date = day;
        updateArrows();
        buttons.forEach((node,index) => node.setAttribute("aria-pressed",days[index] === date));
        if (grid.hasAttribute("aria-busy")) jumpToSelection = true;
        else jump(day);
      });
      button.append(el("strong", "", day.slice(-2)));
      if (weekly) button.append(el("small","agenda-count"));
      button.setAttribute("aria-label", formatDate(day));
      button.setAttribute("aria-pressed", day === date);
      if (day === today()) button.setAttribute("aria-current", "date");
      return button;
    });
    grid.append(...buttons);
    grid.setAttribute("aria-busy","true");
    const actions = el("div", "screen-heading");
    const modes = el("div", "profile-actions");
    for (const [label, value] of [["Ngày", false], ["Tuần", true]]) {
      const mode = btn(label, weekly === value ? "btn-primary" : "btn-secondary", () => {
        weekly = value;
        week();
      });
      mode.setAttribute("aria-pressed", weekly === value);
      modes.append(mode);
    }
    actions.append(btn("Hôm nay", "btn-text", () => select(today())), modes);
    const book = btn("Đặt lịch", "btn-primary", () => editor(null, week));
    book.insertAdjacentHTML("afterbegin", icon("book"));
    root.append(actions, controls, grid, actionDock(book));
    load(Promise.all([
      appointments.listAppointments({ from: days[0], to: days.at(-1) || "9999-12-31" }).then(async rows => {
        const selected = weekly ? rows : rows.filter(row => row.businessDate === date);
        const ids = new Set(selected.map(row => row.plannedCardId).filter(Boolean));
        const packages = await Promise.all([...ids].map(async id => {
          try { return [id, await getById("cards", id)]; }
          catch { return [id, null]; }
        }));
        return { rows, selected, packages };
      }), listCustomers()
    ]), ({rows, selected, packages}, customers) => {
      packagesById = new Map(packages);
      profiles = new Map(customers.map(c => [c.id, c]));
      const names = new Map(customers.map(c => [c.id, c.name]));
      const counts = new Map();
      for (const row of rows) {
        if (!weekly && row.status === "cancelled") continue;
        counts.set(row.businessDate,(counts.get(row.businessDate) ?? 0) + 1);
      }
      days.forEach((day,i) => {
        const count = counts.get(day);
        if (!count) return;
        if (weekly) buttons[i].lastChild.textContent = count;
        else buttons[i].classList.add("has-booking");
        buttons[i].setAttribute("aria-label",formatDate(day) + " · " + count + " lịch");
      });
      // The service returns chronological rows. Keep cancelled visits in their
      // time slots in the weekly list, and at the bottom of a single day.
      if (!weekly) selected.sort((a,b) => Number(a.status === "cancelled") - Number(b.status === "cancelled"));
      const pending = selected.filter(row => row.status === "pending");
      const completed = selected.filter(row => row.status === "completed");
      const stats = el("div", "agenda-stats");
      stats.append(el("strong", "", (weekly ? "" : dayTitle(date) + " · ") + selected.length + " lịch"),
        el("span", "", pending.length + " chờ phục vụ"),
        el("span", "", completed.length + " hoàn thành"),
        el("span", "", (selected.length - pending.length - completed.length) + " đã hủy"));
      root.append(stats);
      if (!selected.length) root.append(el("p", "card text-secondary",
        weekly ? "Chưa có lịch hẹn trong tuần." : "Chưa có lịch hẹn trong ngày."));
      if (resumeId) {
        const resume = selected.find(row => row.id === resumeId);
        resumeId = null;
        if (!resume) return week();
        detailId = resume.id;
        if (options.subview === "edit" && resume.status === "pending" && !resume.transactionId) return editor(resume, week);
        return detail(resume, resume.guestName || names.get(resume.customerId) || "Hồ sơ không khả dụng", options.subview);
      }
      const entries = new Map();
      function highlight() {
        const time = new Intl.DateTimeFormat("en-GB", {
          timeZone: CONFIG.TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
        }).format();
        const now = today() + time;
        const next = pending.find(row => row.businessDate + row.startTime >= now);
        for (const [row, badge] of entries) badge.hidden = row !== next;
      }
      for (const row of selected) {
        if (weekly && !groups.has(row.businessDate)) {
          const title = el("h3","agenda-group",dayTitle(row.businessDate) + " · " + counts.get(row.businessDate) + " lịch");
          groups.set(row.businessDate,title);
          root.append(title);
        }
        const name = row.guestName || names.get(row.customerId) || "Hồ sơ không khả dụng";
        const item = el("article", "card appointment-row " + row.status);
        item.onclick = event => {
          if (!event.target.closest("button")) detail(row, name);
        };
        const badge = el("span", "badge", "Sắp tới");
        entries.set(row, badge);
        const nodes = summary(row, name);
        nodes[0].firstElementChild.after(badge);
        item.append(...nodes);
        root.append(withCopies(item, row));
      }
      highlight();
      grid.removeAttribute("aria-busy");
      if (jumpToSelection) jump(date);
      else if (listScroll) {
        window.scrollTo(0,listScroll);
        listScroll = 0;
      }
      const timer = setInterval(() => {
        if (!grid.isConnected) clearInterval(timer);
        else highlight();
      }, 30000);
    });
  }

  function withCopies(content, row, detail = false) {
    if (row.status !== "pending" || row.transactionId) return content;
    const tools = el("div", "appointment-copy");
    if (detail) tools.append(lightAction("Tin nhắn", "message", () => appointmentPreview(row)));
    for (const [id, glyph, label] of [["confirm", "check", "Sao chép xác nhận lịch hẹn"],
        ["remind", "bell", "Sao chép nhắc lịch hẹn"]]) {
      const button = btn("", "btn-text", () => copyWithFallback(() => savedAppointmentText(row.id, id), toast));
      button.innerHTML = icon(glyph);
      button.setAttribute("aria-label", label);
      tools.append(button);
    }
    const target = detail ? content : content.querySelector(".appointment-customer");
    target.append(tools);
    return content;
  }

  function returnToList() {
    navigate("appointments", { ...options, date, weekly, collapsed, listScroll, detailId: null, subview: null });
  }

  function income(row) {
    navigate("income", {
      appointment: row, returnRoute: "appointments", initialDate: row.businessDate,
      initialCustomerId: row.customerId, onBack: returnToList
    });
  }

  function usePackage(row, card) {
    navigate("use-card", { id: card.id, appointment: row, onBack: returnToList, ownerId: card.customerId });
  }

  async function serve(row, name, button) {
    if (!detailId) listScroll = window.scrollY;
    if (row.status === "completed") return detail(row, name, "transaction");
    if (!row.plannedCardId) return income(row);
    button.disabled = true;
    try {
      const card = await cards.getCard(row.plannedCardId, row.businessDate);
      if (!button.isConnected || main.hidden) return;
      if (card?.customerId === row.customerId && card.effectiveStatus === "active" &&
          card.purchaseDate <= row.businessDate) return usePackage(row, card);
      detail(row, name);
    } catch {
      if (button.isConnected) toast("Không kiểm tra được gói đã đặt", true);
    } finally { button.disabled = false; }
  }

  function summary(row, name, onSaved) {
    const top = el("div", "screen-heading");
    const status = btn("", "appointment-status", () => serve(row, name, status));
    status.append(statusPill(row.status));
    status.disabled = row.status === "cancelled" || (row.status === "completed" && !row.transactionId);
    const time = el("div", "appointment-time");
    time.append(el("strong", "", row.startTime));
    if (onSaved) time.append(el("small", "text-secondary", formatDate(row.businessDate)));
    top.append(time, status);
    const customer = profiles.get(row.customerId);
    const identity = withFaceMark(el("strong", "", name), customer);
    let owner = identity;
    if (!onSaved) {
      owner = btn("", "appointment-open", () => detail(row, name));
      owner.append(identity);
    } else if (customer) owner = editableCustomer(customer, { onSaved });
    const customerLine = el("div", "appointment-customer");
    customerLine.append(owner);
    if (!onSaved && customer) customerLine.append(profileButton(row.customerId));
    const nodes = [top, customerLine];
    if (row.plannedCardId) {
      const card = packagesById.get(row.plannedCardId);
      nodes.push(el("span", "planned-package", "Gói đã đặt · " + (card ? serviceLabel(card) : "Không khả dụng")));
    }
    if (row.plannedGiftId) nodes.push(el("span","planned-package","Quà dự kiến · "+row.plannedGiftName));
    for (const item of row.plannedServices) nodes.push(el("span", "", serviceLabel(item)));
    if (row.note) nodes.push(el("span", "text-secondary", row.note));
    return nodes;
  }

  function detail(row, name, resumeView) {
    if (!detailId) listScroll = window.scrollY;
    detailId = row.id;
    heading("Chi tiết lịch hẹn", week);
    const box = el("div", "card appointment-row " + row.status);
    const refreshChoices = [];
    box.append(...summary(row, name, () => {
      for (const refresh of refreshChoices) refresh();
    }));
    root.append(withCopies(box, row, true));
    if (row.status === "completed" && row.transactionId) {
      const transactionView = () => {
        heading("Giao dịch phục vụ", () => detail(row, name));
        subview = "transaction";
        load(Promise.all([maintenance.getRecord("income", row.transactionId), listCustomers()]),
          ({ transaction, items }, customers) => {
            if (transaction.deletedAt || transaction.appointmentId !== row.id || transaction.type !== "service") {
              root.append(el("p", "", "Liên kết đã thay đổi. Vui lòng tải lại lịch."));
              return;
            }
            const owner = customers.find(c => c.id === transaction.customerId);
            root.append(el("h3", "", formatDate(transaction.businessDate)),
              owner ? editableCustomer(owner, {
                prefix: transaction.cardId ? "Chủ gói · " : "",
                onSaved: saved => profiles.set(saved.id, saved)
              }) : el("p", "", transaction.customerId ? "Hồ sơ không khả dụng" : "Khách lẻ"));
            for (const item of items) root.append(el("p", "", serviceLabel(item) + " × " + item.quantity));
            root.append(el("strong", "", "Thực thu " + formatMoney(transaction.receivedAmount)));
          });
      };
      if (resumeView === "transaction") return transactionView();

    }
    if (row.status !== "pending" || row.transactionId) return;
    root.append(btn(row.plannedCardId ? "Ghi thu không dùng gói" : "Ghi thu", "btn-secondary", () => income(row)));
    load(Promise.all([cards.listCards(row.businessDate), listCustomers()]), (list, customers) => {
      const owners = new Map(customers.map(c => [c.id, c]));
      const choices = list.filter(card => card.effectiveStatus === "active" &&
        card.purchaseDate <= row.businessDate && owners.has(card.customerId));
      const preferred = choices.find(c => c.id === row.plannedCardId && c.customerId === row.customerId);
      if (preferred) {
        box.querySelector(".planned-package").append(" · Còn " + preferred.remainingSessions + " lượt");
      } else if (row.plannedCardId) {
        box.after(el("p", "text-primary", "Gói đã đặt không còn khả dụng."));
      }
      if (!choices.some(c => c !== preferred)) return;
      const panel = el("details");
      panel.append(el("summary", "btn-secondary", "Sử dụng gói"));
      const shared = el("details");
      shared.append(el("summary", "btn-text", "Chọn chủ gói dùng chung"));
      for (const card of choices) {
        if (card === preferred) continue;
        const owner = owners.get(card.customerId);
        const target = owner.id === row.customerId ? panel : shared;
        const choice = btn("", "btn-text btn-block", () =>
          usePackage(row, card));
        function refresh() {
          const profile = profiles.get(owner.id) ?? owner;
          const label = withFaceMark(el("span", "", profile.name), profile);
          appendReminder(label, profile);
          label.append(" · " + serviceLabel(card) + " · Còn " + card.remainingSessions +
            " lượt · Mua " + formatDate(card.purchaseDate));
          choice.replaceChildren(label);
        }
        refresh();
        if (owner.id === row.customerId) refreshChoices.push(refresh);
        target.append(choice);
      }
      if (shared.childElementCount > 1) panel.append(shared);
      box.after(panel);
    });
    root.append(
      btn("Sửa lịch", "btn-primary", () => editor(row, week)),
      btn("Hủy lịch", "btn-secondary", () => {
        if (!saving && confirm("Hủy lịch hẹn này?")) {
          write(() => appointments.cancelAppointment(row.id, row.updatedAt));
        }
      })
    );
  }

  function editor(row, back) {
    heading(row ? "Sửa lịch hẹn" : "Đặt lịch", () => {
      if (route === "book" || canLeave()) back();
    });
    subview = "edit";
    load(Promise.all([listCustomers(), getActiveCatalog(),readBenefits()]), (customers, catalog, perks) => {
      const operationId = crypto.randomUUID();
      const form = el("form", "card");
      const customer = buildCustomerPicker(form, customers, row ? row.customerId : profile,
        { required: true, namedGuest: true });
      const guest = input("text", row?.guestName || "");
      guest.maxLength = 200;
      const guestField = optionalField("Hoặc nhập tên khách chưa có hồ sơ", guest);
      function syncGuest() {
        guestField.hidden = Boolean(customer());
        guest.required = !customer();
      }
      syncGuest();
      form.addEventListener("change", event => {
        syncGuest();
        if (event.target === form && !customer()) guestField.open = true;
      });
      const day = input("date", row?.businessDate || date);
      const time = input("time", row?.startTime || "");
      day.required = time.required = true;
      day.min = "0001-01-01";
      day.max = "9999-12-31";
      const warning = el("p", "text-primary");
      warning.setAttribute("role", "status");
      let check = 0;
      async function checkTime() {
        const request = ++check;
        warning.textContent = "";
        if (!dateValue(day) || !timeValue(time)) return;
        try {
          const pending = await appointments.listAppointments({ businessDate: dateValue(day), status: "pending" });
          if (request === check && pending.some(other => other.id !== row?.id && other.startTime === timeValue(time))) {
            warning.textContent = "Trùng giờ với lịch chờ phục vụ. Bạn vẫn có thể lưu.";
          }
        } catch {
          if (request === check) warning.textContent = "Không kiểm tra được lịch trùng giờ.";
        }
      }
      day.oninput = time.oninput = checkTime;
      checkTime();
      const chosen = el("div", "appointment-services");
      const when = el("div", "booking-time");
      when.append(dayField("Ngày hẹn", day), dateTimeField("Giờ hẹn", time));
      form.append(guestField, when, warning, chosen);
      const packageSelect = el("select");
      const packageField = field("Sử dụng gói · Chọn thêm dịch vụ ngoài gói bên dưới", packageSelect);
      const gifts = giftSelect(perks,day,customer,row?.plannedGiftId ?? options?.giftId);
      chosen.before(packageField,gifts.box);
      let generation = 0;
      let selectedPackage = row?.plannedCardId || options?.cardId || "";
      packageSelect.onchange = () => { selectedPackage = packageSelect.value; };
      async function packages() {
        const preselect = selectedPackage;
        const request = ++generation;
        packageField.hidden = true;
        packageSelect.replaceChildren(new Option("Không dùng gói", ""));
        if (!customer() || !dateValue(day)) return;
        try {
          const list = await cards.listCustomerCards(customer(), dateValue(day));
          if (request !== generation) return;
          for (const card of list) {
            if (card.customerId === customer() && card.purchaseDate <= dateValue(day) && card.effectiveStatus === "active") {
              packageSelect.add(new Option(serviceLabel(card) + " · Còn " + card.remainingSessions + " lượt", card.id));
            }
          }
          if (preselect && !Array.from(packageSelect.options).some(o => o.value === preselect)) {
            packageSelect.add(new Option("Gói không khả dụng · Vui lòng chọn lại", preselect));
          }
          packageSelect.value = preselect || "";
          packageField.hidden = packageSelect.length === 1;
        } catch {
          if (request === generation) toast("Không tải được gói dịch vụ", true);
        }
      }
      form.addEventListener("change", e => { if (e.target === form) { selectedPackage = ""; gifts.update(); packages(); } });
      day.addEventListener("change", () => packages());
      packages();
      const services = [...(row?.plannedServices || [])];
      function refresh() {
        chosen.replaceChildren();
        services.forEach((item, index) => {
          const line = el("div", "screen-heading");
          line.append(el("span", "", serviceLabel(item)), btn("Bỏ", "btn-text", () => {
            services.splice(index, 1);
            dirty = true;
            refresh();
          }));
          chosen.append(line);
        });
      }
      refresh();
      buildServicePicker(form, catalog, choice => {
        services.push({ serviceId: choice.serviceId, variantId: choice.variantId,
          groupNameSnapshot: choice.groupName, serviceNameSnapshot: choice.title });
        dirty = true;
        refresh();
      }, { planned: true });
      const note = el("textarea");
      note.value = row?.note || "";
      const save = btn("Lưu lịch hẹn", "btn-primary btn-block");
      save.type = "submit";
      form.append(optionalField("Ghi chú (tùy chọn)", note), actionDock(save));
      form.oninput = form.onchange = () => { dirty = true; };
      form.onsubmit = event => {
        event.preventDefault();
        const values = { operationId, plannedGiftId:gifts.read().giftId || null, plannedCardId: selectedPackage || null,
          customerId: customer(), guestName: customer() ? null : guest.value,
          businessDate: dateValue(day), startTime: timeValue(time), note: note.value,
          plannedServices: services.map(({ serviceId, variantId }) => ({ serviceId, variantId }))
        };
        write(() => row
          ? appointments.editAppointment(row.id, { ...values, expectedUpdatedAt: row.updatedAt })
          : appointments.createAppointment(values));
      };
      root.append(form);
    });
  }

  if (route === "book") editor(null, exit);
  else week();
  return canLeave;
}

export function statusPill(status) {
  const glyph = {pending:"appointments", completed:"check", cancelled:"cancelled"}[status];
  const pill = el("span","status-pill",statuses[status]);
  pill.insertAdjacentHTML("afterbegin",icon(glyph));
  return pill;
}
