import { monthGrid } from "./month-grid.js";
import { visitBenefits } from "./benefits.js";
import { dateValue } from "./date-time.js";
import { loadPersonal, transfers, signed, labels } from "../services/personal.js";
import { rankStores, requestRankState } from "../services/rank-settings.js";
import { customerRanks } from "../services/ranks.js";
import { editableCustomer, profileButton } from "./customer-editor.js";
import { monthlyKpi } from "../services/reports.js";
import { percentage } from "../report-format.js";
import { moneyInput, readMoney, setMoney, markMoneyClean, hasMoneyChanges } from "../money.js";
import { icon, withFaceMark, lightAction as action } from "../icons.js";
import { cards, validateRefundUsage, sameServiceSnapshot } from "../services/cards.js";
/**
 * HÔM BEAUTY APP
 * Ledger, Editor and Trash - V0.3.3.4
 */

import { openDB } from "../db.js";
import { today, formatMoney, sameJson } from "../utils.js";
import { getActiveCatalog } from "../services/catalog.js";
import { maintenance, refundBasis, validateRefundAllocations } from "../services/finance-maintenance.js";
import { calculateLineTotal, validateRevenue } from "../services/finance.js";
import { listCustomers } from "../services/customers.js";
import { validateMoneyTotal } from "../validation.js";
import {
  agreementField, dayField, optionalField, noteView, quantityCounter,
  buildCustomerPicker,
  buildServicePicker
} from "./finance.js";

/* DOM HELPERS */

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function button(text, style, action) {
  const n = el("button", "btn " + style, text);
  n.type = "button";
  if (action) n.addEventListener("click", action);
  return n;
}

function routeButton(text, route) {
  const n = button(text, "btn-text");
  n.dataset.route = route;
  return n;
}

function heading(title, backRoute) {
  const n = el("div", "screen-heading");

  n.append(
    el("h2", "screen-title", title),
    routeButton("‹ Quay lại", backRoute)
  );

  n.firstChild.dataset.workspaceTitle = "";
  n.lastElementChild.dataset.workspaceBack = "";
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

function field(label, control) {
  const n = el("label", "form-group");

  n.append(
    el("span", "form-label", label),
    control
  );

  return n;
}

function option(value, text) {
  const n = el("option", "", text);
  n.value = value;
  return n;
}

function dateLabel(date) {
  return String(date).split("-").reverse().join("/");
}

function itemName(item) {
  return item.serviceNameSnapshot +
    (
      item.variantNameSnapshot
        ? " · " + item.variantNameSnapshot
        : ""
    );
}

function recordTitle(kind, record, items) {
  if (kind === "expense") {
    return record.categoryNameSnapshot;
  }

  if (record.type === "collection") return "Thu nợ";
  if (record.type === "openingDebt") return "Nợ cũ · "+formatMoney(record.openingAmount);
  if (record.type === "refund") {
    return "Hoàn tiền";
  }

  if (record.type === "card_sale") {
    return "Bán gói";
  }

  const gifts = [record.giftName && "Dùng quà · "+record.giftName, record.issuedGiftName && "Tặng · "+record.issuedGiftName];
  return gifts.filter(Boolean).concat(items.map(item => {
    if (item.giftSession) return itemName(item)+" × "+item.quantity+" · "+formatMoney(0);
    if (item.isUpgradeSurcharge) return "Phụ thu nâng cấp";
    if (item.cardUsageId) return "Sử dụng gói · " + itemName(item) + " · " + item.quantity + " lượt";
    return itemName(item) + (item.quantity > 1 ? " ×" + item.quantity : "");
  })).join(", ") || "Khoản thu";
}

function signedAmount(kind, record) {
  if (kind === "expense") {
    return -BigInt(record.amount);
  }

  return BigInt(record.receivedAmount) *
    (record.type === "refund" ? -1n : 1n);
}

function moneyWithSign(value) {
  return (value > 0n ? "+" : "") + formatMoney(value);
}

function lockControls(root) {
  const controls = Array.from(
    root.querySelectorAll(
      "button,input,textarea,select"
    )
  );

  const states = controls.map(n => n.disabled);

  controls.forEach(n => {
    n.disabled = true;
  });

  return () => controls.forEach((n, i) => {
    n.disabled = states[i];
  });
}

/* READ MONTH */

async function readMonth(month, currentDay, selected) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([
      "transactions",
      "transactionItems",
      "expenses",
      "monthlyGoals",
      "cards", "cardUsages", "appointments",
      "customers", ...rankStores
    ], "readonly");
    const readRanks = requestRankState(tx);

    const range = IDBKeyRange.bound(
      month + "-01",
      month + "-31"
    );

    const income = tx
      .objectStore("transactions")
      .index("businessDate")
      .getAll(range);

    // Lifetime ranks, refunds and reverse links can span multiple months.
    // Read one consistent snapshot only when there are income actions to show.
    const links = {};
    income.onsuccess = () => {
      const visible = income.result.filter(row => !row.deletedAt && row.businessDate === selected);
      if (!visible.length) return;
      const store = tx.objectStore("transactions");
      const full = visible.some(row => row.customerId || row.type === "refund" || row.cardUsageId);
      const records = full ? store.getAll() : store.index("relatedTransactionId").getAll();
      records.onsuccess = () => {
        links.transactions = full ? records.result : [...visible, ...records.result];
      };
      for (const name of ["cards", "cardUsages", "appointments"]) {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => { links[name] = request.result; };
      }
    };

    const current = currentDay.startsWith(month) ? null :
      tx.objectStore("transactions").index("businessDate").getAll(currentDay);
    const goal = tx.objectStore("monthlyGoals").index("month").get(month);

    const expenses = tx
      .objectStore("expenses")
      .index("businessDate")
      .getAll(range);

    const items = tx
      .objectStore("transactionItems")
      .getAll();

    const customers = tx
      .objectStore("customers")
      .getAll();

    tx.oncomplete = () => resolve({
      readRanks,
      todayIncome: current?.result.filter(row => !row.deletedAt),
      target: goal.result?.targetAmount,
      transactions: income.result.filter(
        row => !row.deletedAt && row.type!=="openingDebt"
      ),

      expenses: expenses.result.filter(
        row => !row.deletedAt
      ),

      items: items.result.filter(
        row => !row.deletedAt
      ),

      links: { ...links, customers: customers.result, transactionItems: items.result },
      customers: customers.result
    });

    tx.onabort = () => reject(
      tx.error ||
      new Error("Không thể đọc sổ thu chi")
    );
  });
}

