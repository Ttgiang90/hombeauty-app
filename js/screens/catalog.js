import { moneyInput, readMoney, moneyChanged, compactMoney } from "../money.js";
/**
 * HÔM BEAUTY APP
 * Catalog Screen
 * Version 0.2
 */

import {
  getCatalog,
  saveCatalogItem,
  setCatalogItemActive
} from "../services/catalog.js";


function node(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text != null) {
    element.textContent = text;
  }

  return element;
}

function button(text, style, action) {
  const element = node(
    "button",
    "btn " + style,
    text
  );

  element.type = "button";

  if (action) {
    element.addEventListener("click", action);
  }

  return element;
}

const LABELS = {
  serviceGroups: "nhóm dịch vụ",
  services: "dịch vụ",
  serviceVariants: "biến thể",
  expenseCategories: "danh mục chi phí"
};

export function renderCatalogScreen(
  main,
  kind,
  toast,
  onBack
) {
  const expenseMode = kind === "expense";

  const root = node("section", "screen");

  main.replaceChildren(root);

  let catalog;
  let editor = null;
  let busy = false;

  function canLeave() {
    if (busy) return false;
    const dirty = [...root.querySelectorAll("form input")].some(input =>
      input.name === "price" ? moneyChanged(input) : input.value !== input.defaultValue);
    return !dirty || window.confirm("Bỏ thay đổi danh mục chưa lưu?");
  }

  function alive() {
    return root.isConnected;
  }

  async function reload() {
    catalog = await getCatalog();

    if (alive()) draw();
  }

  async function perform(action) {
    if (busy) return;

    busy = true;

    const controls = Array.from(
      root.querySelectorAll(
        "button, input"
      )
    );

    controls.forEach(control => {
      control.disabled = true;
    });

    let saved = false;

    try {
      await action();

      saved = true;
      editor = null;
      root.querySelector("form")?.remove();

      toast("Đã lưu danh mục");

      if (alive()) {
        await reload();
      }

    } catch (error) {
      toast(
        saved
          ? "Đã lưu, chưa thể tải lại danh mục"
          : error.message || "Không thể lưu",
        true
      );

    } finally {
      busy = false;

      controls.forEach(control => {
        control.disabled = false;
      });
    }
  }

  function openEditor(store, record, parentId) {
    if (!canLeave()) return;

    editor = {
      store,
      record,
      parentId
    };

    draw();

    root.scrollIntoView({
      block: "start"
    });
  }

  function field(
    labelText,
    name,
    value,
    kind = "text"
  ) {
    const group = node("label", "form-group");

    const label = node(
      "span",
      "form-label",
      labelText
    );

    const input = kind === "money" ? moneyInput(value) : node("input");
    input.name = name;
    if (kind !== "money") {
      input.defaultValue = value ?? "";
      input.required = true;
      input.type = "text";
      input.autocomplete = "off";
      if (kind === "order") {
        input.inputMode = "numeric";
        input.pattern = "[0-9]+";
      } else {
        input.maxLength = 200;
      }
    }

    group.append(label, input);

    return { group, input };
  }

  function parseInteger(value, label) {
    if (!/^\d+$/.test(value.trim())) {
      throw new Error(label + " không hợp lệ");
    }

    const number = Number(value);

    if (!Number.isSafeInteger(number)) {
      throw new Error(label + " vượt giới hạn");
    }

    return number;
  }

  function renderEditor() {
    const { store, record, parentId } = editor;

    const operationId = crypto.randomUUID();
    const form = node("form", "card");

    const title = node(
      "h3",
      "",
      (record ? "Sửa " : "Thêm ") +
      LABELS[store]
    );

    const name = field(
      "Tên",
      "name",
      record?.name
    );

    form.append(title, name.group);

    const hasPrice =
      store === "services" ||
      store === "serviceVariants";

    let price;

    if (hasPrice) {
      price = field(
        "Giá mặc định (đ)",
        "price",
        record?.defaultPrice,
        "money"
      );

      form.append(price.group);
    }

    let order;

    if (record) {
      order = field(
        "Thứ tự hiển thị",
        "order",
        record.sortOrder,
        "order"
      );

      form.append(
        order.group,
        node(
          "p",
          "form-hint",
          "Số nhỏ hơn được hiển thị trước."
        )
      );
    }

    const actions = node(
      "div",
      "form-actions"
    );

    const cancel = button(
      "Hủy",
      "btn-outline",
      () => {
        if (!canLeave()) return;
        editor = null;
        draw();
      }
    );

    const save = node(
      "button",
      "btn btn-primary",
      "Lưu"
    );

    save.type = "submit";

    actions.append(cancel, save);
    form.append(actions);

    form.addEventListener("submit", event => {
      event.preventDefault();

      perform(async () => {
        const input = {
          name: name.input.value
        };

        if (record) {
          input.id = record.id;
          input.sortOrder = parseInteger(
            order.input.value,
            "Thứ tự"
          );
        }

        if (hasPrice) {
          input.defaultPrice = readMoney(price.input, "Giá");
        }

        if (store === "services") {
          input.groupId =
            record?.groupId ?? parentId;
        }

        if (store === "serviceVariants") {
          input.serviceId =
            record?.serviceId ?? parentId;
        }

        input.operationId = operationId;
        input.expectedUpdatedAt = record?.updatedAt;
        await saveCatalogItem(
          store,
          input
        );
      });
    });

    return form;
  }

  function renderRecord(
    store,
    record,
    parentHidden = false
  ) {
    const container = node("div", "card");

    const title = node(
      "div",
      "list-item-title",
      record.name
    );

    const hidden =
      !record.isActive || parentHidden;

    let description = hidden
      ? "Đang ẩn"
      : "Đang sử dụng";

    if (parentHidden && record.isActive) {
      description = "Ẩn theo danh mục cha";
    }

    if (record.defaultPrice != null) {
      description +=
        " · " + compactMoney(
          record.defaultPrice
        );
    }

    container.append(
      title,
      node(
        "p",
        "text-secondary",
        description
      )
    );

    const actions = node(
      "div",
      "form-actions"
    );

    actions.append(
      button(
        "Sửa",
        "btn-secondary",
        () => openEditor(
          store,
          record
        )
      ),

      button(
        record.isActive ? "Ẩn" : "Hiện lại",
        "btn-outline",
        () => {
          if (!canLeave()) return;
          perform(() => setCatalogItemActive(
            store,
            record.id,
            !record.isActive,
            record.updatedAt
          ));
        }
      )
    );

    container.append(actions);

    return container;
  }

  function drawServices() {
    for (const group of catalog.serviceGroups) {
      const section = node(
        "div",
        "card"
      );

      section.append(
        renderRecord(
          "serviceGroups",
          group
        )
      );

      const services = catalog.services.filter(
        service => service.groupId === group.id
      );

      for (const service of services) {
        const serviceBox = node(
          "div",
          "card"
        );

        serviceBox.append(
          renderRecord(
            "services",
            service,
            !group.isActive
          )
        );

        const variants =
          catalog.serviceVariants.filter(
            variant =>
              variant.serviceId === service.id
          );

        for (const variant of variants) {
          serviceBox.append(
            renderRecord(
              "serviceVariants",
              variant,
              !group.isActive ||
              !service.isActive
            )
          );
        }

        if (
          group.isActive &&
          service.isActive
        ) {
          serviceBox.append(
            button(
              "+ Thêm biến thể",
              "btn-text btn-block",
              () => openEditor(
                "serviceVariants",
                null,
                service.id
              )
            )
          );
        }

        section.append(serviceBox);
      }

      if (group.isActive) {
        section.append(
          button(
            "+ Thêm dịch vụ",
            "btn-text btn-block",
            () => openEditor(
              "services",
              null,
              group.id
            )
          )
        );
      }

      root.append(section);
    }
  }

  function draw() {
    root.replaceChildren();

    const heading = node(
      "div",
      "screen-heading"
    );

    const back = button(
      "‹ Quay lại",
      "btn-text"
    );

    back.dataset.workspaceBack = "";
    if (onBack) back.addEventListener("click", onBack);
    else back.dataset.route = "more";

    heading.append(
      node(
        "h2",
        "screen-title",
        expenseMode
          ? "Danh mục chi phí"
          : "Danh mục dịch vụ"
      ),
      back
    );

    root.append(heading);

    if (editor) {
      root.append(renderEditor());
    } else {
      root.append(
        button(
          expenseMode
            ? "+ Thêm danh mục"
            : "+ Thêm nhóm dịch vụ",
          "btn-primary btn-block",
          () => openEditor(
            expenseMode
              ? "expenseCategories"
              : "serviceGroups",
            null
          )
        )
      );
    }

    if (expenseMode) {
      for (
        const record of catalog.expenseCategories
      ) {
        root.append(
          renderRecord(
            "expenseCategories",
            record
          )
        );
      }
    } else {
      drawServices();
    }

    root.append(
      node(
        "p",
        "text-secondary",
        "Ẩn danh mục không làm mất lịch sử giao dịch."
      )
    );
  }

  root.append(
    node(
      "p",
      "text-secondary",
      "Đang tải danh mục..."
    )
  );

  reload().catch(() => {
    if (!alive()) return;

    const back = button(
      "Quay lại",
      "btn-outline btn-block"
    );

    back.dataset.workspaceBack = "";
    if (onBack) back.addEventListener("click", onBack);
    else back.dataset.route = "more";

    root.replaceChildren(
      node(
        "p",
        "text-secondary",
        "Không thể tải danh mục."
      ),
      back
    );

    toast("Lỗi tải danh mục", true);
  });
  return canLeave;
}

/* END CATALOG SCREEN */
