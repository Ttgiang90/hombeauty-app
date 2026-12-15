import { actionDock, icon, withFaceMark, lightAction } from "../icons.js";
import { cards } from "../services/cards.js";
import { moneyInput, readMoney, setMoney, markMoneyClean, hasMoneyChanges, compactMoney } from "../money.js";
/**
 * HÔM BEAUTY APP
 * Finance Screens - V0.3.4
 */

import { today, formatMoney, formatDate, normalizeText } from "../utils.js";
import { getActiveCatalog } from "../services/catalog.js";
import { createIncome, createExpense, calculateLineTotal } from "../services/finance.js";
import { CUSTOMER_CHANNELS, customers, serviceKey, matchesCustomer, saveCustomer } from "../services/customers.js";
import { validateMoneyTotal } from "../validation.js";

export { el, btn, field, input, numeric, integer };

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function btn(text, style, action) {
  const n = el("button", "btn " + style, text);
  n.type = "button";
  if (action) n.addEventListener("click", action);
  return n;
}

function routeButton(text, route, style, onRoute) {
  if (onRoute) return btn(text, style, () => onRoute(route));
  const n = btn(text, style);
  n.dataset.route = route;
  return n;
}

export function optionalField(label, control) {
  const wrap = el("details", "entry-notes");
  const title = el("summary", "form-label", label);
  const update = () => { title.textContent = label + (control.value.trim() ? " · Đã nhập" : ""); };
  update();
  control.setAttribute("aria-label", label);
  control.addEventListener("input", update);
  control.addEventListener("invalid", () => { wrap.open = true; });
  wrap.append(title, control);
  return wrap;
}

export function noteView(value, title = "Ghi chú") {
  const note = el("p", "profile-note", value);
  if (value.length <= 90 && value.split("\n").length <= 2 && !/easy\s*salon/i.test(value)) return note;
  const wrap = el("details", "source-note");
  wrap.append(el("summary", "text-secondary", title), note);
  return wrap;
}

export function dayField(label, date) {
  const wrap = el("label", "compact-day");
  const display = el("strong", "entry-day");
  const update = () => { display.textContent = formatDate(date.value) || "dd/mm/yyyy"; };
  date.setAttribute("aria-label", label);
  date.addEventListener("input", update);
  date.addEventListener("change", update);
  update();
  wrap.append(el("span", "form-label", label), display, date);
  return wrap;
}

export function quantityCounter(qty, step, label = "Số lượng") {
  const counter = el("div", "entry-counter");
  qty.setAttribute("aria-label", label);
  const minus = btn("−", "btn-text", () => step(-1));
  const plus = btn("+", "btn-text", () => step(1));
  minus.setAttribute("aria-label", "Giảm " + label.toLowerCase());
  plus.setAttribute("aria-label", "Tăng " + label.toLowerCase());
  minus.disabled = plus.disabled = qty.disabled;
  counter.append(minus, qty, plus);
  return counter;
}

function field(label, control) {
  const n = el("label", "form-group");
  n.append(el("span", "form-label", label), control);
  return n;
}

function input(type, value = "") {
  const n = el("input");
  n.type = type;
  n.value = value;
  return n;
}

function numeric(value = "") {
  const n = input("text", String(value));
  n.inputMode = "numeric";
  n.pattern = "[0-9]+";
  n.autocomplete = "off";
  n.required = true;
  return n;
}

function integer(value, label) {
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(label + " không hợp lệ");
  }

  const n = Number(value);

  if (!Number.isSafeInteger(n)) {
    throw new Error(label + " vượt giới hạn");
  }

  return n;
}

function option(value, text) {
  const n = el("option", "", text);
  n.value = value;
  return n;
}

/* DIRECT CUSTOMER PICKER */