/* RECORD CARD */

function recordCard(
  kind, record, items, customerMap
) {
  const card = el("div", "card");

  if (kind === "income") {
    const customer =
      customerMap.get(record.customerId);

    const name = !record.customerId
      ? "Khách lẻ"
      : customer
        ? customer.name
        : "Hồ sơ không khả dụng";

    card.append(withFaceMark(el("p", "text-secondary", name), customer));
  }

  card.append(
    el(
      "strong", "",
      recordTitle(kind, record, items)
    ),

    el(
      "h3",
      kind === "income"
        ? "summary-income"
        : "summary-expense",

      moneyWithSign(
        signedAmount(kind, record)
      )
    )
  );

  if (record.note) {
    const note = el(
      "p", "text-secondary", record.note
    );

    note.style.whiteSpace = "pre-wrap";
    note.style.overflowWrap = "anywhere";

    card.append(note);
  }

  return card;
}

// Presentation only. The maintenance transaction remains authoritative,
// including version checks, appointment reopening and linked refund guards.
function dailyPermissions(data, itemMap, customers) {
  const transactions = new Map(data.transactions?.map(t => [t.id, t]));
  const packages = new Map(data.cards?.map(card => [card.id, card]));
  const sales = new Map();
  for (const card of data.cards ?? []) {
    const key = card.saleTransactionId;
    sales.set(key, sales.has(key) ? null : card);
  }
  const appointments = new Map();
  for (const row of data.appointments ?? []) {
    if (!row.transactionId) continue;
    appointments.set(row.transactionId, appointments.has(row.transactionId) ? null : row);
  }
  const usageLinks = new Set(data.cardUsages?.map(row => row.transactionId));
  const lineLinks = new Set(data.transactionItems.filter(row => row.cardUsageId).map(row => row.transactionId));
  const related = new Map();
  for (const row of transactions.values()) {
    if (!row.relatedTransactionId) continue;
    if (!related.has(row.relatedTransactionId)) related.set(row.relatedTransactionId, []);
    related.get(row.relatedTransactionId).push(row);
  }

  function validSale(card) {
    if (!card || card.deletedAt || !customers.has(card.customerId) || customers.get(card.customerId).deletedAt) return false;
    const sale = transactions.get(card.saleTransactionId);
    const items = itemMap.get(card.saleTransactionId);
    return sale?.type === "card_sale" && sale.isVisit === false && !sale.deletedAt && !sale.cardId && !sale.cardUsageId &&
      !sale.relatedTransactionId && !sale.appointmentId && !appointments.has(sale.id) && !related.has(sale.id) &&
      !usageLinks.has(sale.id) && !lineLinks.has(sale.id) && sales.get(sale.id) === card &&
      sale.customerId === card.customerId && sale.businessDate === card.purchaseDate &&
      items?.length === 1 && sameServiceSnapshot(items[0], card);
  }

  function service(record) {
    if (record?.type !== "service" || record.deletedAt || record.relatedTransactionId ||
        sales.has(record.id) || !record.updatedAt) return;
    const history = related.get(record.id) ?? [];
    if (history.some(row => row.type !== "refund")) return;
    const locked = history.some(row => !row.deletedAt);
    const booking = appointments.get(record.id);
    if (record.appointmentId ? booking?.id !== record.appointmentId ||
        booking.deletedAt || booking.status !== "completed" : appointments.has(record.id)) return;
    if (record.cardUsageId) {
      const card = packages.get(record.cardId);
      if (!validSale(card)) return;
      // readUsage rejects external links. The refund validator expects the
      // source's own history removed, as in writeRefund.
      validateRefundUsage({ ...data, transactions: data.transactions.filter(row =>
        row.relatedTransactionId !== record.id) }, record);
      return { detail: true, usage: !locked, card: { id: card.id } };
    }
    if (record.cardId || usageLinks.has(record.id) || lineLinks.has(record.id)) return;
    const items = itemMap.get(record.id);
    if (!items?.length) return;
    validateRevenue(items, record.receivedAmount);
    return { detail: true, remove: !locked };
  }

  return ({ kind, record }) => {
    if (kind === "expense") return { detail: true, remove: !!record.updatedAt };
    if (record.type === "card_sale") {
      return validSale(sales.get(record.id)) ? { card: { saleId: record.id } } : null;
    }
    try {
      if (record.type !== "refund") return service(record);
      const source = transactions.get(record.relatedTransactionId);
      if (!service(source) || !source.isVisit || source.customerId !== record.customerId ||
          record.cardId || record.cardUsageId || !record.updatedAt) return;
      const items = itemMap.get(source.id);
      if (!sameJson(record.refundBasis, refundBasis(source, items))) return;
      validateRefundAllocations(record, items, related.get(source.id).length === 1);
      return { detail: true, remove: true };
    } catch {
      // A corrupt link cannot authorize a write or hide the rest of the day.
      return null;
    }
  };
}

