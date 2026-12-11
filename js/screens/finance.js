/**
 * HÔM BEAUTY APP
 * Finance Screens - V0.3.3
 */

import { today, formatMoney, normalizeText } from "../utils.js";
import { getActiveCatalog } from "../services/catalog.js";
import { createIncome, createExpense, calculateLineTotal } from "../services/finance.js";
import { listCustomers, matchesCustomer } from "../services/customers.js";
import { validateMoneyTotal } from "../validation.js";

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

function routeButton(text, route, style) {
  const n = btn(text, style);
  n.dataset.route = route;
  return n;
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

/* SHARED CUSTOMER PICKER */

export function buildCustomerPicker(
  form, records, initialId = null
) {
  const search = input("search");
  search.placeholder = "Tìm tên, SĐT, Zalo, Facebook";
  search.maxLength = 200;

  const picker = el("select");
  let selected = initialId || "";

  function label(row) {
    const details = [
      row.phone,
      ...(row.channels || [])
        .map(c => c.accountName),
      row.note?.replace(/\s+/g, " ").slice(0, 35)
    ].filter(Boolean);

    return [
      row.name,
      row.isKnownCustomer ? "Khách quen" : "",
      ...details
    ].filter(Boolean).join(" · ");
  }

  function fill() {
    picker.replaceChildren(
      option("", "Khách lẻ")
    );

    const found = records.filter(row =>
      row.id === selected ||
      matchesCustomer(row, search.value)
    );

    for (const row of found) {
      picker.append(option(row.id, label(row)));
    }

    if (
      selected &&
      !records.some(row => row.id === selected)
    ) {
      picker.append(
        option(selected, "Hồ sơ không khả dụng")
      );
    }

    picker.value = selected;
  }

  picker.addEventListener("change", () => {
    selected = picker.value;
  });

  search.addEventListener("input", fill);
  fill();

  form.append(
    field("Tìm khách hàng", search),
    field("Khách hàng", picker)
  );

  if (!records.length) {
    form.append(el(
      "p", "form-hint",
      "Chưa có hồ sơ. Có thể ghi thu khách lẻ và bổ sung sau."
    ));
  }

  return () => selected || null;
}

/* FINANCE ENTRY */

export function renderFinanceEntry(
  main, kind, toast, onSaved
) {
  const income = kind === "income";
  const root = el("section", "screen");
  main.replaceChildren(root);

  let busy = false;
  let dirty = false;

  const heading = el("div", "screen-heading");
  heading.append(
    el("h2", "screen-title", income ? "Ghi thu" : "Ghi chi"),
    routeButton("‹ Quay lại", "add", "btn-text")
  );

  const loading = el("p", "text-secondary", "Đang tải danh mục...");
  root.append(heading, loading);

  async function load() {
    try {
      const [catalog, records] = await Promise.all([
        getActiveCatalog(),
        income ? listCustomers() : Promise.resolve([])
      ]);

      if (!root.isConnected) return;

      const form = el("form", "card");
      const date = input("date", today());
      date.required = true;

      const note = el("textarea");
      note.placeholder = income
        ? "Tình trạng tóc, công thức, ghi chú..."
        : "Ghi chú nếu cần";
      note.maxLength = 5000;

      form.append(field("Ngày giao dịch", date));

      const getCustomerId = income
        ? buildCustomerPicker(form, records)
        : null;

      const collect = income
        ? buildIncome(form, catalog)
        : buildExpense(form, catalog);

      form.append(field(
        income ? "Ghi chú lần phục vụ" : "Ghi chú",
        note
      ));

      const save = el(
        "button", "btn btn-primary btn-block",
        income ? "Lưu khoản thu" : "Lưu khoản chi"
      );
      save.type = "submit";
      form.append(save);

      form.addEventListener("input", () => { dirty = true; });
      form.addEventListener("change", () => { dirty = true; });

      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy) return;

        let data;

        try {
          data = {
            ...collect(),
            businessDate: date.value,
            note: note.value
          };

          if (income) {
            data.customerId = getCustomerId();
          }
        } catch (error) {
          toast(error.message, true);
          return;
        }

        busy = true;

        const controls = Array.from(
          root.querySelectorAll("input,button,select,textarea")
        );

        const disabled = controls.map(n => n.disabled);
        controls.forEach(n => { n.disabled = true; });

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
          toast(error.message || "Không thể lưu giao dịch", true);
        } finally {
          busy = false;
          controls.forEach((n, i) => {
            n.disabled = disabled[i];
          });
        }

        if (saved) {
          toast(income ? "Đã lưu khoản thu" : "Đã lưu khoản chi");
          onSaved(data.businessDate);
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

  function buildIncome(form, catalog) {
    const choices = [];

    for (const group of catalog.serviceGroups) {
      for (const service of catalog.services.filter(
        s => s.groupId === group.id
      )) {
        const label = group.name + " · " + service.name;

        choices.push({
          serviceId: service.id,
          variantId: null,
          price: service.defaultPrice,
          label
        });

        for (const variant of catalog.serviceVariants.filter(
          v => v.serviceId === service.id
        )) {
          choices.push({
            serviceId: service.id,
            variantId: variant.id,
            price: variant.defaultPrice,
            label: label + " · " + variant.name
          });
        }
      }
    }

    const search = input("search");
    search.placeholder = "Tìm tên dịch vụ...";
    const picker = el("select");

    function fillPicker() {
      const keyword = normalizeText(search.value);
      const previous = picker.value;

      picker.replaceChildren(option("", "Chọn dịch vụ"));

      choices.forEach((choice, i) => {
        if (normalizeText(choice.label).includes(keyword)) {
          picker.append(option(
            String(i),
            choice.label + " · " + formatMoney(choice.price)
          ));
        }
      });

      if (Array.from(picker.options).some(o => o.value === previous)) {
        picker.value = previous;
      }
    }

    search.addEventListener("input", fillPicker);
    fillPicker();

    const rows = [];
    const lineList = el("div");
    const subtotal = el("h3", "text-primary", "0 đ");

    const actual = numeric("0");
    actual.className = "amount-input";

    let autoActual = true;

    actual.addEventListener("input", () => {
      autoActual = false;
    });

    function collectItems() {
      return rows.map(row => ({
        serviceId: row.choice.serviceId,
        variantId: row.choice.variantId,
        quantity: integer(row.qty.value, "Số lượng"),
        unitPrice: integer(row.price.value, "Đơn giá")
      }));
    }

    function refresh() {
      try {
        const totals = collectItems().map((item, index) => {
          const amount = calculateLineTotal(
            item.quantity, item.unitPrice
          );
          rows[index].total.textContent = formatMoney(amount);
          return amount;
        });

        const total = validateMoneyTotal(totals);
        subtotal.textContent = formatMoney(total);

        if (autoActual) {
          actual.value = String(total);
        }
      } catch {
        subtotal.textContent = "Kiểm tra lại số lượng và giá";
      }
    }

    function addLine(choice) {
      const box = el("div", "card");
      const qty = numeric("1");
      const price = numeric(choice.price);
      const total = el("strong", "text-primary", formatMoney(choice.price));

      const row = { choice, qty, price, total };
      rows.push(row);

      const remove = btn("Bỏ dịch vụ", "btn-text", () => {
        const index = rows.indexOf(row);
        if (index >= 0) rows.splice(index, 1);
        box.remove();
        dirty = true;
        refresh();
      });

      qty.addEventListener("input", refresh);
      price.addEventListener("input", refresh);

      box.append(
        el("strong", "", choice.label),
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
      "+ Thêm dịch vụ", "btn-secondary btn-block", () => {
        if (picker.value === "") {
          toast("Hãy chọn dịch vụ", true);
          return;
        }

        const choice = choices[Number(picker.value)];
        if (!choice) return;

        addLine(choice);
        picker.value = "";
      }
    );

    const reset = btn(
      "Dùng tổng giá dịch vụ", "btn-text btn-block", () => {
        autoActual = true;
        dirty = true;
        refresh();
      }
    );

    if (!choices.length) {
      form.append(
        el("p", "text-secondary", "Chưa có dịch vụ đang hoạt động."),
        routeButton(
          "Thiết lập danh mục dịch vụ",
          "service-catalog", "btn-secondary btn-block"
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
      receivedAmount: integer(actual.value, "Thực thu")
    });
  }

  /* EXPENSE FORM */

  function buildExpense(form, catalog) {
    const category = el("select");
    category.required = true;

    category.append(option("", "Chọn danh mục chi phí"));

    for (const item of catalog.expenseCategories) {
      category.append(option(item.id, item.name));
    }

    const amount = numeric();
    amount.placeholder = "0";
    amount.className = "amount-input";

    if (!catalog.expenseCategories.length) {
      form.append(routeButton(
        "Thiết lập danh mục chi phí",
        "expense-catalog", "btn-secondary btn-block"
      ));
    }

    form.append(
      field("Danh mục chi phí", category),
      field("Số tiền chi (đ)", amount)
    );

    return () => ({
      categoryId: category.value,
      amount: integer(amount.value, "Số tiền chi")
    });
  }

  load();

  return function canLeave() {
    if (busy) {
      toast("Đang lưu giao dịch", true);
      return false;
    }

    return !dirty || window.confirm(
      "Rời màn hình và bỏ nội dung chưa lưu?"
    );
  };
}

/* END FINANCE SCREENS */
