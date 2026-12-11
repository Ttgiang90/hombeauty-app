/**
 * HÔM BEAUTY APP
 * Ledger, Editor and Trash
 * Version 0.2.5
 */

import { openDB } from "../db.js";

import {
  today,
  formatMoney,
  formatNumber,
  normalizeText
} from "../utils.js";

import {
  getActiveCatalog
} from "../services/catalog.js";

import {
  maintenance
} from "../services/finance-maintenance.js";

import {
  calculateLineTotal
} from "../services/finance.js";

import {
  validateMoneyTotal
} from "../validation.js";

/* DOM HELPERS */

function el(tag, cls, text) {
  const n = document.createElement(tag);

  if (cls) n.className = cls;

  if (text != null) {
    n.textContent = text;
  }

  return n;
}

function button(text, style, action) {
  const n = el(
    "button",
    "btn " + style,
    text
  );

  n.type = "button";

  if (action) {
    n.addEventListener("click", action);
  }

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
  return String(date)
    .split("-").reverse().join("/");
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

  if (record.type === "refund") {
    return "Hoàn tiền";
  }

  if (record.type === "card_sale") {
    return "Bán thẻ dịch vụ";
  }

  return items.map(item =>
    itemName(item) +
    (
      item.quantity > 1
        ? " ×" + item.quantity
        : ""
    )
  ).join(", ") || "Khoản thu";
}

function signedAmount(kind, record) {
  if (kind === "expense") {
    return -BigInt(record.amount);
  }

  return BigInt(record.receivedAmount) *
    (record.type === "refund" ? -1n : 1n);
}

function moneyWithSign(value) {
  return (
    value > 0n ? "+" : ""
  ) + formatMoney(value);
}

function lockControls(root) {
  const controls = Array.from(
    root.querySelectorAll(
      "button,input,textarea,select"
    )
  );

  const states = controls.map(
    n => n.disabled
  );

  controls.forEach(
    n => { n.disabled = true; }
  );

  return () => {
    controls.forEach((n, i) => {
      n.disabled = states[i];
    });
  };
}

/* READ MONTH */

async function readMonth(month) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [
        "transactions",
        "transactionItems",
        "expenses"
      ],
      "readonly"
    );

    const range = IDBKeyRange.bound(
      month + "-01",
      month + "-31"
    );

    const income = tx
      .objectStore("transactions")
      .index("businessDate")
      .getAll(range);

    const expenses = tx
      .objectStore("expenses")
      .index("businessDate")
      .getAll(range);

    const items = tx
      .objectStore("transactionItems")
      .getAll();

    tx.oncomplete = () => resolve({
      transactions: income.result.filter(
        row => !row.deletedAt
      ),

      expenses: expenses.result.filter(
        row => !row.deletedAt
      ),

      items: items.result.filter(
        row => !row.deletedAt
      )
    });

    tx.onabort = () => reject(
      tx.error ||
      new Error("Không thể đọc sổ thu chi")
    );
  });
}

/* RECORD CARD */