function dailyCard({ kind, record, items }, customers) {
  const card = el("div", "card daily-record");
  const amount = signedAmount(kind, record);
  const tone = amount > 0n ? "summary-income" : amount < 0n ? "summary-expense" : "text-secondary";
  const customer = customers.get(record.customerId);
  const title = kind === "expense" ? record.categoryNameSnapshot :
    !record.customerId ? "Khách lẻ" : customer?.name ?? "Hồ sơ không khả dụng";
  const name = el("strong", "record-name", title);
  withFaceMark(name, customer);
  if (customer && !customer.deletedAt) name.append(profileButton(customer.id));
  card.append(name, el("strong", "record-amount " + tone, moneyWithSign(amount)));
  if (kind === "income") {
    const description = record.type === "card_sale" && items.length
      ? "Bán gói · " + itemName(items[0]) : recordTitle(kind, record, items);
    card.append(el("p", "record-service", description));
  }
  if (record.note) {
    const note = noteView(record.note);
    note.classList.add("record-note", "text-secondary");
    card.append(note);
  }
  return card;
}

/* MONTH CALENDAR */

export async function renderLedger(
  main, state, toast, onEdit, onCard, refresh, onCollection
) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  root.classList.add("ledger");
  const currentDay = today();
  const monthKey = state.month;
  const selected = state.selectedDate;

  const [year, month] =
    monthKey.split("-").map(Number);

  const nav = el("div", "month-navigation");

  const prev = el("button");
  prev.innerHTML = icon("back");
  prev.dataset.month = "-1";
  prev.setAttribute("aria-label", "Tháng trước");

  const next = el("button");
  next.innerHTML = icon("next");
  next.dataset.month = "1";
  next.setAttribute("aria-label", "Tháng sau");

  nav.append(
    prev,

    el(
      "div", "month-title",
      "Tháng " + month + ", " + year
    ),

    next
  );

  nav.querySelector(".month-title").classList.add("full-month");
  next.before(el("div", "month-title short-month", month + "/" + year));

  const loading = el(
    "p", "text-secondary",
    "Đang tải sổ thu chi..."
  );

  root.append(nav, loading);

  try {
    const data = await readMonth(monthKey, currentDay, selected);

    if (!root.isConnected) return;

    loading.remove();

    const visibleIds = new Set(data.transactions.filter(row => row.businessDate === selected && row.customerId)
      .map(row => row.customerId));
    const { rules } = data.readRanks();
    const ranks = customerRanks(data.links.transactions ?? [], currentDay, visibleIds, data.items, rules);
    const customerMap = new Map(
      data.customers.map(row => {
        const rank = ranks.get(row.id) ?? null;
        return [row.id, { ...row, rank, rankStyle: rules.tiers[rank] }];
      })
    );

    const daily = new Map();

    let totalIncome = 0n;
    let totalExpense = 0n;

    function day(date) {
      if (!daily.has(date)) {
        daily.set(date, {
          income: 0n,
          expense: 0n,
          records: []
        });
      }

      return daily.get(date);
    }

    const itemMap = new Map();

    for (const item of data.items) {
      if (!itemMap.has(item.transactionId)) {
        itemMap.set(item.transactionId, []);
      }

      itemMap.get(item.transactionId).push(item);
    }

    for (const t of data.transactions) {
      const amount = signedAmount("income", t);
      const d = day(t.businessDate);

      d.income += amount;
      totalIncome += amount;

      const items = itemMap.get(t.id) || [];

      items.sort((a, b) =>
        (a.position ?? 0) - (b.position ?? 0)
      );

      d.records.push({
        kind: "income",
        record: t,
        items
      });
    }

    for (const expense of data.expenses) {
      const amount = BigInt(expense.amount);
      const d = day(expense.businessDate);

      d.expense += amount;
      totalExpense += amount;

      d.records.push({
        kind: "expense",
        record: expense,
        items: []
      });
    }

    /* MONTH SUMMARY */

    const revenue = data.todayIncome
      ? data.todayIncome.reduce((sum, row) => sum + signedAmount("income", row), 0n)
      : daily.get(currentDay)?.income ?? 0n;
    const hero = el("div", "ledger-revenue");
    hero.append(summaryItem("Doanh thu ròng hôm nay", revenue, "today-net"));
    hero.querySelector(".summary-label").classList.add("full-today");
    hero.firstChild.prepend(el("span", "summary-label short-today", "Ròng hôm nay"));
    const progress = el("button", "ledger-kpi");
    progress.type = "button";
    progress.dataset.route = "kpi";
    progress.dataset.kpiMonth = monthKey;
    let status = "Đặt mục tiêu";
    if (data.target != null) {
      const events = data.transactions.map(row => ({ row, revenue: signedAmount("income", row) }));
      const kpi = monthlyKpi(events, monthKey + "-01", currentDay, data.target, {});
      status = kpi.actual && kpi.completion ? percentage(kpi.completion) : "Chưa đến kỳ";
    }
    progress.append(el("span", "summary-label", "KPI T" + month), el("strong", "", status));
    progress.insertAdjacentHTML("beforeend", icon("next"));
    hero.append(progress);

    const summary = el("div", "month-summary");
    const summaryGrid = el("div", "summary-grid");
    summaryGrid.append(
      summaryItem("Tổng thu", totalIncome, "summary-income"),
      summaryItem("Tổng chi", totalExpense, "summary-expense"),
      summaryItem("Chênh lệch", totalIncome - totalExpense, "summary-balance")
    );
    summary.append(hero, nav, summaryGrid);
    root.append(summary);

    /* CALENDAR */

    const calendar = monthGrid(monthKey,selected,currentDay,daily);
    root.append(calendar);

    /* DAILY DETAILS */

    const detail = el("div", "daily-section");

    const records = daily.get(selected)?.records || [];
    const expenseCount = records.filter(row => row.kind === "expense").length;
    const refunds = records.filter(row => row.record.type === "refund").length;
    const incomeCount = records.filter(({record}) => record.type === "service" || record.type === "card_sale" || record.type==="collection").length;
    const heading = el("div", "daily-heading");
    const counts = el("span", "daily-counts text-secondary");
    counts.append(el("span", "summary-income", incomeCount + " thu"), " · ",
      el("span", "", refunds + " hoàn"), " · ", el("span", "", expenseCount + " chi"));
    heading.append(el("h3", "daily-title", dateLabel(selected)), counts);
    detail.append(heading);

    records.sort((a, b) =>
      String(b.record.createdAt).localeCompare(
        String(a.record.createdAt)
      )
    );

    if (!records.length) {
      detail.append(el(
        "div",
        "card text-secondary text-center",
        "Chưa có giao dịch trong ngày"
      ));
    }

    const permissions = dailyPermissions(data.links, itemMap, customerMap);
    async function remove({ kind, record, items }) {
      if (!root.isConnected || root.inert) return;
      const customer = kind === "income" ? customerMap.get(record.customerId)?.name : null;
      const label = [customer, recordTitle(kind, record, items)].filter(Boolean).join(" · ");
      const amount = moneyWithSign(signedAmount(kind, record));
      const warning = record.appointmentId ? "\nLịch hẹn sẽ trở lại trạng thái chờ." : "";
      if (!confirm("Chuyển giao dịch vào thùng rác?\n" + dateLabel(selected) +
          " · " + label + " · " + amount + warning)) return;
      root.inert = true;
      try {
        await maintenance.deleteRecord(kind, record.id, record.updatedAt);
      } catch (error) {
        root.inert = false;
        toast(error.message || "Không thể chuyển giao dịch vào thùng rác.", true);
        return;
      }
      toast("Đã chuyển vào thùng rác");
      if (root.isConnected) refresh();
    }

    for (const row of records) {
      const card = dailyCard(row, customerMap);
      detail.append(card);
      if (row.record.type === "collection") {
        const actions = el("div", "record-actions");
        actions.append(action("Chi tiết công nợ", "details", () => onCollection(row.record)));
        card.append(actions);
        continue;
      }
      const allowed = permissions(row);
      if (!allowed) continue;
      const actions = el("div", "record-actions");
      if (allowed.detail) actions.append(action("Chi tiết", "details", () => onEdit(row.kind, row.record.id)));
      if (allowed.usage) actions.append(action("Sửa lượt", "edit", () =>
        onCard({ ...allowed.card, transactionId: row.record.id, fromLedger: true })));
      if (allowed.card) actions.append(action("Xem gói", "card", () => onCard(allowed.card)));
      if (allowed.remove) {
        const trash = action("Xóa", "trash", () => remove(row));
        trash.classList.add("record-delete");
        actions.append(trash);
      }
      card.append(actions);
    }

    root.append(detail);
    loadPersonal().then(({ value }) => {
      if (!root.isConnected) return;
      const moved = transfers(value, selected);
      if (moved.length && !records.length) detail.querySelector(".text-center")?.remove();
      for (const row of moved) {
        detail.append(el("p", "card", "Chuyển nội bộ · " + labels[row.kind] + " · " + formatMoney(-signed(row))));
      }
    }).catch(() => { if (root.isConnected) toast("Không đọc được chuyển quỹ", true); });

  } catch {
    if (!root.isConnected) return;

    root.replaceChildren(
      nav,

      el(
        "p", "text-secondary",
        "Không thể đọc sổ thu chi"
      )
    );

    toast("Lỗi tải dữ liệu", true);
  }
}