export function buildCustomerPicker(
  form, records, initialId = null, { required = false, namedGuest = false } = {}
) {
  const compact = form.classList.contains("finance-entry");
  let selected = initialId || null;

  const wrap = el("div", "form-group");
  const content = el("div");

  if (!compact) wrap.append(el("span", "form-label", "Khách hàng"));
  wrap.append(content);

  form.append(wrap);

  function selectedRecord() {
    return records.find(row => row.id === selected);
  }

  function details(row) {
    return [
      row.phone,
      ...(row.channels || [])
        .filter(c => c.accountName && c.accountName !== row.name)
        .map(c => (CUSTOMER_CHANNELS.find(item => item.type === c.type)?.label || c.type) + " · " + c.accountName)
    ].filter(Boolean).join(" · ");
  }

  function customerRow(row, action) {
    const button = el("button", "list-item");
    button.type = "button";

    const initials = row.name.trim()
      .split(/\s+/)
      .slice(-2)
      .map(word => Array.from(word)[0] || "")
      .join("")
      .toUpperCase();

    const avatar = el("span", "list-item-icon", initials);
    avatar.style.borderRadius = "50%";

    const info = el("div", "list-item-content");

    info.append(
      withFaceMark(el("div", "list-item-title", row.name), row, true)
    );

    const subtitle = details(row);

    if (subtitle) {
      info.append(el(
        "div", "list-item-description", subtitle
      ));
    }

    if (row.note) info.append(el("div", "list-item-description",
      /easy\s*salon/i.test(row.note) ? "Có ghi chú nguồn" : row.note.replace(/\s+/g, " ").slice(0, 60)));
    button.append(
      avatar,
      info,
      el("span", "list-item-arrow", "›")
    );

    button.addEventListener("click", action);

    return button;
  }

  function choose(id) {
    const changed = selected !== id;
    selected = id;

    showSelected();

    if (changed) {
      form.dispatchEvent(new Event(
        "change", { bubbles: true }
      ));
    }
  }

  function showSelected() {
    content.replaceChildren();

    const row = selectedRecord();

    const box = el("div", compact ? "" : "card");

    box.style.display = "flex";
    box.style.alignItems = "center";
    box.style.justifyContent = "space-between";
    box.style.gap = "10px";

    const info = el("div");

    info.style.minWidth = "0";
    info.style.overflowWrap = "anywhere";

    info.append(withFaceMark(el(
      "strong", "",
      row?.name ||
      (selected ? "Hồ sơ không khả dụng" : "Khách lẻ")
    ), row, true));

    if (row) {
      const subtitle = details(row);

      if (subtitle) {
        info.append(el(
          "div", "list-item-description", subtitle
        ));
      }
    } else if (!selected && !compact) {
      info.append(el(
        "div", "list-item-description",
        "Không gắn hồ sơ khách hàng"
      ));
    }

    const change = btn(
      "Đổi khách",
      "btn-secondary",
      () => showSearch(true)
    );

    change.style.flexShrink = "0";

    box.append(info, change);
    content.append(box);
    if (row?.note) content.append(noteView(row.note, "Ghi chú khách"));
  }

  function createFromSearch(keyword) {
    // Keep the customer form independent of the pending transaction or booking.
    const dialog = el("dialog", "card quick-customer");
    dialog.setAttribute("aria-label", "Tạo khách hàng mới");
    const editor = el("form");
    const name = input("text", keyword);
    name.required = true;
    name.maxLength = 200;
    const phone = input("tel");
    phone.maxLength = 40;
    const note = el("textarea");
    note.maxLength = 5000;
    const error = el("p", "form-hint");
    error.setAttribute("role", "alert");
    const save = btn("Lưu và chọn khách hàng", "btn-primary btn-block");
    save.type = "submit";
    const cancel = btn("Hủy", "btn-text btn-block", () => dialog.close());
    editor.append(
      el("h3", "card-title", "Tạo khách hàng mới"),
      field("Tên khách hàng *", name),
      field("Số điện thoại (tùy chọn)", phone),
      optionalField("Ghi chú (tùy chọn)", note),
      error, save, cancel
    );
    dialog.append(editor);
    form.after(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.oncancel = event => {
      if (editor.inert) event.preventDefault();
    };
    const operationId = crypto.randomUUID();
    editor.onsubmit = async event => {
      event.preventDefault();
      if (editor.inert) return;
      editor.inert = true;
      error.textContent = "";
      let customer;
      try {
        customer = await saveCustomer({ operationId,
          name: name.value, phone: phone.value, note: note.value
        });
      } catch (err) {
        editor.inert = false;
        error.textContent = err.message || "Không thể lưu khách hàng";
        return;
      }
      records.unshift(customer);
      dialog.close();
      choose(customer.id);
    };
    dialog.showModal();
    name.focus();
  }

  function showSearch(focus = false) {
    content.replaceChildren();

    const search = input("search");

    search.placeholder = "Tìm tên, SĐT, Zalo, Facebook";
    search.maxLength = 200;
    search.autocomplete = "off";

    search.setAttribute(
      "aria-label", "Tìm khách hàng"
    );

    const current = el(
      "p", "form-hint",
      "Đang chọn: " +
      (
        selectedRecord()?.name ||
        (selected ? "Hồ sơ không khả dụng" : "Khách lẻ")
      )
    );

    withFaceMark(current, selectedRecord(), true);
    const list = el("div", "list");

    list.style.maxHeight = "240px";
    list.style.overflowY = "auto";
    list.style.overscrollBehavior = "contain";
    list.style.marginTop = "8px";

    const guest = btn(
      "Khách lẻ",
      "btn-secondary btn-block",
      () => choose(null)
    );

    guest.style.marginTop = "8px";

    const close = btn(
      "Thu gọn",
      "btn-text btn-block",
      showSelected
    );

    const create = btn("Tạo khách hàng mới", "btn-block",
      () => createFromSearch(search.value.trim()));

    function refresh() {
      const keyword = search.value.trim();

      const found = records.filter(row =>
        matchesCustomer(row, keyword)
      );

      if (!compact) create.classList.toggle("btn-primary", !found.length);
      if (!compact) create.classList.toggle("btn-secondary", Boolean(found.length));
      list.replaceChildren();

      if (!found.length) {
        list.append(el(
          "p", "form-hint",
          keyword
            ? "Không tìm thấy khách phù hợp"
            : "Chưa có hồ sơ khách hàng"
        ));
        return;
      }

      for (const row of found.slice(0, 30)) {
        list.append(customerRow(
          row,
          () => choose(row.id)
        ));
      }

      if (found.length > 30) {
        list.append(el(
          "p", "form-hint",
          "Còn kết quả khác. Gõ thêm để tìm chính xác."
        ));
      }
    }

    search.addEventListener("input", refresh);

    search.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
      }
    });

    if (required) {
      if (selected) content.append(current);
      content.append(search, list, create);
      if (selected && namedGuest) content.append(btn("Nhập tên khách", "btn-secondary", () => {
        selected = null;
        showSearch();
        form.dispatchEvent(new Event("change", { bubbles: true }));
      }));
      if (selected) content.append(close);
      else if (records.length) {
        list.hidden = true;
        const reveal = () => { list.hidden = false; };
        search.addEventListener("focus", reveal);
        search.addEventListener("input", reveal);
      }
    } else if (compact) {
      create.textContent = "Khách mới";
      guest.className = create.className = "btn btn-text";
      const actions = el("div", "customer-actions");
      actions.append(guest, create);
      guest.style.marginTop = "";
      content.append(search, list, actions);
      if (selected) content.append(close);
      list.hidden = !selected;
      search.addEventListener("input", () => { list.hidden = !search.value.trim(); });
    } else {
      content.append(current, search, guest, list, create, close);
    }

    refresh();

    if (focus) search.focus();
  }

  if (selected) {
    showSelected();
  } else {
    showSearch();
  }

  return () => selected;
}

