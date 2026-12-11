/**
 * HOM BEAUTY
 * Finance Screens - V0.2.4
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
  createIncome,
  createExpense,
  calculateLineTotal
} from "../services/finance.js";

import {
  validateMoneyTotal
} from "../validation.js";

/* DOM HELPERS */

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function btn(text, style, action) {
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

function routeButton(text, route, style) {
  const n = btn(text, style);
  n.dataset.route = route;
  return n;
}

function field(label, control) {
  const wrap = el("label", "form-group");

  wrap.append(
    el("span", "form-label", label),
    control
  );

  return wrap;
}

function input(type, value = "") {
  const n = el("input");
  n.type = type;
  n.value = value;
  return n;
}

function numeric(value = "") {
  const n = input("text", value);

  n.inputMode = "numeric";
  n.pattern = "[0-9]+";
  n.autocomplete = "off";
  n.required = true;

  return n;
}

function integer(value, label) {
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(
      label + " không hợp lệ"
    );
  }

  const n = Number(value);

  if (!Number.isSafeInteger(n)) {
    throw new Error(
      label + " vượt giới hạn"
    );
  }

  return n;
}

function option(value, text) {
  const n = el("option", "", text);
  n.value = value;
  return n;
}

/* FINANCE ENTRY */

export function renderFinanceEntry(
  main,
  kind,
  toast,
  onSaved
) {
  const income = kind === "income";

  const root = el("section", "screen");

  main.replaceChildren(root);

  let busy = false;
  let dirty = false;

  const heading = el(
    "div", "screen-heading"
  );

  heading.append(
    el(
      "h2",
      "screen-title",
      income ? "Ghi thu" : "Ghi chi"
    ),
    routeButton(
      "‹ Quay lại",
      "add",
      "btn-text"
    )
  );

  root.append(heading);

  const loading = el(
    "p",
    "text-secondary",
    "Đang tải danh mục..."
  );

  root.append(loading);

  async function load() {
    try {
      const catalog =
        await getActiveCatalog();

      if (!root.isConnected) return;

      loading.remove();

      const form = el("form", "card");

      const date = input(
        "date", today()
      );

      date.required = true;

      const note = el("textarea");

      note.placeholder =
        "Ghi chú nếu cần";

      note.maxLength = 5000;

      form.append(
        field("Ngày giao dịch", date)
      );

      let collect;

      if (income) {
        collect = buildIncome(
          form, catalog
        );
      } else {
        collect = buildExpense(
          form, catalog
        );
      }

      form.append(
        field("Ghi chú", note)
      );

      const save = el(
        "button",
        "btn btn-primary btn-block",
        income
          ? "Lưu khoản thu"
          : "Lưu khoản chi"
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

          let data;

          try {
            data = {
              ...collect(),
              businessDate: date.value,
              note: note.value
            };
          } catch (error) {
            toast(error.message, true);
            return;
          }

          busy = true;

          const controls = Array.from(
            root.querySelectorAll(
              "input, button, select, textarea"
            )
          );

          const disabled = controls.map(
            n => n.disabled
          );

          controls.forEach(n => {
            n.disabled = true;
          });

          let saved = false;

          try {
            if (income) {
              await createIncome(data);
            } else {
              await createExpense(data);
            }

            saved = true;
            dirty = false;

          } catch (error) {
            toast(
              error.message ||
              "Không thể lưu giao dịch",
              true
            );

          } finally {
            busy = false;

            controls.forEach((n, i) => {
              n.disabled = disabled[i];
            });
          }

          if (saved) {
            toast(
              income
                ? "Đã lưu khoản thu"
                : "Đã lưu khoản chi"
            );

            onSaved(data.businessDate);
          }
        }
      );

      root.append(form);

    } catch {
      loading.textContent =
        "Không thể tải danh mục. " +
        "Vui lòng quay lại và thử lại.";

      toast("Lỗi tải danh mục", true);
    }
  }

  /* INCOME FORM */

  function buildIncome(form, catalog) {
    const choices = [];

    for (
      const group of catalog.serviceGroups
    ) {
      const services =
        catalog.services.filter(
          s => s.groupId === group.id
        );

      for (const service of services) {
        choices.push({
          serviceId: service.id,
          variantId: null,
          price: service.defaultPrice,
          label:
            group.name + " · " +
            service.name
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
            price: variant.defaultPrice,
            label:
              group.name + " · " +
              service.name + " · " +
              variant.name
          });
        }
      }
    }

    const search = input("search");

    search.placeholder =
      "Tìm tên dịch vụ...";

    const picker = el("select");

    function fillPicker() {
      const keyword = normalizeText(
        search.value
      );

      const previous = picker.value;

      picker.replaceChildren(
        option("", "Chọn dịch vụ")
      );

      choices.forEach((choice, i) => {
        if (
          normalizeText(choice.label)
            .includes(keyword)
        ) {
          picker.append(
            option(
              String(i),
              choice.label + " · " +
              formatMoney(choice.price)
            )
          );
        }
      });

      if (
        Array.from(picker.options)
          .some(o => o.value === previous)
      ) {
        picker.value = previous;
      }
    }

    search.addEventListener(
      "input", fillPicker
    );

    fillPicker();

    const rows = [];

    const lineList = el("div");

    const subtotal = el(
      "h3", "text-primary", "0 đ"
    );

    const actual = numeric("0");

    actual.className = "amount-input";

    let autoActual = true;

    actual.addEventListener(
      "input",
      () => { autoActual = false; }
    );

    function collectItems() {
      return rows.map(row => ({
        serviceId: row.choice.serviceId,
        variantId: row.choice.variantId,
        quantity: integer(
          row.qty.value, "Số lượng"
        ),
        unitPrice: integer(
          row.price.value, "Đơn giá"
        )
      }));
    }

    function refresh() {
      try {
        const items = collectItems();

        const totals = items.map(
          (item, index) => {
            const amount =
              calculateLineTotal(
                item.quantity,
                item.unitPrice
              );

            rows[index].total.textContent =
              formatMoney(amount);

            return amount;
          }
        );

        const total =
          validateMoneyTotal(totals);

        subtotal.textContent =
          formatMoney(total);

        if (autoActual) {
          actual.value = String(total);
        }

      } catch {
        subtotal.textContent =
          "Kiểm tra lại số lượng và giá";
      }
    }

    function addLine(choice) {
      const box = el("div", "card");

      const qty = numeric("1");

      const price = numeric(
        String(choice.price)
      );

      const total = el(
        "strong",
        "text-primary",
        formatMoney(choice.price)
      );

      const row = {
        choice,
        qty,
        price,
        total
      };

      rows.push(row);

      const remove = btn(
        "Bỏ dịch vụ",
        "btn-text",
        () => {
          const index =
            rows.indexOf(row);

          if (index >= 0) {
            rows.splice(index, 1);
          }

          box.remove();
          dirty = true;
          refresh();
        }
      );

      qty.addEventListener(
        "input", refresh
      );

      price.addEventListener(
        "input", refresh
      );

      box.append(
        el(
          "strong",
          "",
          choice.label
        ),
        field("Số lượng", qty),
        field("Đơn giá (đ)", price),
        total,
        remove
      );

      lineList.append(box);

      dirty = true;

      refresh();
    }

    const add = btn(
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

        addLine(choice);

        picker.value = "";
      }
    );

    const reset = btn(
      "Dùng tổng giá dịch vụ",
      "btn-text btn-block",
      () => {
        autoActual = true;
        refresh();
      }
    );

    if (!choices.length) {
      form.append(
        el(
          "p",
          "text-secondary",
          "Chưa có dịch vụ đang hoạt động."
        ),
        routeButton(
          "Thiết lập danh mục dịch vụ",
          "service-catalog",
          "btn-secondary btn-block"
        )
      );
    }

    form.append(
      field("Tìm dịch vụ", search),
      field("Dịch vụ", picker),
      add,
      lineList,
      el("p", "form-label", "Tổng giá"),
      subtotal,
      field("Thực thu (đ)", actual),
      reset
    );

    return () => ({
      items: collectItems(),
      receivedAmount: integer(
        actual.value, "Thực thu"
      )
    });
  }

  /* EXPENSE FORM */

  function buildExpense(form, catalog) {
    const category = el("select");

    category.required = true;

    category.append(
      option("", "Chọn danh mục chi phí")
    );

    for (
      const item of catalog.expenseCategories
    ) {
      category.append(
        option(item.id, item.name)
      );
    }

    const amount = numeric();

    amount.placeholder = "0";
    amount.className = "amount-input";

    if (!catalog.expenseCategories.length) {
      form.append(
        routeButton(
          "Thiết lập danh mục chi phí",
          "expense-catalog",
          "btn-secondary btn-block"
        )
      );
    }

    form.append(
      field("Danh mục chi phí", category),
      field("Số tiền chi (đ)", amount)
    );

    return () => ({
      categoryId: category.value,
      amount: integer(
        amount.value, "Số tiền chi"
      )
    });
  }

  load();

  return function canLeave() {
    if (busy) {
      toast(
        "Đang lưu, vui lòng chưa rời màn hình",
        true
      );

      return false;
    }

    return !dirty || window.confirm(
      "Rời màn hình và bỏ nội dung chưa lưu?"
    );
  };
}