function recordCard(kind, record, items) {
  const card = el("div", "card");

  card.append(
    el(
      "strong",
      "",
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
    card.append(
      el(
        "p",
        "text-secondary",
        record.note
      )
    );
  }

  return card;
}

/* MONTH CALENDAR */

export async function renderLedger(
  main,
  state,
  toast,
  onEdit
) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  const monthKey = state.month;
  const selected = state.selectedDate;

  const [year, month] =
    monthKey.split("-").map(Number);

  const nav = el(
    "div", "month-navigation"
  );

  const prev = el("button", "", "‹");
  prev.dataset.month = "-1";
  prev.setAttribute(
    "aria-label", "Tháng trước"
  );

  const next = el("button", "", "›");
  next.dataset.month = "1";
  next.setAttribute(
    "aria-label", "Tháng sau"
  );

  nav.append(
    prev,
    el(
      "div",
      "month-title",
      "Tháng " + month + ", " + year
    ),
    next
  );

  const loading = el(
    "p",
    "text-secondary",
    "Đang tải sổ thu chi..."
  );

  root.append(nav, loading);

  try {
    const data = await readMonth(monthKey);

    if (!root.isConnected) return;

    loading.remove();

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
      const id = item.transactionId;

      if (!itemMap.has(id)) {
        itemMap.set(id, []);
      }

      itemMap.get(id).push(item);
    }

    for (const t of data.transactions) {
      const amount = signedAmount(
        "income", t
      );

      const d = day(t.businessDate);

      d.income += amount;
      totalIncome += amount;

      const items =
        itemMap.get(t.id) || [];

      items.sort((a, b) =>
        (a.position ?? 0) -
        (b.position ?? 0)
      );

      d.records.push({
        kind: "income",
        record: t,
        items
      });
    }

    for (const expense of data.expenses) {
      const amount = BigInt(
        expense.amount
      );

      const d = day(
        expense.businessDate
      );

      d.expense += amount;
      totalExpense += amount;

      d.records.push({
        kind: "expense",
        record: expense,
        items: []
      });
    }

    /* MONTH SUMMARY */

    function summaryItem(label, amount, cls) {
      const n = el(
        "div", "summary-item"
      );

      n.append(
        el(
          "span",
          "summary-label",
          label
        ),

        el(
          "span",
          "summary-value " + cls,
          formatMoney(amount)
        )
      );

      return n;
    }

    const summary = el(
      "div", "month-summary"
    );

    const summaryGrid = el(
      "div", "summary-grid"
    );

    summaryGrid.append(
      summaryItem(
        "Tổng thu",
        totalIncome,
        "summary-income"
      ),

      summaryItem(
        "Tổng chi",
        totalExpense,
        "summary-expense"
      )
    );

    const balance = el(
      "div", "summary-balance"
    );

    balance.append(
      el(
        "span",
        "summary-label",
        "Chênh lệch thu chi"
      ),

      el(
        "span",
        "summary-value",
        formatMoney(
          totalIncome - totalExpense
        )
      )
    );

    summary.append(summaryGrid, balance);
    root.append(summary);

    /* CALENDAR GRID */

    const calendar = el(
      "div", "calendar-card"
    );

    const weekdays = el(
      "div", "calendar-weekdays"
    );

    for (const name of [
      "T2", "T3", "T4", "T5",
      "T6", "T7", "CN"
    ]) {
      weekdays.append(
        el(
          "div",
          "calendar-weekday",
          name
        )
      );
    }

    const cells = el(
      "div", "calendar-grid"
    );

    const first = new Date(
      Date.UTC(year, month - 1, 1)
    );

    const offset =
      (first.getUTCDay() + 6) % 7;

    const days = new Date(
      Date.UTC(year, month, 0)
    ).getUTCDate();

    for (let i = 0; i < offset; i++) {
      cells.append(el("div"));
    }

    for (let n = 1; n <= days; n++) {
      const date =
        monthKey + "-" +
        String(n).padStart(2, "0");

      const cell = el(
        "button", "calendar-day"
      );

      cell.type = "button";
      cell.dataset.date = date;

      cell.setAttribute(
        "aria-label", date
      );

      cell.setAttribute(
        "aria-pressed",
        String(date === selected)
      );

      if (date === today()) {
        cell.classList.add("today");
      }

      if (date === selected) {
        cell.classList.add("selected");
      }

      cell.append(
        el(
          "span",
          "calendar-day-number",
          String(n)
        )
      );

      const d = daily.get(date);

      if (d?.income) {
        cell.append(
          el(
            "span",
            "calendar-day-income",
            formatNumber(d.income)
          )
        );
      }

      if (d?.expense) {
        cell.append(
          el(
            "span",
            "calendar-day-expense",
            formatNumber(d.expense)
          )
        );
      }

      cells.append(cell);
    }

    const legend = el(
      "div", "calendar-legend"
    );

    legend.append(
      el(
        "span",
        "calendar-day-income",
        "● Thu"
      ),

      el(
        "span",
        "calendar-day-expense",
        "● Chi"
      )
    );

    calendar.append(
      weekdays, cells, legend
    );

    root.append(calendar);

    /* DAILY DETAILS */

    const detail = el(
      "div", "daily-section"
    );

    detail.append(
      el(
        "h3",
        "daily-title",
        dateLabel(selected)
      )
    );

    const records =
      daily.get(selected)?.records || [];

    records.sort((a, b) =>
      String(b.record.createdAt)
        .localeCompare(
          String(a.record.createdAt)
        )
    );

    if (!records.length) {
      detail.append(
        el(
          "div",
          "card text-secondary text-center",
          "Chưa có giao dịch trong ngày"
        )
      );
    }

    for (const row of records) {
      const card = recordCard(
        row.kind,
        row.record,
        row.items
      );

      card.append(
        button(
          "Sửa / Xóa ›",
          "btn-text btn-block",
          () => onEdit(
            row.kind,
            row.record.id
          )
        )
      );

      detail.append(card);
    }

    root.append(detail);

  } catch {
    if (!root.isConnected) return;

    root.replaceChildren(
      nav,

      el(
        "p",
        "text-secondary",
        "Không thể đọc sổ thu chi"
      )
    );

    toast("Lỗi tải dữ liệu", true);
  }
}