/* SHARED DIRECT SERVICE PICKER */

function serviceChoices(catalog) {
  const choices = [];

  for (const group of catalog.serviceGroups) {
    if (group.deletedAt) continue;
    for (const service of catalog.services.filter(
      s => !s.deletedAt && s.groupId === group.id
    )) {
      const label =
        group.name + " · " + service.name;

      choices.push({
        serviceId: service.id,
        variantId: null,
        groupId: group.id,
        title: service.name,
        groupName: group.name,
        label,
        name: label,
        price: service.defaultPrice
      });

      for (const variant of catalog.serviceVariants.filter(
        v => !v.deletedAt && v.serviceId === service.id
      )) {
        const variantLabel =
          label + " · " + variant.name;

        choices.push({
          serviceId: service.id,
          variantId: variant.id,
          groupId: group.id,
          title: service.name + " · " + variant.name,
          groupName: group.name,
          label: variantLabel,
          name: variantLabel,
          price: variant.defaultPrice
        });
      }
    }
  }

  return choices;
}

export function plannedChoices(form, catalog, appointment) {
  const choices = serviceChoices(catalog);
  return appointment.plannedServices.map(item => {
    const match = choices.find(c => c.serviceId === item.serviceId && c.variantId === item.variantId);
    if (!match) {
      const name = [item.serviceNameSnapshot, item.variantNameSnapshot].filter(Boolean).join(" · ");
      const confirm = input("checkbox");
      confirm.required = true;
      form.append(el("p", "text-danger", name + " không còn khả dụng. Vui lòng chọn lại dịch vụ."),
        field("Bỏ " + name + " khỏi lần phục vụ này", confirm));
    }
    return match;
  });
}