/* EDIT TRANSACTION */

export function renderLedgerEditor(
  main, options, toast, onSaved, navigate
) {
  const { resumeEditor, ...target } = options;
  let editor;
  const root = el("section", "screen");

  main.replaceChildren(root);

  const income = target.kind === "income";

  let busy = false;
  let dirty = false;

  const title = heading("Chi tiết giao dịch", "calendar");
  const back = title.lastElementChild;
  if (navigate) {
    delete back.dataset.route;
    back.onclick = () => navigate(target.origin.route, target.origin);
  }
  root.append(title);

  function editingTitle(label) {
    title.querySelector("h2").textContent = label;
    if (navigate) back.onclick = () => navigate("edit-finance", target);
    window.scrollTo(0, 0);
  }

  const loading = el(
    "p", "text-secondary",
    "Đang tải giao dịch..."
  );

  root.append(loading);

  function showRefunds({ transaction, refunds }, panel, actions, allowed) {
    const { source, items, history, version, refunded } = refunds;
    const editing = transaction.type === "refund";
    let reopen;
    function refundAction(label, glyph, old) {
      const show = () => openForm(old);
      if (resumeEditor?.refundId === (old?.id ?? null)) reopen = show;
      return action(label, glyph, show);
    }
    const remaining = source.receivedAmount - refunded;
    if (editing) {
      panel.append(el("h3", "card-title", "Hoàn tiền · " + formatMoney(-transaction.receivedAmount)));
      if (transaction.note) panel.append(noteView(transaction.note));
      panel.append(el("p", "text-secondary", "Giao dịch gốc · " + dateLabel(source.businessDate)));
    }
    panel.append(el("strong", "", source.cardUsageId ? "Sử dụng gói" : "Phục vụ"));
    for (const item of items) {
      const line = el("div", "detail-item");
      line.append(el("span", "", item.isUpgradeSurcharge ? "Phụ thu nâng cấp" : itemName(item)),
        el("span", "text-secondary", item.quantity + " × " + formatMoney(item.unitPrice)),
        el("strong", "", formatMoney(item.lineTotal)));
      panel.append(line);
    }
    panel.append(
      el("h3", "text-primary", "Thực thu ban đầu " + formatMoney(source.receivedAmount)),
      el("p", "", "Tổng đã hoàn " + formatMoney(refunded)),
      el("strong", "", "Còn được hoàn " + formatMoney(remaining))
    );
    if (source.note) panel.append(noteView(source.note, "Ghi chú giao dịch gốc"));
    if (refunded) panel.append(el("p", "text-secondary",
      "Đang khóa sửa và xóa giao dịch gốc vì còn khoản hoàn."));
    const others = history.filter(row => row.id !== transaction.id);
    if (others.length) panel.append(el("h3", "card-title", "Lịch sử hoàn tiền"));
    for (const row of others.sort((a, b) => b.businessDate.localeCompare(a.businessDate))) {
      const entry = el("div", "usage-row", dateLabel(row.businessDate) + " · " +
        formatMoney(-row.receivedAmount) + (row.deletedAt ? " · Đã xóa" : ""));
      if (row.note) entry.append(noteView(row.note));
      if (!editing && !row.deletedAt && allowed.detail) entry.append(refundAction("Sửa / Xóa khoản hoàn", "edit", row));
      panel.append(entry);
    }
    if (editing) actions.append(refundAction("Sửa", "edit", transaction));
    else if (!source.receivedAmount) {
      panel.append(el("p", "text-secondary", "Không có thực thu nên không có số tiền để hoàn."));
    } else if (!remaining) {
      panel.append(el("p", "text-secondary", "Đã hoàn toàn bộ"));
    } else if (source.businessDate > today()) {
      panel.append(el("p", "text-secondary", "Chưa thể hoàn tiền trước ngày giao dịch."));
    } else if (remaining > 0) {
      actions.append(refundAction("Hoàn tiền", "restore", null));
    }
    return reopen;

    function openForm(old) {
      if (busy || ((dirty || hasMoneyChanges(root)) && !window.confirm("Bỏ thay đổi chưa lưu?"))) return;
      dirty = false;
      root.replaceChildren(root.firstElementChild, panel);
      panel.querySelectorAll("button").forEach(node => node.remove());
      editor = { refundId: old?.id ?? null };
      editingTitle(old ? "Sửa khoản hoàn" : "Hoàn tiền");
      const form = el("form", "card");
      const amount = moneyInput(old?.receivedAmount ?? null);
      const date = input("date", old?.businessDate ?? today());
      date.min = source.businessDate;
      date.max = today();
      date.required = true;
      const note = el("textarea");
      note.maxLength = 5000;
      note.value = old?.note ?? "";
      const operationId = crypto.randomUUID();
      const limit = remaining + (old?.receivedAmount ?? 0);
      form.append(field("Số tiền hoàn (đ)", amount),
        el("p", "text-secondary", "Tối đa " + formatMoney(limit)),
        dayField("Ngày hoàn", date), optionalField("Ghi chú hoàn tiền", note),
        el("button", "btn btn-primary btn-block", "Lưu khoản hoàn"));
      form.oninput = event => { if (event.target !== amount) dirty = true; };
      form.onsubmit = event => {
        event.preventDefault();
        submit(false);
      };
      if (old) form.append(button("Chuyển vào thùng rác", "btn-danger btn-block", () => submit(true)));
      root.append(form);
      if (!editing) amount.focus();

      async function submit(remove) {
        if (busy) return;
        let unlock, saved;
        try {
          const receivedAmount = remove ? old.receivedAmount : readMoney(amount, "Tiền hoàn");
          if (!receivedAmount || receivedAmount > limit) throw Error("Số tiền hoàn không hợp lệ");
          const message = remove ? "Chuyển khoản hoàn vào thùng rác?" :
            (old ? "Cập nhật khoản hoàn " : "Xác nhận hoàn ") +
            formatMoney(receivedAmount) + " ngày " + dateLabel(dateValue(date)) + "?";
          if (!window.confirm(message)) return;
          busy = true;
          unlock = lockControls(root);
          const payload = { operationId, version, expectedUpdatedAt: old?.updatedAt,
            receivedAmount, businessDate: dateValue(date), note: note.value };
          if (remove) saved = await maintenance.deleteRecord("income", old.id, old.updatedAt);
          else if (old) saved = await maintenance.editRefund(old.id, payload);
          else saved = await maintenance.saveRefund(source.id, payload);
          dirty = false;
          markMoneyClean(root);
        } catch (error) {
          toast(error.message, true);
        } finally {
          busy = false;
          unlock?.();
        }
        if (saved) onSaved(saved.businessDate);
      }
    }
  }

  async function load() {
    try {
      const { data, customer, allowed } = await maintenance.getRecord(target.kind, target.id, (data, links) => {
        const record = income ? data.transaction : data;
        const customers = new Map(links.customers.map(row => [row.id, row]));
        const items = new Map();
        for (const row of links.transactionItems) {
          if (row.deletedAt) continue;
          if (!items.has(row.transactionId)) items.set(row.transactionId, []);
          items.get(row.transactionId).push(row);
        }
        for (const rows of items.values()) rows.sort((a, b) => a.position - b.position);
        const customer = customers.get(record.customerId);
        if (record.agreedAmount) record.collected=links.transactions.reduce((sum,t)=>
          !t.deletedAt && t.debtId===record.id ? sum+t.receivedAmount : sum,0);
        const rank = customer && customerRanks(links.transactions, today(), new Set([customer.id]),
          links.transactionItems, links.rules).get(customer.id);
        return { data, customer: customer && { ...customer, rank, rankStyle: links.rules.tiers[rank] },
          allowed: dailyPermissions(links, items, customers)({ kind: target.kind, record }) };
      });
      if (!root.isConnected) return;
      const record = income ? data.transaction : data;
      if (record.deletedAt) {
        throw new Error(
          "Giao dịch đang nằm trong thùng rác"
        );
      }

      if (!allowed?.detail) throw Error("Liên kết giao dịch không hợp lệ.");
      loading.remove();
      let reopenRefund;
      const panel = el("section", "card transaction-view");
      const actions = el("div", "record-actions");
      panel.append(el("p", "text-secondary", dateLabel(record.businessDate)));
      if (income) {
        panel.append(customer && !customer.deletedAt
          ? editableCustomer(customer, { heading: true })
          : el("h3", "card-title", record.customerId ? "Hồ sơ không khả dụng" : "Khách lẻ"));
        if (record.issuedGiftId) panel.append(button("Đã tặng · "+record.issuedGiftName,"btn-text",()=>
          navigate("card-detail",{giftAction:"detail",id:record.issuedGiftId,origin:target})));
        if (record.agreedAmount) panel.append(el("p","text-primary","Giá chốt "+formatMoney(record.agreedAmount)+
          " · Còn nợ "+formatMoney(record.agreedAmount-record.receivedAmount-record.collected)));
        reopenRefund = showRefunds(data, panel, actions, allowed);
        if (allowed.usage && navigate) actions.prepend(action("Sửa lượt", "edit", () =>
          navigate("use-card", { ...allowed.card, transactionId: record.id, origin: target.origin,
            onBack: () => navigate("edit-finance", target),
            onUsed: () => navigate(target.origin.route, target.origin) })));
        if (allowed.card && navigate) actions.append(action("Xem gói", "card", () =>
          navigate("card-detail", { ...allowed.card, origin: target })));
      } else {
        panel.append(el("h3", "card-title", record.categoryNameSnapshot),
          el("strong", "summary-expense", "Khoản chi " + formatMoney(record.amount)));
        if (record.note) panel.append(noteView(record.note));
      }
      if (allowed.remove) {
        if (record.type !== "refund") actions.prepend(action("Sửa", "edit", () => edit(data, panel)));
        const remove = action("Xóa", "trash", () => removeRecord(record));
        remove.classList.add("record-delete");
        actions.append(remove);
      }
      if (actions.childElementCount) panel.append(actions);
      root.append(panel);
      // Only reopen actions still offered for the freshly read transaction.
      if (resumeEditor?.edit && allowed.remove && record.type !== "refund") return edit(data, panel);
      reopenRefund?.();
    } catch (error) {
      loading.textContent = error.message || "Không thể tải giao dịch";
      root.append(loading);
    }
  }

  async function edit(data, panel) {
    if (busy) return;
    busy = panel.inert = true;
    try {
      const record = income ? data.transaction : data;
      const [catalog, records] = await Promise.all([getActiveCatalog(), income ? listCustomers() : []]);
      if (!root.isConnected) return;
      const form = el("form", "card ledger-edit");
      const date = input(
        "date", record.businessDate
      );

      date.required = true;

      const note = el("textarea");

      note.value = record.note || "";
      note.maxLength = 5000;

      form.append(
        dayField("Ngày giao dịch", date)
      );

      const getCustomerId = income
        ? buildCustomerPicker(
            form,
            records,
            record.customerId
          )
        : null;

      const collect = income
        ? buildIncomeEditor(
            form,
            record,
            data.items,
            catalog
          )
        : buildExpenseEditor(
            form,
            record,
            catalog
          );

      const perks=income && await visitBenefits(form,catalog,date,getCustomerId,null,
        ()=>data.items.map(i=>i.groupId),true,record,collect.quantity);
      if (perks) form.append(perks.box);
      if (record.issuedGiftId) form.append(el("p","form-hint","Đã tặng · "+record.issuedGiftName));
      form.append(optionalField(
        income ? "Ghi chú lần phục vụ" : "Ghi chú",
        note
      ));

      const save = el(
        "button",
        "btn btn-primary btn-block",
        "Lưu thay đổi"
      );

      save.type = "submit";

      form.append(save);

      markMoneyClean(form);
      form.oninput = form.onchange = event => {
        if (!event.target.matches("[data-money]")) dirty = true;
      };

      form.addEventListener("submit", async event => {
        event.preventDefault();

        if (busy) return;

        let inputData;

        try {
          inputData = {
            ...collect(),
            businessDate: dateValue(date),
            note: note.value,
            expectedUpdatedAt: record.updatedAt
          };

          if (income) {
            inputData.customerId = getCustomerId();
            if ((inputData.agreedAmount ?? null)!==(record.agreedAmount ?? null) &&
                !confirm(inputData.agreedAmount ? "Ghi nợ trên hóa đơn này với giá chốt "+formatMoney(inputData.agreedAmount)+"?" :
                "Bỏ ghi nợ trên hóa đơn này?")) return;
            Object.assign(inputData,perks.read());
            const {sale,cardId,grant,giftId,receivedAmount,items}=inputData;
            if (sale || cardId || giftId || grant) {
              if (!inputData.customerId) throw Error("Chọn hồ sơ khách hàng.");
              if (sale && items.length!==1)
                throw Error("Giữ một dòng dịch vụ để bán gói.");
              const preview=[dateLabel(inputData.businessDate)];
              if (sale) preview.push("Giá gói "+formatMoney(calculateLineTotal(items[0].quantity,items[0].unitPrice)),
                "Bán gói "+sale.purchasedSessions+" lượt · Dùng ngay "+sale.immediate+
                (sale.expiryDate ? " · Hạn "+dateLabel(sale.expiryDate) : ""));
              if (cardId) preview.push("Dùng 1 lượt · "+perks.packageLabel(),
                "Các dòng dịch vụ giữ lại được tính riêng.");
              if (giftId) preview.push("Dùng 1 lượt quà");
              if (grant) preview.push("Tặng "+grant.name+" · "+grant.purchasedSessions+" lượt · Dùng ngay "+grant.immediate);
              preview.push("Thực thu "+formatMoney(record.receivedAmount)+" → "+formatMoney(receivedAmount));
              if (!confirm(preview.join("\n")+"\nLưu thay đổi?")) return;
            }
          }

        } catch (error) {
          toast(error.message, true);
          return;
        }

        busy = true;

        const unlock = lockControls(root);

        let success = false;

        try {
          if (income) {
            await maintenance.editIncome(
              record.id, inputData
            );
          } else {
            await maintenance.editExpense(
              record.id, inputData
            );
          }

          success = true;
          dirty = false;
          markMoneyClean(root);

        } catch (error) {
          toast(
            error.message ||
            "Không thể lưu thay đổi",
            true
          );

        } finally {
          busy = false;
          unlock();
        }

        if (success) {
          toast("Đã lưu thay đổi");
          onSaved(inputData.businessDate);
        }
      });

      editor = { edit: true };
      editingTitle(income ? "Sửa khoản thu" : "Sửa khoản chi");
      root.replaceChildren(title, form);
    } catch (error) {
      toast(error.message || "Không thể mở giao dịch", true);
    } finally {
      busy = panel.inert = false;
    }
  }

  async function removeRecord(record) {
    if (busy || !confirm("Chuyển giao dịch vào thùng rác?" +
        (record.appointmentId ? "\nLịch hẹn sẽ trở lại trạng thái chờ." : ""))) return;
    busy = true;
    const unlock = lockControls(root);
    try {
      await maintenance.deleteRecord(target.kind, record.id, record.updatedAt);
    } catch (error) {
      toast(error.message, true);
      return;
    } finally {
      busy = false;
      unlock();
    }
    toast("Đã chuyển vào thùng rác");
    onSaved(record.businessDate);
  }

  /* INCOME EDITOR */

  function buildIncomeEditor(
    form, record, existing, catalog
  ) {
    const rows = [];
    const list = el("div");

    const total = el(
      "h3", "text-primary",
      formatMoney(record.subtotal)
    );

    const actual = moneyInput(record.receivedAmount);

    actual.className = "amount-input";

    function collectLines() {
      return rows.map(row => ({
        ...row.identity,

        quantity: integer(
          row.qty.value, "Số lượng"
        ),

        unitPrice: readMoney(row.price, "Đơn giá")
      }));
    }

    function calculate() {
      return validateMoneyTotal(
        collectLines().map(line =>
          calculateLineTotal(
            line.quantity,
            line.unitPrice
          )
        )
      );
    }

    function refresh() {
      try {
        total.textContent =
          formatMoney(calculate());

      } catch {
        total.textContent =
          "Kiểm tra dịch vụ và đơn giá";
      }
    }

    function addLine(
      identity, name, quantity, unitPrice, giftSession=false
    ) {
      const card = el("div", "entry-line");

      const qty = numeric(quantity);
      const price = moneyInput(unitPrice);

      const row = {
        identity, qty, price
      };

      rows.push(row);
      if (giftSession) {
        list.append(el("p","form-hint","Quà · "+name+" × "+quantity+" · "+formatMoney(0)));
        return;
      }

      qty.addEventListener("input", refresh);
      price.addEventListener("input", refresh);

      const remove = button(
        "Bỏ dịch vụ",
        "btn-text",
        () => {
          const index = rows.indexOf(row);

          if (index >= 0) {
            rows.splice(index, 1);
          }

          card.remove();

          dirty = true;

          refresh();
        }
      );

      const sum = el("strong", "text-primary");
      const update = () => {
        try { sum.textContent = formatMoney(calculateLineTotal(integer(qty.value, "Số lượng"), readMoney(price, "Đơn giá"))); }
        catch { sum.textContent = "—"; }
      };
      update();
      price.oninput = qty.oninput = update;
      price.setAttribute("aria-label", "Đơn giá (đ)");
      remove.setAttribute("aria-label", "Bỏ dịch vụ");
      remove.innerHTML = icon("trash");
      card.append(el("strong", "", name), remove, price, quantityCounter(qty, delta => {
        try {
          qty.value = String(Math.max(1, integer(qty.value, "Số lượng") + delta));
          qty.dispatchEvent(new Event("input", { bubbles: true }));
        } catch (error) { toast(error.message, true); }
      }), sum);

      list.append(card);
    }

    existing.sort((a, b) =>
      (a.position ?? 0) - (b.position ?? 0)
    );

    for (const item of existing) {
      addLine(
        { id: item.id },
        itemName(item),
        item.quantity,
        item.unitPrice, item.giftSession
      );
    }

    /* SHARED DIRECT SERVICE PICKER */

    buildServicePicker(
      form,
      catalog,
      choice => {
        addLine(
          {
            serviceId: choice.serviceId,
            variantId: choice.variantId
          },

          choice.label,

          1,

          choice.price
        );

        dirty = true;

        refresh();
      }, { browse: true }
    );

    const useTotal = button(
      "Dùng tổng giá dịch vụ",
      "btn-text btn-block",

      () => {
        try {
          setMoney(actual, calculate());
          agreement.update();

        } catch (error) {
          toast(error.message, true);
        }
      }
    );

    form.append(
      list,

      el(
        "p", "form-label",
        "Tổng giá dịch vụ"
      ),

      total,

      field("Thực thu (đ)", actual),

      useTotal
    );

    const agreement=agreementField(form,actual,record);
    const collect = () => ({
      agreedAmount:agreement.read(),
      items: collectLines(),

      receivedAmount: readMoney(actual, "Thực thu")
    });
    collect.quantity=()=>rows.length===1 ? Number(rows[0].qty.value) : null;
    return collect;
  }

  /* EXPENSE EDITOR */

  function buildExpenseEditor(
    form, record, catalog
  ) {
    const category = el("select");

    category.required = true;

    category.append(option(
      record.categoryId,
      record.categoryNameSnapshot + " (hiện tại)"
    ));

    for (const item of catalog.expenseCategories) {
      if (item.id !== record.categoryId) {
        category.append(
          option(item.id, item.name)
        );
      }
    }

    category.value = record.categoryId;

    const amount = moneyInput(record.amount);

    amount.className = "amount-input";

    form.append(
      field("Số tiền chi (đ)", amount),
      field("Danh mục chi phí", category)
    );

    return () => ({
      categoryId: category.value,

      amount: readMoney(amount, "Số tiền chi")
    });
  }

  canLeave.context = () => ({ ...target, resumeEditor: dirty || hasMoneyChanges(root) ? null : editor });
  canLeave.ready = load();
  return canLeave;

  function canLeave() {
    if (busy) {
      toast("Đang lưu giao dịch", true);
      return false;
    }

    return !(dirty || hasMoneyChanges(root)) || window.confirm(
      "Rời màn hình và bỏ thay đổi chưa lưu?"
    );
  }
}

