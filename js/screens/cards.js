import { cards } from "../services/cards.js";
import { listCustomers } from "../services/customers.js";
import { getActiveCatalog } from "../services/catalog.js";
import { today, formatDate, formatMoney, normalizeText } from "../utils.js";
import { validateDate } from "../validation.js";
import {
  el, btn, field, input, numeric, integer, buildCustomerPicker, buildServicePicker
} from "./finance.js";

const statusLabels = {
  active: "Còn hiệu lực", expired: "Hết hạn",
  exhausted: "Hết lượt", cancelled: "Đã hủy"
};

export function serviceName(card) {
  return [card.serviceNameSnapshot, card.variantNameSnapshot].filter(Boolean).join(" · ");
}

function screen(main, title, back) {
  const root = el("section", "screen card-view");
  const heading = el("div", "screen-heading");
  heading.append(el("h2", "screen-title", title), btn("‹ Quay lại", "btn-text", back));
  root.append(heading);
  main.replaceChildren(root);
  return root;
}

function loadInto(root, render) {
  const loading = el("p", "text-secondary", "Đang tải...");
  root.append(loading);
  render().then(() => loading.remove()).catch(() => {
    loading.textContent = "Không thể đọc dữ liệu thẻ. Vui lòng kiểm tra và thử lại.";
  });
}

function cardRow(card, name, open) {
  const row = el("button", "service-card card");
  row.type = "button";
  row.onclick = () => open(card.id);
  row.dataset.status = card.effectiveStatus;
  const header = el("span", "profile-entry-header");
  header.append(
    el("strong", "", name),
    el("strong", "text-primary", "Còn " + card.remainingSessions + "/" + card.totalSessions + " lượt")
  );
  row.append(header, el("span", "", serviceName(card)),
    el("span", "text-secondary", card.purchasedSessions + " mua + " + card.bonusSessions +
      " tặng · " + (formatDate(card.purchaseDate) || "Chưa rõ ngày mua")));
  if (card.effectiveStatus !== "active") {
    row.append(el("strong", "", statusLabels[card.effectiveStatus]));
  }
  return row;
}

export function renderCardList(root, navigate, customer = null, keyword = "") {
  const origin = () => customer
    ? { route: "customers", customerId: customer.id, cardsTab: true }
    : { route: "cards", keyword };
  root.append(btn("+ Bán thẻ", "btn-primary btn-block", () =>
    navigate("sell-card", { origin: origin() })));
  loadInto(root, async () => {
    const [rows, records] = customer
      ? [await cards.listCustomerCards(customer.id), [customer]]
      : await Promise.all([cards.listCards(), listCustomers()]);
    if (!root.isConnected) return;
    const names = new Map(records.map(c => [c.id, c.name]));
    const list = el("div", "card-results");
    function refresh() {
      const words = normalizeText(keyword).split(/\s+/);
      list.replaceChildren();
      for (const card of rows) {
        const name = names.get(card.customerId) || "Hồ sơ không khả dụng";
        const text = normalizeText(name + " " + serviceName(card));
        if (words.every(word => text.includes(word))) {
          list.append(cardRow(card, name, id => navigate("card-detail", { id, origin: origin() })));
        }
      }
      if (!list.childElementCount) {
        list.append(el("p", "text-secondary", rows.length ? "Không tìm thấy thẻ phù hợp" : "Chưa có thẻ dịch vụ"));
      }
    }
    if (!customer) {
      const search = input("search", keyword);
      search.placeholder = "Tìm khách hàng, dịch vụ";
      search.setAttribute("aria-label", "Tìm thẻ");
      search.addEventListener("input", () => {
        keyword = search.value;
        refresh();
      });
      root.append(search);
    }
    root.append(list);
    refresh();
  });
}

function showDetail(root, options) {
  loadInto(root, async () => {
    const card = options.saleId
      ? await cards.getCardBySale(options.saleId)
      : await cards.getCard(options.id);
    if (!card) throw new Error("Không tìm thấy thẻ");
    const box = el("article", "card card-detail");
    box.append(el("h3", "card-title", card.ownerName), el("p", "", serviceName(card)),
      el("h2", "text-primary", "Còn " + card.remainingSessions + "/" + card.totalSessions + " lượt"));
    for (const [label, value] of [
      ["Trạng thái", statusLabels[card.effectiveStatus]],
      ["Gói thẻ", card.purchasedSessions + " mua + " + card.bonusSessions + " tặng"],
      ["Đã dùng", card.usedSessions + " lượt"],
      ["Ngày mua", formatDate(card.purchaseDate)],
      ["Giá bán", formatMoney(card.salePrice)],
      ["Thực thu", formatMoney(card.receivedAmount)],
      ["Thời hạn", card.expiryDate ? formatDate(card.expiryDate) : "Không giới hạn"]
    ]) {
      const line = el("div", "profile-entry-header");
      line.append(el("span", "text-secondary", label), el("strong", "", value));
      box.append(line);
    }
    box.append(el("p", "profile-note", "Ghi chú: " + (card.note || "—")));
    const history = el("section", "profile-entry");
    card.usages.sort((a, b) => String(a.businessDate).localeCompare(String(b.businessDate)));
    for (const usage of card.usages) {
      try { validateDate(usage.businessDate); } catch { continue; }
      history.append(el("p", "", formatDate(usage.businessDate) + " · " + usage.sessionsUsed + " lượt"));
    }
    if (history.childElementCount) {
      history.prepend(el("h3", "card-title", "Lịch sử sử dụng"));
      box.append(history);
    }
    root.append(box);
  });
}

