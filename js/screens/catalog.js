import { formatMoney } from "../utils.js";
import { moneyInput, readMoney, moneyChanged, compactMoney } from "../money.js";
/**
 * HÔM BEAUTY APP
 * Catalog Screen
 * Version 0.2
 */

import {
  getCatalog, deleteCatalogItem,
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
    return (!dirty && !root.querySelector("form select option:checked:not([selected])")) || window.confirm("Bỏ thay đổi danh mục chưa lưu?");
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
        "button, input, select"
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
        if (!expenseMode && alive()) window.scrollTo(0, current().y);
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

    if (!expenseMode) current().y = window.scrollY;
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

    let group;
    if (store === "services" && record) {
      const label = node("label", "form-group", "Nhóm dịch vụ");
      group = node("select");
      group.name = "groupId";
      for (const row of catalog.serviceGroups) {
        const selected = row.id === record.groupId;
        if (row.isActive || selected) group.add(new Option(row.name, row.id, selected, selected));
      }
      label.append(group);
      form.append(label);
    }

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
        returnToFolder();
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
            group?.value ?? parentId;
        }

        if (store === "serviceVariants") {
          input.serviceId =
            record?.serviceId ?? parentId;
        }

        input.operationId = operationId;
        input.expectedUpdatedAt = record?.updatedAt;
        await saveCatalogItem(store, input);
        if (group && input.groupId !== record.groupId) {
          path[1] = { id: input.groupId, query: "", expanded: !record.isActive, y: 0 };
        }
        if (!expenseMode && !record) current().query = "";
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
      description += " · " + formatMoney(record.defaultPrice);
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

  const levels = ["serviceGroups", "services", "serviceVariants"];
  const path = [{ query: "", expanded: false, y: 0 }];
  const current = () => path.at(-1);
  const normalize = value => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

  function returnToFolder() {
    editor = null;
    draw();
    window.scrollTo(0, current().y);
  }

  function drawServices() {
    const view = current();
    const depth = path.length - 1;
    const store = levels[depth];
    const parentStore = levels[depth - 1];
    const parent = depth && catalog[parentStore].find(row => row.id === view.id);
    heading.firstChild.textContent = editor
      ? (editor.record ? "Sửa " : "Thêm ") + LABELS[editor.store]
      : parent ? parent.name : "Danh mục dịch vụ";
    canLeave.depth = depth + Number(!!editor);
    if (editor) {
      root.append(renderEditor());
      return;
    }
    const hiddenParent = path.slice(1, -1).some(({id}, i) =>
      !catalog[levels[i]].find(row => row.id === id)?.isActive);
    if (parent) {
      const detail = renderRecord(parentStore, parent, hiddenParent);
      detail.querySelector(".form-actions").append(button("Xóa", "btn-outline catalog-delete", () => {
        if (!window.confirm("Xóa vĩnh viễn “" + parent.name + "”? Mục đã dùng chỉ có thể ẩn.")) return;
        perform(async () => {
          await deleteCatalogItem(parentStore, parent.id, parent.updatedAt);
          path.pop();
        });
      }));
      root.append(detail);
    }
    if (!store) return;
    const rows = catalog[store].filter(row => !depth ||
      (depth === 1 ? row.groupId : row.serviceId) === view.id);
    const search = node("input");
    search.type = "search";
    search.placeholder = "Tìm " + LABELS[store] + (depth < 2 ? " hoặc mục con" : "");
    search.setAttribute("aria-label", search.placeholder);
    search.value = view.query;
    const list = node("div", "catalog-list");
    const counts = new Map();
    if (!depth) {
      for (const {groupId, isActive} of catalog.services) {
        if (isActive) counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
      }
    }
    function filter() {
      view.query = search.value;
      const query = normalize(view.query.trim());
      const matches = row => normalize(row.name).includes(query);
      const services = query && depth < 2 && new Set(catalog.serviceVariants.filter(matches).map(row => row.serviceId));
      const groups = query && !depth && new Set(catalog.services.filter(row => matches(row) || services.has(row.id)).map(row => row.groupId));
      const found = rows.filter(row => !query || matches(row) || (depth === 0 && groups.has(row.id)) ||
        (depth === 1 && services.has(row.id)));
      list.replaceChildren();
      const hidden = node("details");
      hidden.open = view.expanded;
      hidden.ontoggle = () => { if (hidden.isConnected) view.expanded = hidden.open; };
      const count = found.filter(row => !row.isActive).length;
      hidden.append(node("summary", "text-secondary", "Đã ẩn (" + count + ")"));
      for (const row of found) {
        const item = button("", "catalog-row", () => {
          view.y = window.scrollY;
          path.push({ id: row.id, query: matches(row) ? "" : view.query, expanded: false, y: 0 });
          returnToFolder();
        });
        const info = depth ? compactMoney(row.defaultPrice) :
          (counts.get(row.id) ?? 0) + " dịch vụ";
        item.append(node("span", "", row.name), node("small", "text-secondary", info), node("span", "text-secondary", "›"));
        (row.isActive ? list : hidden).append(item);
      }
      if (count) list.append(hidden);
      if (!found.length) list.append(node("p", "text-secondary", query ? "Không tìm thấy mục phù hợp."
        : depth === 2 ? "Dùng giá mặc định khi không có biến thể." : "Chưa có " + LABELS[store] + "."));
    }
    search.oninput = filter;
    filter();
    if (rows.length) root.append(search);
    root.append(list);
    if (!hiddenParent && (!parent || parent.isActive)) {
      const dock = node("div", "action-dock");
      dock.append(button("+ Thêm " + LABELS[store], "btn-primary btn-block",
        () => openEditor(store, null, view.id)));
      root.append(dock);
    }
  }

  // Keep Back available throughout the asynchronous read and on error.
  const heading = node(
    "div",
    "screen-heading"
  );

  const back = button(
    "‹ Quay lại",
    "btn-text"
  );

  back.dataset.workspaceBack = "";
  back.addEventListener("click", event => {
    if (expenseMode || (!editor && path.length === 1)) return;
    event.stopImmediatePropagation();
    if (!canLeave()) return;
    if (!editor) path.pop();
    returnToFolder();
  });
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
  heading.firstChild.dataset.workspaceTitle = "";
  function draw() {
    root.replaceChildren(heading);

    if (!expenseMode) {
      drawServices();
    } else {
      root.append(editor ? renderEditor() : button("+ Thêm danh mục", "btn-primary btn-block",
        () => openEditor("expenseCategories", null)));
      for (const record of catalog.expenseCategories) root.append(renderRecord("expenseCategories", record));
    }

    root.append(
      node(
        "p",
        "text-secondary",
        "Ẩn danh mục không làm mất lịch sử giao dịch."
      )
    );
  }

  root.append(heading,
    node(
      "p",
      "text-secondary",
      "Đang tải danh mục..."
    )
  );

  reload().catch(() => {
    if (!alive()) return;

    root.replaceChildren(heading, node("p", "text-secondary", "Không thể tải danh mục."));

    toast("Lỗi tải danh mục", true);
  });
  return canLeave;
}

/* END CATALOG SCREEN */