/* TRASH */

export function renderTrash(main, toast) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  let busy = false;

  const list = el("div");

  root.append(
    heading("Thùng rác", "more"),

    el(
      "p", "text-secondary",
      "Giao dịch đã xóa không được tính vào tổng thu chi."
    ),

    list
  );

  async function reload() {
    list.replaceChildren(el(
      "p", "text-secondary",
      "Đang tải thùng rác..."
    ));

    try {
      const [rows, customers] =
        await Promise.all([
          maintenance.listTrash(),
          listCustomers()
        ]);

      if (!root.isConnected) return;

      const customerMap = new Map(
        customers.map(row => [row.id, row])
      );

      list.replaceChildren();

      if (!rows.length) {
        list.append(el(
          "div",
          "card text-center text-secondary",
          "Thùng rác trống"
        ));

        return;
      }

      for (const row of rows) {
        const card = recordCard(
          row.kind,
          row.record,
          row.items,
          customerMap
        );

        card.append(el(
          "p", "text-secondary",
          "Ngày giao dịch: " +
          dateLabel(row.record.businessDate)
        ));

        const restore = button(
          "Khôi phục",
          "btn-secondary btn-block",

          async () => {
            if (busy) return;

            if (!window.confirm(
              "Khôi phục giao dịch về ngày ban đầu?"
            )) return;

            busy = true;

            const unlock = lockControls(root);

            try {
              if (row.kind === "income" && row.record.type === "card_sale") {
                await cards.restoreSale(row.record.id, row.record.updatedAt);
              } else if (row.kind === "income" && row.record.cardUsageId) {
                await cards.restoreUsage(row.record.id, row.record.updatedAt);
              } else {
                await maintenance.restoreRecord(row.kind, row.record.id, row.record.updatedAt);
              }

              toast("Đã khôi phục giao dịch");

              await reload();

            } catch (error) {
              toast(error.message, true);

            } finally {
              busy = false;
              unlock();
            }
          }
        );

        card.append(restore);
        list.append(card);
      }

    } catch {
      if (!root.isConnected) return;

      list.replaceChildren(
        el(
          "p", "text-secondary",
          "Không thể tải thùng rác"
        ),

        button(
          "Thử lại",
          "btn-outline btn-block",
          reload
        )
      );
    }
  }

  reload();

  return () => {
    if (busy) {
      toast("Đang khôi phục giao dịch", true);
      return false;
    }

    return true;
  };
}

/* END LEDGER */

export function summaryItem(label, amount, cls) {
  const n = el("div", "summary-item");

  n.append(
    el("span", "summary-label", label),

    el(
      "span",
      "summary-value " + cls,
      formatMoney(amount)
    )
  );

  return n;
}