function saleForm(root, toast, initialId, onSaved) {
  let busy = false;
  let dirty = false;
  loadInto(root, async () => {
    const [catalog, customers] = await Promise.all([getActiveCatalog(), listCustomers()]);
    if (!root.isConnected) return;
    const form = el("form", "card card-sale");
    form.autocomplete = "off";
    const getCustomer = buildCustomerPicker(form, customers, initialId, { required: true });
    let service;
    buildServicePicker(form, catalog, choice => {
      service = choice;
      dirty = true;
    }, { single: true });

    const bought = numeric();
    const bonus = numeric(0);
    const total = el("output", "text-primary", "Tổng lượt: —");
    const price = numeric();
    const actual = numeric();
    const date = input("date", today());
    date.required = true;
    const limited = input("checkbox");
    const toggle = el("label", "expiry-toggle");
    toggle.append(limited, el("span", "", "Có ngày hết hạn"));
    const expiry = input("date");
    const deadline = field("Ngày hết hạn", expiry);
    deadline.hidden = true;
    limited.onchange = () => {
      deadline.hidden = !limited.checked;
      expiry.required = limited.checked;
    };
    const note = el("textarea");
    note.rows = 2;
    note.maxLength = 5000;
    const save = el("button", "btn btn-primary btn-block", "Lưu thẻ");
    save.type = "submit";
    const pair = (...fields) => {
      const group = el("div", "profile-actions");
      group.append(...fields);
      return group;
    };
    form.append(
      pair(field("Lượt mua", bought), field("Lượt tặng", bonus)), total,
      pair(field("Giá bán (đ)", price), field("Thực thu (đ)", actual)),
      field("Ngày bán", date), toggle, deadline, field("Ghi chú", note), save
    );
    let auto = true;
    actual.oninput = () => { auto = false; };
    price.oninput = () => { if (auto) actual.value = price.value; };
    bought.oninput = bonus.oninput = () => {
      const sum = Number(bought.value) + Number(bonus.value);
      total.textContent = "Tổng lượt: " + (bought.validity.valid && bonus.validity.valid &&
        Number(bought.value) > 0 && Number.isSafeInteger(sum) ? sum : "—");
    };
    form.oninput = form.onchange = event => {
      if (event.target.type !== "search") dirty = true;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      form.inert = true;
      save.disabled = true;
      let saved;
      try {
        if (!getCustomer()) throw new Error("Vui lòng chọn khách hàng");
        if (!service) throw new Error("Vui lòng chọn dịch vụ");
        saved = await cards.sellCard({
          customerId: getCustomer(), serviceId: service.serviceId, variantId: service.variantId,
          purchasedSessions: integer(bought.value, "Lượt mua"),
          bonusSessions: integer(bonus.value, "Lượt tặng"),
          salePrice: integer(price.value, "Giá bán"),
          receivedAmount: integer(actual.value, "Thực thu"),
          businessDate: date.value, expiryDate: limited.checked ? expiry.value : null,
          note: note.value
        });
        dirty = false;
      } catch (error) {
        toast(error.message || "Không thể lưu thẻ", true);
        return;
      } finally {
        busy = false;
        form.inert = false;
        save.disabled = false;
      }
      onSaved(saved.card.id);
    };
    root.append(form);
  });
  function warnBeforeUnload(event) {
    if (busy || dirty) {
      event.preventDefault();
      event.returnValue = true;
    }
  }
  window.addEventListener("beforeunload", warnBeforeUnload);
  return () => {
    if (busy || (dirty && !window.confirm("Bỏ nội dung thẻ chưa lưu?"))) return false;
    window.removeEventListener("beforeunload", warnBeforeUnload);
    return true;
  };
}

export function renderCardScreen(main, route, options, navigate, toast) {
  const origin = options?.origin || { route: route === "cards" ? "more" : "add" };
  const titles = { cards: "Thẻ dịch vụ", "sell-card": "Bán thẻ", "card-detail": "Chi tiết thẻ" };
  const root = screen(main, titles[route], () => navigate(origin.route, origin));
  if (route === "cards") renderCardList(root, navigate, null, options?.keyword);
  else if (route === "card-detail") showDetail(root, options);
  else return saleForm(root, toast, origin.customerId, id => navigate("card-detail", { id, origin }));
}
