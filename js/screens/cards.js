import { moneyInput, readMoney, setMoney, markMoneyClean, hasMoneyChanges } from "../money.js";
import { maintenance } from "../services/finance-maintenance.js";
import { cards, cardMessage, sameService } from "../services/cards.js";
import { listCustomers } from "../services/customers.js";
import { getActiveCatalog } from "../services/catalog.js";
import { today, formatDate, formatMoney, normalizeText } from "../utils.js";
import { validateDate } from "../validation.js";
import {
  el, btn, field, input, numeric, integer, plannedChoices, buildCustomerPicker, buildServicePicker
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
  heading.lastElementChild.dataset.workspaceBack = "";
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

function copyControl(box, card, toast) {
  const manual = el("textarea");
  manual.readOnly = true;
  manual.rows = 7;
  manual.setAttribute("aria-label", "Nội dung gửi khách");
  manual.hidden = true;
  box.append(btn("Sao chép gửi khách", "btn-secondary btn-block", async () => {
    const text = cardMessage(card);
    try {
      await navigator.clipboard.writeText(text);
      manual.hidden = true;
      toast("Đã sao chép");
    } catch {
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      manual.setSelectionRange(0, text.length);
      toast("Chọn Sao chép để sao chép thủ công");
    }
  }), manual);
}

function usageForm(root, toast, id, onSaved, transactionId, appointment, ownerId, initialDate) {
  let busy = false;
  let dirty = false;
  loadInto(root, async () => {
    const [card, catalog, edit] = await Promise.all([
      cards.getCard(id, initialDate ?? appointment?.businessDate), getActiveCatalog(),
      transactionId ? maintenance.getRecord("income", transactionId) : null
    ]);
    if ((appointment || ownerId) && card?.customerId !== ownerId) throw new Error("Chủ thẻ đã thay đổi");
    const record = edit?.transaction;
    if (edit?.refunds.refunded) {
      root.append(el("p", "card", "Đang khóa sửa và xóa lượt dùng vì còn khoản hoàn. Xem chi tiết trong Thu chi."));
      return;
    }
    const usage = edit && card?.usages.find(row => row.transactionId === transactionId);
    if (edit && (!usage || usage.updatedAt !== record.updatedAt || record.deletedAt ||
        record.cardId !== id || record.cardUsageId !== usage.id)) throw new Error("Liên kết không hợp lệ");
    const available = card?.remainingSessions + (usage?.sessionsUsed ?? 0);
    if (!root.isConnected) return;
    if (!edit && card?.effectiveStatus !== "active") throw new Error("Thẻ không khả dụng");
    const operationId = crypto.randomUUID();
    const form = el("form", "card card-sale card-use");
    const count = numeric(usage?.sessionsUsed ?? 1);
    const balance = el("output");
    const date = input("date", record?.businessDate ?? initialDate ?? appointment?.businessDate ?? today());
    date.required = true;
    date.min = card.purchaseDate;
    if (card.expiryDate) date.max = card.expiryDate;
    const note = el("textarea");
    note.rows = 2;
    note.value = record?.note ?? "";
    note.maxLength = 5000;
    note.placeholder = "Có thể ghi tên người dùng chung";
    const actual = moneyInput(0);
    const difference = moneyInput(0);
    const save = el("button", "btn btn-primary btn-block", edit ? "Lưu thay đổi" : "Xác nhận sử dụng");
    save.type = "submit";
    const rows = [];
    let needsChoice = false;
    const suggestions = [];
    let upgrade = null;
    const missingChoice = () => needsChoice && !upgrade && !rows.length;
    let auto = true;

    function refresh() {
      const n = Number(count.value);
      const valid = Number.isInteger(n) && n > 0 && n <= available;
      balance.textContent = valid ? "Sau khi dùng còn " + (available - n) + " lượt"
        : "Chọn từ 1 đến " + available + " lượt";
      save.disabled = !valid || missingChoice();
      for (const { choice, panel, promote } of suggestions) {
        panel.hidden = upgrade === choice || rows.some(row => row.choice === choice);
        promote.disabled = Boolean(upgrade);
      }
      actual.readOnly = !rows.length && !upgrade;
      if (actual.readOnly) auto = true;
      if (auto) {
        try {
          const total = rows.reduce((sum, row) =>
            sum + integer(row.qty.value, "Số lượng") * readMoney(row.price, "Đơn giá"),
            upgrade ? readMoney(difference, "Chênh lệch") : 0);
          setMoney(actual, Number.isSafeInteger(total) ? total : null);
        } catch {
          setMoney(actual, null);
        }
      }
    }
    function change() {
      dirty = true;
      refresh();
    }
    function step(delta) {
      count.value = Math.min(available, Math.max(1, (Number(count.value) || 0) + delta));
      change();
    }
    const controls = el("div", "usage-count");
    controls.append(btn("−", "btn-secondary", () => step(-1)), field("Số lượt sử dụng", count),
      btn("+", "btn-secondary", () => step(1)));
    if (appointment) form.append(el("p", "text-secondary", "Chủ thẻ ghi nhận lượt đến"));
    form.append(el("h3", "card-title", card.ownerName), el("p", "", serviceName(card)),
      el("strong", "text-primary", (edit ? "Có thể dùng tối đa " : "Còn ") + available + " lượt"), controls, balance,
      field("Ngày sử dụng", date), field("Ghi chú", note));

    function section(title) {
      const panel = el("details");
      panel.append(el("summary", "", title));
      form.append(panel);
      return panel;
    }
    const replacement = section("Nâng cấp dịch vụ dùng thẻ");
    const fee = field("Tổng tiền chênh lệch (đ)", difference);
    function resetUpgrade(initial) {
      upgrade = null;
      setMoney(difference, 0);
      replacement.replaceChildren(replacement.firstChild);
      buildServicePicker(replacement, catalog, choice => {
        upgrade = choice;
        fee.hidden = cancel.hidden = false;
        replacement.firstChild.textContent = "Nâng cấp · " + choice.title;
        change();
      }, { single: true });
      const cancel = btn("Bỏ nâng cấp", "btn-text", () => {
        resetUpgrade();
        change();
      });
      replacement.firstChild.textContent = "Nâng cấp dịch vụ dùng thẻ";
      fee.hidden = cancel.hidden = true;
      replacement.append(fee, cancel);
      if (initial) {
        upgrade = initial;
        fee.hidden = cancel.hidden = false;
        replacement.firstChild.textContent = "Nâng cấp · " + (initial.title || serviceName(initial));
      }
    }
    const covered = edit?.items.find(row => row.cardUsageId);
    const feeItem = edit?.items.find(row => row.isUpgradeSurcharge);
    resetUpgrade(covered && (feeItem || !sameService(covered, card)) ? covered : null);
    setMoney(difference, feeItem?.unitPrice ?? 0);
    const extra = section("Thêm dịch vụ ngoài thẻ");
    const lines = el("div");
    extra.append(lines);
    function updateExtras() {
      extra.firstChild.textContent = "Thêm dịch vụ ngoài thẻ" + (rows.length ? " (" + rows.length + ")" : "");
      change();
    }
    function addExtra(choice) {
      const line = el("div", "card");
      const row = { choice, qty: numeric(choice.quantity ?? 1), price: moneyInput(choice.unitPrice ?? choice.price) };
      rows.push(row);
      line.append(el("strong", "", choice.title ?? serviceName(choice)), field("Số lượng", row.qty),
        field("Đơn giá (đ)", row.price), btn("Bỏ dịch vụ", "btn-text", () => {
          rows.splice(rows.indexOf(row), 1);
          line.remove();
          updateExtras();
        }));
      lines.append(line);
      updateExtras();
    }
    buildServicePicker(extra, catalog, addExtra);
    if (appointment) {
      const planned = plannedChoices(form, catalog, appointment);
      const coveredIndex = planned.findIndex(c => c && sameService(c, card));
      if (coveredIndex >= 0) {
        planned.splice(coveredIndex, 1);
        for (const choice of planned) if (choice) addExtra(choice);
        extra.open = rows.length > 0;
      } else if (planned.length) {
        needsChoice = true;
        replacement.before(el("p", "form-hint",
          "Dịch vụ dự kiến không trùng thẻ. Chọn nâng cấp hoặc thêm dịch vụ ngoài thẻ trước khi xác nhận."));
        for (const item of planned) {
          if (!item) continue;
          // Repeated bookings of the same service are separate choices.
          const choice = { ...item };
          const panel = el("div", "card");
          const promote = btn("Chọn nâng cấp", "btn-secondary", () => {
            resetUpgrade(choice);
            replacement.open = true;
            change();
          });
          panel.append(el("strong", "", choice.label), promote,
            btn("Tính ngoài thẻ", "btn-secondary", () => {
              addExtra(choice);
              extra.open = true;
            }));
          suggestions.push({ choice, panel, promote });
          replacement.before(panel);
        }
      }
      dirty = false;
    }
    if (edit) {
      for (const row of edit.items.sort((a, b) => a.position - b.position)) {
        if (!row.cardUsageId && !row.isUpgradeSurcharge) addExtra(row);
      }
      setMoney(actual, record.receivedAmount);
      auto = record.receivedAmount === record.subtotal;
      dirty = false;
    }
    actual.oninput = () => { auto = false; };
    form.oninput = form.onchange = event => {
      if (event.target.matches("[data-money]")) refresh();
      else if (event.target.type !== "search") change();
    };
    form.append(field("Thực thu (đ)", actual), save);
    refresh();
    if (edit) {
      form.append(btn("Xóa giao dịch", "btn-text btn-block", () => {
        if (!busy && confirm("Xóa giao dịch sử dụng thẻ đã lưu? Hoàn lại " + usage.sessionsUsed +
            " lượt và loại " + formatMoney(record.receivedAmount) + " khỏi doanh thu." +
            (dirty || hasMoneyChanges(root) ? " Các thay đổi chưa lưu sẽ bị bỏ." : ""))) submit(true);
      }));
    }
    form.onsubmit = event => {
      event.preventDefault();
      submit(false);
    };
    async function submit(deleting) {
      if (busy || missingChoice()) return;
      busy = form.inert = save.disabled = true;
      try {
        if (deleting) {
          await cards.deleteUsage(transactionId, record.updatedAt);
        } else {
          const payload = { operationId,
            cardId: id, expectedCardUpdatedAt: card.updatedAt, businessDate: date.value, note: note.value,
            sessionsUsed: integer(count.value, "Số lượt"), upgrade,
            surcharge: readMoney(difference, "Chênh lệch"),
            extras: rows.map(({ choice, qty, price }) => ({
              ...choice, quantity: integer(qty.value, "Số lượng"), unitPrice: readMoney(price, "Đơn giá")
            })),
            receivedAmount: readMoney(actual, "Thực thu")
          };
          if (appointment) {
            payload.appointmentId = appointment.id;
            payload.expectedAppointmentUpdatedAt = appointment.updatedAt;
            payload.customerId = ownerId;
          }
          if (edit) await cards.editUsage(transactionId, { ...payload, expectedUpdatedAt: record.updatedAt });
          else await cards.useCard(payload);
        }
        dirty = false;
        markMoneyClean(root);
      } catch (error) {
        toast(error.message || "Không thể trừ lượt", true);
        return;
      } finally {
        busy = form.inert = false;
        refresh();
      }
      onSaved(date.value);
    }
    markMoneyClean(form);
    root.append(form);
  });
  return guardForm(() => busy, () => dirty || hasMoneyChanges(root));
}

function showDetail(root, options, navigate, toast, origin) {
  let busy = false;
  loadInto(root, async () => {
    const card = options.saleId
      ? await cards.getCardBySale(options.saleId)
      : await cards.getCard(options.id);
    if (!card) throw new Error("Không tìm thấy thẻ");
    const box = el("article", "card card-detail");
    box.append(el("h3", "card-title", card.ownerName), el("p", "", serviceName(card)),
      el("h2", "text-primary", "Còn " + card.remainingSessions + "/" + card.totalSessions + " lượt"));
    if (card.effectiveStatus === "active") {
      box.append(btn("Sử dụng thẻ", "btn-primary btn-block", () =>
        navigate("use-card", { id: card.id, origin: options.origin })));
    }
    copyControl(box, card, toast);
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
    let latest;
    for (const usage of card.usages) {
      try { validateDate(usage.businessDate); } catch { continue; }
      latest = formatDate(usage.businessDate);
      history.append(el("p", "", latest + " · " + usage.sessionsUsed + " lượt · " +
        (serviceName(usage) || serviceName(card))));
      if (usage.note) history.append(el("p", "profile-note", usage.note));
      if (usage.transactionId) history.append(btn("Sửa / Xóa", "btn-text", () =>
        navigate("use-card", { id: card.id, transactionId: usage.transactionId, origin: options.origin })));
    }
    if (history.childElementCount) {
      history.prepend(el("h3", "card-title", "Lịch sử sử dụng"));
      box.append(el("strong", "", "Dùng gần nhất: " + latest), history);
    }
    if (card.status === "active" && !card.isTransferred) {
      box.append(btn("Sửa thông tin thẻ", "btn-secondary btn-block", () =>
        navigate("sell-card", { id: card.id, origin })));
      if (!card.hasActiveUsage) box.append(btn("Xóa thẻ", "btn-text btn-block", async () => {
        if (busy || !window.confirm("Xóa thẻ và loại " + formatMoney(card.receivedAmount) +
            " khỏi doanh thu? Có thể khôi phục từ thùng rác.")) return;
        busy = box.inert = true;
        try {
          await cards.deleteSale(card.saleTransactionId, card.updatedAt);
        } catch (error) {
          toast(error.message, true);
          return;
        } finally {
          busy = box.inert = false;
        }
        navigate(origin.route, origin);
      }));
    }
    root.append(box);
  });
  return guardForm(() => busy, () => false);
}

function saleForm(root, toast, initialId, onSaved, id, initialDate) {
  let busy = false;
  let dirty = false;
  loadInto(root, async () => {
    const [catalog, customers, card] = await Promise.all([
      getActiveCatalog(), listCustomers(), id ? cards.getCard(id) : null
    ]);
    if (id && !card) throw new Error("Không tìm thấy thẻ");
    if (!root.isConnected) return;
    const operationId = crypto.randomUUID();
    const form = el("form", "card card-sale");
    form.autocomplete = "off";
    let service = card;
    let getCustomer = () => card.customerId;
    if (card?.hasActiveUsage) {
      form.append(el("p", "form-hint", "Còn lượt sử dụng chưa xóa. Khóa chủ thẻ, dịch vụ, số lượt và thời hạn."),
        el("strong", "", card.ownerName), el("p", "", serviceName(card)));
    } else {
      getCustomer = buildCustomerPicker(form, customers, card?.customerId ?? initialId, { required: true });
      buildServicePicker(form, catalog, choice => {
        service = choice;
        dirty = true;
      }, { single: true, initial: card && { title: serviceName(card) } });
    }

    const bought = numeric();
    const bonus = numeric(0);
    const total = el("output", "text-primary", "Tổng lượt: —");
    const price = moneyInput();
    const actual = moneyInput();
    const date = input("date", initialDate ?? today());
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
    price.oninput = () => {
      if (auto) setMoney(actual, price.validity.valid ? readMoney(price, "Giá bán") : null);
    };
    bought.oninput = bonus.oninput = () => {
      const sum = Number(bought.value) + Number(bonus.value);
      total.textContent = "Tổng lượt: " + (bought.validity.valid && bonus.validity.valid &&
        Number(bought.value) > 0 && Number.isSafeInteger(sum) ? sum : "—");
    };
    if (card) {
      auto = false;
      bought.value = card.purchasedSessions;
      bonus.value = card.bonusSessions;
      bought.oninput();
      setMoney(price, card.salePrice);
      setMoney(actual, card.receivedAmount);
      date.value = card.purchaseDate;
      limited.checked = Boolean(card.expiryDate);
      expiry.value = card.expiryDate ?? "";
      limited.onchange();
      note.value = card.note ?? "";
      save.textContent = "Lưu thay đổi";
      if (card.hasActiveUsage) bought.disabled = bonus.disabled = limited.disabled = expiry.disabled = true;
    }
    form.oninput = form.onchange = event => {
      if (!event.target.matches("[data-money], [type=search]")) dirty = true;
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
        const payload = { operationId,
          customerId: getCustomer(), serviceId: service.serviceId, variantId: service.variantId,
          purchasedSessions: integer(bought.value, "Lượt mua"),
          bonusSessions: integer(bonus.value, "Lượt tặng"),
          salePrice: readMoney(price, "Giá bán"),
          receivedAmount: readMoney(actual, "Thực thu"),
          businessDate: date.value, expiryDate: limited.checked ? expiry.value : null,
          note: note.value
        };
        saved = card ? await cards.editSale(card.saleTransactionId, {
          ...payload, expectedUpdatedAt: card.updatedAt
        }) : await cards.sellCard(payload);
        dirty = false;
        markMoneyClean(root);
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
    markMoneyClean(form);
    root.append(form);
  });
  return guardForm(() => busy, () => dirty || hasMoneyChanges(root));
}

function guardForm(isBusy, isDirty) {
  function warnBeforeUnload(event) {
    if (isBusy() || isDirty()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }
  window.addEventListener("beforeunload", warnBeforeUnload);
  return () => {
    if (isBusy() || (isDirty() && !window.confirm("Bỏ nội dung thẻ chưa lưu?"))) return false;
    window.removeEventListener("beforeunload", warnBeforeUnload);
    return true;
  };
}

export function renderCardScreen(main, route, options, navigate, toast) {
  const origin = options?.origin || { route: route === "cards" ? "more" : "add" };
  const titles = { "use-card": "Sử dụng thẻ", cards: "Thẻ dịch vụ", "sell-card": "Bán thẻ", "card-detail": "Chi tiết thẻ" };
  const detail = () => navigate("card-detail", { id: options.id, origin });
  const back = () => navigate(origin.route, origin);
  const done = options?.onBack ?? (options?.onUsed ? back :
    options?.fromLedger ? () => navigate("calendar") : detail);
  const editing = route === "sell-card" && options?.id;
  const title = editing ? "Sửa thông tin thẻ" : options?.transactionId ? "Sửa lượt dùng thẻ" : titles[route];
  const root = screen(main, title, editing ? detail : route === "use-card" ? done : back);
  if (route === "use-card") return usageForm(root, toast, options.id, options.onUsed ?? done, options.transactionId,
    options.appointment, options.ownerId, options.onUsed ? origin.initialDate : undefined);
  if (route === "cards") renderCardList(root, navigate, null, options?.keyword);
  else if (route === "card-detail") return showDetail(root, options, navigate, toast, origin);
  else return saleForm(root, toast, origin.initialCustomerId ?? origin.customerId,
    id => navigate("card-detail", { id, origin }), editing, origin.initialDate);
}