/* EDIT TRANSACTION */

export function renderLedgerEditor(
  main,
  target,
  toast,
  onSaved
) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  const income =
    target.kind === "income";

  let busy = false;
  let dirty = false;

  root.append(
    heading(
      income
        ? "Sửa khoản thu"
        : "Sửa khoản chi",
      "calendar"
    )
  );

  const loading = el(
    "p",
    "text-secondary",
    "Đang tải giao dịch..."
  );

  root.append(loading);

  async function load() {
    try {
      const data = await maintenance.getRecord(
        target.kind,
        target.id
      );

      const catalog =
        await getActiveCatalog();

      if (!root.isConnected) return;

      const record = income
        ? data.transaction
        : data;

      if (record.deletedAt) {
        throw new Error(
          "Giao dịch đang nằm trong thùng rác"
        );
      }

      loading.remove();

      const form = el("form", "card");

      const date = input(
        "date",
        record.businessDate
      );

      date.required = true;

      const note = el("textarea");

      note.value = record.note || "";
      note.maxLength = 5000;

      form.append(
        field("Ngày giao dịch", date)
      );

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

      form.append(
        field("Ghi chú", note)
      );

      const save = el(
        "button",
        "btn btn-primary btn-block",
        "Lưu thay đổi"
      );

      save.type = "submit";

      form.append(save);

      form.addEventListener(
        "input",
        () => { dirty = true; }
      );

      form.addEventListener(
        "change",
        () => { dirty = true; }
      );

      form.addEventListener(
        "submit",
        async event => {
          event.preventDefault();

          if (busy) return;

          let inputData;

          try {
            inputData = {
              ...collect(),

              businessDate: date.value,

              note: note.value,

              expectedUpdatedAt:
                record.updatedAt
            };

          } catch (error) {
            toast(error.message, true);
            return;
          }

          busy = true;

          const unlock =
            lockControls(root);

          let success = false;

          try {
            if (income) {
              await maintenance.editIncome(
                record.id,
                inputData
              );

            } else {
              await maintenance.editExpense(
                record.id,
                inputData
              );
            }

            success = true;
            dirty = false;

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
        }
      );

      const remove = button(
        "Chuyển vào thùng rác",
        "btn-danger btn-block",
        async () => {
          if (busy) return;

          const message = dirty
            ? "Bỏ thay đổi chưa lưu và xóa giao dịch?"
            : "Chuyển giao dịch vào thùng rác?";

          if (!window.confirm(message)) {
            return;
          }

          busy = true;

          const unlock =
            lockControls(root);

          let success = false;

          try {
            await maintenance.deleteRecord(
              target.kind,
              record.id,
              record.updatedAt
            );

            success = true;
            dirty = false;

          } catch (error) {
            toast(error.message, true);

          } finally {
            busy = false;
            unlock();
          }

          if (success) {
            toast("Đã chuyển vào thùng rác");
            onSaved(record.businessDate);
          }
        }
      );

      root.append(form, remove);

      root.append(
        el(
          "p",
          "text-secondary",
          "Có thể khôi phục giao dịch trong mục Khác → Thùng rác."
        )
      );

    } catch (error) {
      if (!root.isConnected) return;

      loading.textContent =
        error.message ||
        "Không thể tải giao dịch";
    }
  }

  /* INCOME EDITOR */

  function buildIncomeEditor(
    form,
    record,
    existing,
    catalog
  ) {
    const rows = [];

    const list = el("div");

    const total = el(
      "h3",
      "text-primary",
      formatMoney(record.subtotal)
    );

    const actual = numeric(
      record.receivedAmount
    );

    actual.className = "amount-input";

    function collectLines() {
      if (!rows.length) {
        throw new Error(
          "Cần ít nhất một dịch vụ"
        );
      }

      return rows.map(row => ({
        ...row.identity,

        quantity: integer(
          row.qty.value,
          "Số lượng"
        ),

        unitPrice: integer(
          row.price.value,
          "Đơn giá"
        )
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
      identity,
      name,
      quantity,
      unitPrice
    ) {
      const card = el("div", "card");

      const qty = numeric(quantity);
      const price = numeric(unitPrice);

      const row = {
        identity,
        qty,
        price
      };

      rows.push(row);

      qty.addEventListener(
        "input", refresh
      );

      price.addEventListener(
        "input", refresh
      );

      const remove = button(
        "Bỏ dịch vụ",
        "btn-text",
        () => {
          const index =
            rows.indexOf(row);

          if (index >= 0) {
            rows.splice(index, 1);
          }

          card.remove();

          dirty = true;

          refresh();
        }
      );

      card.append(
        el("strong", "", name),
        field("Số lượng", qty),
        field("Đơn giá (đ)", price),
        remove
      );

      list.append(card);
    }

    existing.sort((a, b) =>
      (a.position ?? 0) -
      (b.position ?? 0)
    );

    for (const item of existing) {
      addLine(
        { id: item.id },
        itemName(item),
        item.quantity,
        item.unitPrice
      );
    }

    /* ADD SERVICE */

    const choices = [];

    for (const group of catalog.serviceGroups) {
      for (
        const service of
        catalog.services.filter(
          s => s.groupId === group.id
        )
      ) {
        const name =
          group.name + " · " +
          service.name;

        choices.push({
          serviceId: service.id,
          variantId: null,
          name,
          price: service.defaultPrice
        });

        for (
          const variant of
          catalog.serviceVariants.filter(
            v => v.serviceId === service.id
          )
        ) {
          choices.push({
            serviceId: service.id,
            variantId: variant.id,

            name:
              name + " · " +
              variant.name,

            price: variant.defaultPrice
          });
        }
      }
    }

    const search = input("search");
    search.placeholder = "Tìm dịch vụ";

    const picker = el("select");

    function fill() {
      const key =
        normalizeText(search.value);

      picker.replaceChildren(
        option("", "Chọn dịch vụ")
      );

      choices.forEach((choice, i) => {
        if (
          normalizeText(choice.name)
            .includes(key)
        ) {
          picker.append(
            option(
              String(i),

              choice.name + " · " +
              formatMoney(choice.price)
            )
          );
        }
      });
    }

    search.addEventListener(
      "input", fill
    );

    fill();

    const add = button(
      "+ Thêm dịch vụ",
      "btn-secondary btn-block",
      () => {
        if (picker.value === "") {
          toast("Hãy chọn dịch vụ", true);
          return;
        }

        const choice =
          choices[Number(picker.value)];

        if (!choice) return;

        addLine(
          {
            serviceId: choice.serviceId,
            variantId: choice.variantId
          },

          choice.name,
          1,
          choice.price
        );

        picker.value = "";
        dirty = true;

        refresh();
      }
    );

    const useTotal = button(
      "Dùng tổng giá dịch vụ",
      "btn-text btn-block",
      () => {
        try {
          actual.value =
            String(calculate());

          dirty = true;

        } catch (error) {
          toast(error.message, true);
        }
      }
    );

    form.append(
      list,
      field("Tìm dịch vụ", search),
      field("Dịch vụ bổ sung", picker),
      add,

      el(
        "p",
        "form-label",
        "Tổng giá dịch vụ"
      ),

      total,

      field("Thực thu (đ)", actual),

      useTotal
    );

    return () => ({
      items: collectLines(),

      receivedAmount: integer(
        actual.value,
        "Thực thu"
      )
    });
  }

  /* EXPENSE EDITOR */

  function buildExpenseEditor(
    form,
    record,
    catalog
  ) {
    const category = el("select");

    category.required = true;

    category.append(
      option(
        record.categoryId,
        record.categoryNameSnapshot +
        " (hiện tại)"
      )
    );

    for (
      const item of catalog.expenseCategories
    ) {
      if (item.id !== record.categoryId) {
        category.append(
          option(item.id, item.name)
        );
      }
    }

    category.value = record.categoryId;

    const amount = numeric(
      record.amount
    );

    amount.className = "amount-input";

    form.append(
      field(
        "Danh mục chi phí",
        category
      ),

      field(
        "Số tiền chi (đ)",
        amount
      )
    );

    return () => ({
      categoryId: category.value,

      amount: integer(
        amount.value,
        "Số tiền chi"
      )
    });
  }

  load();

  return function canLeave() {
    if (busy) {
      toast("Đang lưu giao dịch", true);
      return false;
    }

    return !dirty || window.confirm(
      "Rời màn hình và bỏ thay đổi chưa lưu?"
    );
  };
}

/* TRASH */

export function renderTrash(
  main,
  toast
) {
  const root = el("section", "screen");

  main.replaceChildren(root);

  let busy = false;

  const list = el("div");

  root.append(
    heading("Thùng rác", "more"),

    el(
      "p",
      "text-secondary",
      "Giao dịch đã xóa không được tính vào tổng thu chi."
    ),

    list
  );

  async function reload() {
    list.replaceChildren(
      el(
        "p",
        "text-secondary",
        "Đang tải thùng rác..."
      )
    );

    try {
      const rows =
        await maintenance.listTrash();

      if (!root.isConnected) return;

      list.replaceChildren();

      if (!rows.length) {
        list.append(
          el(
            "div",
            "card text-center text-secondary",
            "Thùng rác trống"
          )
        );

        return;
      }

      for (const row of rows) {
        const card = recordCard(
          row.kind,
          row.record,
          row.items
        );

        card.append(
          el(
            "p",
            "text-secondary",
            "Ngày giao dịch: " +
            dateLabel(
              row.record.businessDate
            )
          )
        );

        const restore = button(
          "Khôi phục",
          "btn-secondary btn-block",
          async () => {
            if (busy) return;

            if (!window.confirm(
              "Khôi phục giao dịch về ngày ban đầu?"
            )) return;

            busy = true;

            const unlock =
              lockControls(root);

            try {
              await maintenance.restoreRecord(
                row.kind,
                row.record.id,
                row.record.updatedAt
              );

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
          "p",
          "text-secondary",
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
      toast(
        "Đang khôi phục giao dịch",
        true
      );

      return false;
    }

    return true;
  };
}

/* END LEDGER */