export function buildServicePicker(
  form,
  catalog,
  onSelect,
  { single = false, initial = null, planned = false, onSetup, frequency, browse = form.classList.contains("finance-entry") } = {}
) {
  const choices = serviceChoices(catalog);
  const wrap = el("div", "form-group");

  const search = input("search");

  search.placeholder = "Tìm tên dịch vụ...";
  search.autocomplete = "off";
  search.maxLength = 200;

  search.setAttribute(
    "aria-label", "Tìm dịch vụ"
  );

  const list = el("div", "list");

  list.style.maxHeight = "240px";
  list.style.overflowY = "auto";
  list.style.overscrollBehavior = "contain";

  const hint = el("p", "form-hint");

  let chosen = initial;
  const quick = el("div", "frequent-services");
  if (frequency?.size) {
    const count = choice => frequency.get(serviceKey(choice)) || 0;
    const top = choices.filter(count).sort((a, b) => count(b) - count(a)).slice(0, 6);
    const short = choice => choice.title.split(" · ").map(part => {
      if (part.length <= 24) return part;
      const words = part.split(/\s+/);
      const tail = words.pop();
      if (words.length < 3 || tail.length > 10) return part;
      while (words.length > 1 && words.join(" ").length + tail.length > 22) words.pop();
      return words.join(" ") + "… " + tail;
    }).join(" · ");
    for (const choice of top) {
      const duplicate = choices.some(other => other !== choice && other.title === choice.title);
      const collision = top.some(other => other !== choice && short(other) === short(choice));
      const shortcut = btn("", "btn-secondary", () => choose(choice));
      shortcut.append(el("span", "", duplicate ? choice.label : collision ? choice.title : short(choice)),
        el("small", "text-secondary", compactMoney(choice.price)));
      shortcut.title = choice.label + " · " + formatMoney(choice.price);
      shortcut.setAttribute("aria-label", shortcut.title);
      quick.append(shortcut);
    }
    if (quick.childElementCount) {
      quick.prepend(el("span", "form-hint", "Thường dùng"));
      wrap.append(quick);
    }
  }
  const group = el("select");
  group.setAttribute("aria-label", "Nhóm dịch vụ");
  group.append(option("", "Tất cả nhóm"));
  const groups = new Map(choices.map(choice => [choice.groupId, choice.groupName]));
  for (const [id, name] of groups) group.append(option(id, name));
  group.onchange = expand;
  let limit = 50;

  function collapse() {
    quick.hidden = false;
    group.hidden = true;
    if (single) search.hidden = Boolean(chosen);
    list.hidden = true;
    hint.hidden = true;
    close.hidden = true;
    more.hidden = browse || (single && !chosen);
  }

  function expand() {
    quick.hidden = true;
    group.hidden = false;
    limit = 50;
    search.hidden = false;
    list.hidden = false;
    hint.hidden = false;
    close.hidden = false;
    more.hidden = true;

    refresh();
  }

  const more = btn(
    single ? "Chọn dịch vụ" : "+ Chọn thêm dịch vụ",
    "btn-secondary btn-block",
    () => {
      expand();
      if (single) search.focus();
    }
  );

  const close = btn(
    "Thu gọn",
    "btn-text btn-block",
    () => {
      search.blur();
      collapse();
    }
  );

  function choose(choice) {
    onSelect(choice);
    if (single) {
      more.textContent = choice.title + " · Đổi";
      chosen = choice;
    }

    search.value = "";
    group.value = "";
    search.blur();

    collapse();
  }

  function refresh() {
    const keyword = normalizeText(search.value);

    const words = keyword
      .split(/\s+/)
      .filter(Boolean);

    const found = choices.filter(choice => {
      if (group.value && choice.groupId !== group.value) return false;
      const text = normalizeText(choice.label);

      return words.every(word =>
        text.includes(word)
      );
    });

    list.replaceChildren();

    if (!found.length) {
      hint.textContent = choices.length
        ? "Không tìm thấy dịch vụ phù hợp"
        : "Chưa có dịch vụ đang hoạt động";

      return;
    }

    hint.textContent =
      found.length + (single ? " dịch vụ · Chạm để chọn" : " dịch vụ · Chạm để thêm");

    for (const choice of found.slice(0, limit)) {
      const row = el("button", "list-item");

      row.type = "button";
      row.style.textAlign = "left";

      const info = el("div", "list-item-content");

      info.style.minWidth = "0";
      info.style.overflowWrap = "anywhere";

      info.append(
        el(
          "div",
          "list-item-title",
          choice.title
        ),

        el(
          "div",
          "list-item-description",
          choice.groupName
        )
      );

      const price = el(
        "span",
        "text-income money",
        compactMoney(choice.price)
      );

      price.style.flexShrink = "0";

      if (single || planned) row.append(info);
      else row.append(
        info,
        price,
        el("span", "list-item-arrow", "+")
      );

      row.addEventListener(
        "click",
        () => choose(choice)
      );

      list.append(row);
    }

    if (browse && found.length > limit) {
      list.append(btn("Xem thêm dịch vụ", "btn-text btn-block", () => {
        limit += 50;
        refresh();
      }));
    } else if (!browse && found.length > 50) {
      hint.textContent =
        "Hiện 50/" + found.length +
        " dịch vụ. Gõ thêm để tìm chính xác.";
    }

    if (limit === 50) list.scrollTop = 0;
  }

  search.addEventListener("focus", expand);
  search.addEventListener("input", expand);

  search.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  });

  if (!browse) wrap.append(el("span", "form-label", planned ? "Dịch vụ dự kiến (tùy chọn)" : "Dịch vụ"));
  wrap.append(
    search,
    hint,
    list,
    close,
    more
  );

  if (browse) {
    const filters = el("div", "service-filters");
    wrap.insertBefore(filters, search);
    search.placeholder = "Tìm hoặc chọn dịch vụ";
    filters.append(search, group);
  }
  form.append(wrap);

  if (!choices.length) {
    form.append(routeButton(
      "Thiết lập danh mục dịch vụ",
      "service-catalog",
      "btn-secondary btn-block",
      onSetup
    ));
  }

  if (initial) more.textContent = initial.title + " · Đổi";
  if (browse || planned || (single && (choices.length || initial))) {
    collapse();
  } else expand();
  return () => {
    search.value = group.value = "";
    collapse();
  };
}