/* READ MONTH ATOMICALLY */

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

    const expense = tx
      .objectStore("expenses")
      .index("businessDate")
      .getAll(range);

    const items = tx
      .objectStore("transactionItems")
      .getAll();

    tx.oncomplete = () => resolve({
      transactions: income.result.filter(
        t => !t.deletedAt
      ),
      expenses: expense.result.filter(
        e => !e.deletedAt
      ),
      items: items.result
    });

    tx.onabort = () => reject(
      tx.error ||
      new Error("Không thể đọc sổ thu chi")
    );
  });
}

/* MONTH CALENDAR */

export async function renderFinanceCalendar(
  main,
  state,
  toast
) {
  const monthKey = state.month;
  const selected = state.selectedDate;

  const [year, month] =
    monthKey.split("-").map(Number);

  const root = el("section", "screen");

  main.replaceChildren(root);

  const navigation = el(
    "div", "month-navigation"
  );

  const previous = el("button", "", "‹");
  previous.dataset.month = "-1";
  previous.setAttribute(
    "aria-label", "Tháng trước"
  );

  const next = el("button", "", "›");
  next.dataset.month = "1";
  next.setAttribute(
    "aria-label", "Tháng sau"
  );

  navigation.append(
    previous,
    el(
      "div",
      "month-title",
      "Tháng " + month + ", " + year
    ),
    next
  );

  root.append(navigation);

  const content = el("div");

  content.append(
    el(
      "p",
      "text-secondary",
      "Đang tải sổ thu chi..."
    )
  );

  root.append(content);

  try {
    const data = await readMonth(monthKey);

    if (!root.isConnected) return;

    content.replaceChildren();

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

    const itemsByTransaction =
      new Map();

    for (const item of data.items) {
      const id = item.transactionId;

      if (!itemsByTransaction.has(id)) {
        itemsByTransaction.set(id, []);
      }

      itemsByTransaction.get(id).push(item);
    }

    for (const t of data.transactions) {
      const amount =
        BigInt(t.receivedAmount) *
        (t.type === "refund" ? -1n : 1n);

      const d = day(t.businessDate);

      d.income += amount;
      totalIncome += amount;

      const names = (
        itemsByTransaction.get(t.id) || []
      ).map(item =>
        item.serviceNameSnapshot +
        (
          item.variantNameSnapshot
            ? " · " + item.variantNameSnapshot
            : ""
        ) +
        (
          item.quantity > 1
            ? " ×" + item.quantity
            : ""
        )
      );

      d.records.push({
        title:
          t.type === "refund"
            ? "Hoàn tiền"
            : names.join(", ") || "Khoản thu",
        amount,
        kind: "income",
        note: t.note,
        createdAt: t.createdAt
      });
    }

    for (const e of data.expenses) {
      const amount = BigInt(e.amount);

      const d = day(e.businessDate);

      d.expense += amount;
      totalExpense += amount;

      d.records.push({
        title: e.categoryNameSnapshot,
        amount,
        kind: "expense",
        note: e.note,
        createdAt: e.createdAt
      });
    }

    /* SUMMARY */

    const summary = el(
      "div", "month-summary"
    );

    const grid = el(
      "div", "summary-grid"
    );

    function summaryItem(label, value, cls) {
      const box = el(
        "div", "summary-item"
      );

      box.append(
        el("span", "summary-label", label),
        el(
          "span",
          "summary-value " + cls,
          formatMoney(value)
        )
      );

      return box;
    }

    grid.append(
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

    summary.append(grid, balance);

    content.append(summary);

    /* CALENDAR GRID */

    const calendar = el(
      "div", "calendar-card"
    );

    const weekdays = el(
      "div", "calendar-weekdays"
    );

    for (
      const label of
      ["T2","T3","T4","T5","T6","T7","CN"]
    ) {
      weekdays.append(
        el("div", "calendar-weekday", label)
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
      const key =
        monthKey + "-" +
        String(n).padStart(2, "0");

      const cell = el(
        "button", "calendar-day"
      );

      cell.type = "button";
      cell.dataset.date = key;

      cell.setAttribute(
        "aria-pressed",
        String(key === selected)
      );

      cell.setAttribute(
        "aria-label", key
      );

      if (key === today()) {
        cell.classList.add("today");
      }

      if (key === selected) {
        cell.classList.add("selected");
      }

      cell.append(
        el(
          "span",
          "calendar-day-number",
          String(n)
        )
      );

      const d = daily.get(key);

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

    calendar.append(weekdays, cells);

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

    calendar.append(legend);

    content.append(calendar);

    /* DAILY RECORDS */

    const detail = el(
      "div", "daily-section"
    );

    detail.append(
      el(
        "h3",
        "daily-title",
        selected.split("-")
          .reverse().join("/")
      )
    );

    const selectedDay =
      daily.get(selected);

    const records =
      selectedDay?.records || [];

    if (!records.length) {
      detail.append(
        el(
          "div",
          "card text-secondary text-center",
          "Chưa có giao dịch trong ngày"
        )
      );
    }

    records.sort((a, b) =>
      String(b.createdAt).localeCompare(
        String(a.createdAt)
      )
    );

    for (const record of records) {
      const box = el(
        "div", "card"
      );

      box.append(
        el("strong", "", record.title),
        el(
          "h3",
          record.kind === "income"
            ? "summary-income"
            : "summary-expense",
          (
            record.kind === "expense"
              ? "−"
              : record.amount > 0n
                ? "+"
                : ""
          ) + formatMoney(record.amount)
        )
      );

      if (record.note) {
        box.append(
          el(
            "p",
            "text-secondary",
            record.note
          )
        );
      }

      detail.append(box);
    }

    content.append(detail);

  } catch {
    if (!root.isConnected) return;

    content.replaceChildren(
      el(
        "p",
        "text-secondary",
        "Không thể đọc dữ liệu thu chi."
      )
    );

    toast("Lỗi tải sổ thu chi", true);
  }
}

/* END FINANCE SCREENS */