/* FINANCE ENTRY */

export function renderFinanceEntry(
  main, kind, toast, onSaved, options = {}, navigate
) {
  const income = kind === "income";
  const root = el("section", "screen entry-screen");

  main.replaceChildren(root);

  let busy = false;
  let dirty = false;

  const heading = el("div", "screen-heading");

  heading.append(
    el(
      "h2", "screen-title",
      income ? "Ghi thu" : "Ghi chi"
    ),

    options.onBack
      ? btn("‹ Quay lại", "btn-text", options.onBack)
      : routeButton("‹ Quay lại", options.returnRoute || "calendar", "btn-text")
  );

  const loading = el(
    "p", "text-secondary",
    "Đang tải danh mục..."
  );

  heading.lastElementChild.dataset.workspaceBack = "";
  root.append(heading, loading);

  async function load() {
    try {
      const [catalog, { records, frequency }] = await Promise.all([
        getActiveCatalog(),

        income
          ? customers.incomeDirectory()
          : Promise.resolve({})
      ]);

      if (!root.isConnected) return;

      const form = el("form", "card finance-entry");

      const date = input(
        "date",
        options.initialDate || today()
      );

      date.required = true;

      const note = el("textarea");

      note.placeholder = income
        ? "Tình trạng tóc, công thức, ghi chú..."
        : "Ghi chú nếu cần";

      note.maxLength = 5000;

      if (options.appointment?.guestName) {
        form.append(el("p", "", "Khách đặt lịch · " + options.appointment.guestName));
      }
      const getCustomerId = income
        ? buildCustomerPicker(form, records, options.initialCustomerId)
        : null;

      const context = el("div", "income-context");
      if (income) form.append(context);
      const origin = () => ({
        ...options, route: kind, initialCustomerId: getCustomerId?.(), initialDate: date.value
      });
      if (income && navigate) {
        const actions = el("div", "entry-cards");
        const list = el("div", "entry-card-list");
        if (!options.appointment) {
          actions.append(btn("Bán gói", "btn-text", () => {
            if (date.reportValidity()) navigate("sell-card", { origin: origin() });
          }));
        }
        let request = 0;
        function clearCards() {
          request++;
          list.replaceChildren();
        }
        form.addEventListener("change", clearCards);
        date.addEventListener("change", clearCards);
        actions.append(btn("Sử dụng gói", "btn-text", async () => {
          if (list.childElementCount) return clearCards();
          if (!date.reportValidity()) return;
          const customerId = getCustomerId();
          if (!customerId) return toast("Chọn khách hàng để xem gói", true);
          const token = ++request;
          try {
            const rows = await cards.listCustomerCards(customerId, date.value);
            if (token !== request || !root.isConnected) return;
            for (const card of rows) {
              if (card.effectiveStatus !== "active" || card.purchaseDate > date.value) continue;
              const label = [card.serviceNameSnapshot, card.variantNameSnapshot,
                "Còn " + card.remainingSessions + " lượt", formatDate(card.purchaseDate)].filter(Boolean).join(" · ");
              list.append(btn(label, "btn-secondary btn-block", () =>
                navigate("use-card", {
                  id: card.id, origin: origin(), ownerId: customerId, appointment: options.appointment,
                  onUsed: day => onSaved(day, customerId, options)
                })));
            }
            if (!list.childElementCount) list.append(el("p", "form-hint", "Không có gói còn hiệu lực trong ngày này."));
          } catch {
            if (token === request && root.isConnected) toast("Không thể đọc gói", true);
          }
        }));
        for (const button of actions.children) {
          button.insertAdjacentHTML("afterbegin", icon(button === actions.lastChild ? "check" : "card"));
        }
        form.append(actions, list);
      }

      // Empty catalogs have a setup shortcut. Return to the same customer and date.
      const onSetup = navigate && (route => navigate(route, { origin: origin() }));
      const collect = income
        ? buildIncome(form, catalog, onSetup, frequency, { records, getCustomerId, context, date })
        : buildExpense(form, catalog, onSetup);

      // Group the two tablet columns without changing keyboard traversal.
      const selection = el("div", "entry-selection");
      const details = el("div", "entry-details");
      selection.append(...form.children);
      form.append(selection, details);
      details.append(optionalField(income ? "Ghi chú lần phục vụ" : "Ghi chú", note));

      const save = el(
        "button",
        "btn btn-primary btn-block",
        income ? "Lưu khoản thu" : "Lưu khoản chi"
      );

      save.type = "submit";

      form.id = kind + "-entry";
      date.setAttribute("form", form.id);
      date.setAttribute("aria-label", "Ngày giao dịch");
      const picker = el("label", "entry-day");
      const display = el("span", "", formatDate(date.value));
      date.oninput = date.onchange = () => {
        display.textContent = formatDate(date.value) || "dd/mm/yyyy";
        dirty = true;
      };
      picker.append(display, date);
      heading.append(picker);
      form.append(actionDock(save));

      markMoneyClean(form);
      form.oninput = form.onchange = event => {
        if (!event.target.matches("[data-money]")) dirty = true;
      };

      const operationId = crypto.randomUUID();
      form.addEventListener("submit", async event => {
        event.preventDefault();

        if (busy) return;

        let data;

        try {
          data = {
            ...collect(),
            operationId,
            businessDate: date.value,
            note: note.value
          };

          if (income) {
            data.customerId = getCustomerId();
            if (options.appointment) {
              data.appointmentId = options.appointment.id;
              data.expectedAppointmentUpdatedAt = options.appointment.updatedAt;
            }
          }

        } catch (error) {
          toast(error.message, true);
          return;
        }

        busy = true;

        const controls = Array.from(
          root.querySelectorAll(
            "input,button,select,textarea"
          )
        );

        const disabled = controls.map(
          n => n.disabled
        );

        controls.forEach(n => {
          n.disabled = true;
        });

        let saved;

        try {
          if (income) {
            saved = await createIncome(data);
          } else {
            saved = await createExpense(data);
          }

          if (!root.isConnected) return;
          dirty = false;
          markMoneyClean(root);

        } catch (error) {
          if (!root.isConnected) return;
          toast(
            error.message ||
            "Không thể lưu giao dịch",
            true
          );

        } finally {
          busy = false;

          if (root.isConnected) controls.forEach((n, i) => {
            n.disabled = disabled[i];
          });
        }

        if (saved) {
          toast(
            income
              ? "Đã lưu khoản thu"
              : "Đã lưu khoản chi"
          );

          onSaved(data.businessDate, saved.transaction?.customerId);
        }
      });

      loading.remove();
      root.append(form);

    } catch {
      if (!root.isConnected) return;

      loading.textContent =
        "Không thể tải dữ liệu. Vui lòng quay lại và thử lại.";

      toast("Lỗi tải dữ liệu", true);
    }
  }

  /* INCOME FORM */

  function buildIncome(form, catalog, onSetup, frequency, { records, getCustomerId, context, date }) {
    const rows = [];
    const lineList = el("div");

    const subtotal = el(
      "h3", "text-primary", "0 đ"
    );

    const actual = moneyInput(0);

    actual.className = "amount-input";

    let autoActual = true;

    actual.addEventListener("input", () => {
      autoActual = false;
      reset.hidden = false;
    });

    function collectItems() {
      return rows.map(row => ({
        serviceId: row.choice.serviceId,
        variantId: row.choice.variantId,
        quantity: integer(row.qty.value, "Số lượng"),
        unitPrice: readMoney(row.price, "Đơn giá")
      }));
    }

    function refresh() {
      try {
        const totals = collectItems().map(
          (item, index) => {
            const amount = calculateLineTotal(
              item.quantity,
              item.unitPrice
            );

            rows[index].total.textContent =
              formatMoney(amount);

            return amount;
          }
        );

        const total = validateMoneyTotal(totals);

        subtotal.textContent = formatMoney(total);

        if (autoActual) {
          setMoney(actual, total);
        }

      } catch {
        subtotal.textContent =
          "Kiểm tra lại số lượng và giá";
      }
    }

    function addLine(choice, quantity = 1) {
      const match = rows.find(row => {
        if (row.choice.serviceId !== choice.serviceId ||
            row.choice.variantId !== choice.variantId) return false;
        try {
          return readMoney(row.price, "Đơn giá") === choice.price;
        } catch {
          return false;
        }
      });
      if (match) return match.step(quantity);

      const box = el("div", "entry-line");

      const qty = numeric(quantity);
      const price = moneyInput(choice.price);

      const total = el(
        "strong", "text-primary",
        formatMoney(choice.price)
      );

      const row = { choice, qty, price, total, step };

      rows.push(row);

      const remove = btn(
        "Bỏ dịch vụ",
        "btn-text",
        () => {
          const index = rows.indexOf(row);

          if (index >= 0) {
            rows.splice(index, 1);
          }

          box.remove();

          dirty = true;

          refresh();
        }
      );

      qty.addEventListener("input", refresh);
      price.addEventListener("input", refresh);

      function step(delta) {
        try {
          qty.value = String(Math.max(1, integer(qty.value, "Số lượng") + delta));
          dirty = true;
          refresh();
        } catch (error) {
          toast(error.message, true);
          qty.focus();
        }
      }
      const counter = quantityCounter(qty, step);
      remove.setAttribute("aria-label", "Bỏ dịch vụ");
      remove.innerHTML = icon("trash");
      price.setAttribute("aria-label", "Đơn giá (đ)");
      box.append(el("strong", "", choice.title), remove, price, counter, total);

      lineList.append(box);

      dirty = true;

      refresh();
    }

    const reset = btn(
      "Dùng tổng giá dịch vụ",
      "btn-text btn-block",
      () => {
        autoActual = true;
        reset.hidden = true;
        dirty = true;

        refresh();
      }
    );

    reset.hidden = true;
    const closePicker = buildServicePicker(form, catalog, addLine, { onSetup, frequency });

    let repeating = false;
    async function repeatVisit(customer, button) {
      if (busy || repeating) return;
      repeating = true;
      try {
        const current = serviceChoices(await getActiveCatalog());
        if (busy || !button.isConnected || customer.id !== getCustomerId()) return;
        const active = new Map(current.map(choice => [serviceKey(choice), choice]));
        const missing = [];
        const next = new Map();
        for (const line of customer.repeat.lines.slice().sort((a, b) => a.position - b.position)) {
          if (!active.has(line.key)) missing.push(line.name);
          else next.set(line.key, (next.get(line.key) || 0) + line.quantity);
        }
        const warning = missing.length ? "Dịch vụ đã ngừng hoạt động: " + missing.join(", ") : "";
        if (!next.size) return toast(warning, true);
        // Validate the whole replacement before touching the draft.
        validateMoneyTotal([...next].map(([key, n]) => calculateLineTotal(n, active.get(key).price)));
        const prompt = [warning, rows.length ? "Thay thế các dịch vụ đã nhập?" :
          missing.length ? "Chỉ thêm dịch vụ còn hoạt động?" : ""].filter(Boolean).join("\n");
        if (prompt && !window.confirm(prompt)) return;
        rows.length = 0;
        lineList.replaceChildren();
        closePicker();
        for (const [key, n] of next) addLine(active.get(key), n);
      } catch (error) {
        toast(error.message, true);
      } finally {
        repeating = false;
      }
    }

    let lastKey;
    function updateContext() {
      const customerId = getCustomerId();
      const day = date.value;
      const key = JSON.stringify([customerId, day]);
      if (key === lastKey) return;
      lastKey = key;
      context.replaceChildren();
      const customer = records.find(row => row.id === customerId);
      if (!customer) return;
      const visit = customer.latestVisit;
      const parts = visit ? ["Lần gần nhất " + formatDate(customer.lastVisitDate),
        ...visit.services, formatMoney(visit.receivedAmount)] : [];
      const summary = el("p", "form-hint", parts.join(" · "));
      if (visit) context.append(summary);
      if (customer.repeat?.lines.length) {
        const repeat = lightAction("Lặp lại lần trước", "restore", () => repeatVisit(customer, repeat));
        if (customer.repeat.date !== customer.lastVisitDate) repeat.append(" · " + formatDate(customer.repeat.date));
        context.append(repeat);
      }
      if (!day) return;
      cards.listCustomerCards(customerId, day).then(list => {
        if (key !== lastKey) return;
        const count = list.filter(card => card.effectiveStatus === "active" && card.purchaseDate <= day).length;
        if (count) {
          summary.textContent = [...parts, count + " gói còn hiệu lực"].join(" · ");
          if (!visit) context.prepend(summary);
        }
      }).catch(() => { /* The explicit package picker reports read errors. */ });
    }
    form.addEventListener("change", updateContext);
    date.addEventListener("input", updateContext);
    date.addEventListener("change", updateContext);
    updateContext();

    if (options.appointment) {
      for (const choice of plannedChoices(form, catalog, options.appointment)) {
        if (choice) addLine(choice);
      }
      dirty = false;
    }

    const summary = el("div", "entry-summary");
    summary.append(el("span", "form-label", "Tổng giá"), subtotal,
      field("Thực thu (đ)", actual), reset);
    form.append(lineList, summary);

    return () => ({
      items: collectItems(),
      receivedAmount: readMoney(actual, "Thực thu")
    });
  }

  /* EXPENSE FORM */

  function buildExpense(form, catalog, onSetup) {
    const category = el("select");

    category.required = true;

    category.append(
      option("", "Chọn danh mục chi phí")
    );

    for (const item of catalog.expenseCategories) {
      category.append(
        option(item.id, item.name)
      );
    }

    const amount = moneyInput();

    amount.placeholder = "0";
    amount.className = "amount-input";

    form.append(field("Số tiền chi (đ)", amount), field("Danh mục chi phí", category));

    if (!catalog.expenseCategories.length) {
      form.append(routeButton(
        "Thiết lập danh mục chi phí",
        "expense-catalog",
        "btn-secondary btn-block",
        onSetup
      ));
    }

    return () => ({
      categoryId: category.value,
      amount: readMoney(amount, "Số tiền chi")
    });
  }

  load();

  return function canLeave() {
    if (busy) {
      toast("Đang lưu giao dịch", true);
      return false;
    }

    return !(dirty || hasMoneyChanges(root)) || window.confirm(
      "Rời màn hình và bỏ nội dung chưa lưu?"
    );
  };
}

/* END FINANCE SCREENS */
