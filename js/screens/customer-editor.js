import { validateId } from "../validation.js";
import { el, btn, field, input, checkField, optionalField } from "./form-fields.js";
import { icon, withFaceMark, faceLabel, lightAction } from "../icons.js";
import { CUSTOMER_CHANNELS, getCustomer, saveCustomer } from "../services/customers.js";

const editLabel = "Sửa hồ sơ khách hàng";

export function appendReminder(parent, customer) {
  if (customer?.reminder) parent.append(el("span", "customer-reminder", customer.reminder));
}

export function contactText(row) {
  return [
    row.phone,
    ...(row.channels || [])
      .filter(c => c.accountName && c.accountName !== row.name)
      .map(c => (CUSTOMER_CHANNELS.find(item => item.type === c.type)?.label || c.type) + " · " + c.accountName)
  ].filter(Boolean).join(" · ");
}

export function customerFields(parent, record, keyword = "") {
  const query = keyword.trim();
  const number = /^[+().\d\s-]+$/.test(query);
  const valid = /^(?:0|84)(?:[35789]\d{8}|2\d{9})$/.test(query.replace(/\D/g, ""));
  const name = input("text", record?.name ?? (number ? "" : query));
  name.required = true;
  name.maxLength = 200;
  name.placeholder = "Tên khách hàng";
  const phone = input("tel", record?.phone ?? (number && valid ? query : ""));
  phone.maxLength = 40;
  phone.placeholder = "Không bắt buộc";
  const reminder = input("text", record?.reminder);
  reminder.maxLength = 80;
  reminder.placeholder = "Tối đa 80 ký tự";
  const face = checkField(faceLabel, record?.faceRegistered === true);
  const chips = el("div", "channel-chips");
  parent.append(field("Tên khách hàng *", name), field("Số điện thoại", phone),
    field("Gợi nhớ", reminder), face.wrap, el("h3", "card-title", "Kênh chăm sóc"), chips);

  const channels = CUSTOMER_CHANNELS.map(({ type, label }) => {
    const previous = record?.channels?.find(c => c.type === type);
    const { wrap, control } = checkField(label, Boolean(previous));
    const mark = el("span", type + "-mark");
    mark.innerHTML = icon(type);
    control.after(mark);
    chips.append(wrap);

    const account = input("text", previous?.accountName);
    account.maxLength = 200;
    account.placeholder = "Để trống nếu trùng tên khách";
    const line = field("Tên tài khoản " + label, account);
    const sync = () => { line.hidden = account.disabled = !control.checked; };
    control.addEventListener("change", sync);
    sync();
    parent.append(line);
    return { type, control, account };
  });

  const note = el("textarea");
  note.value = record?.note ?? "";
  const originalNote = note.value; // A textarea normalizes CRLF, even without user input.
  note.maxLength = 5000;
  note.placeholder = "Sở thích, lưu ý khi phục vụ…";
  parent.append(optionalField("Ghi chú chung", note));

  return {
    name,
    read: operationId => ({
      operationId, id: record?.id, expectedUpdatedAt: record?.updatedAt,
      name: name.value, phone: phone.value, reminder: reminder.value,
      faceRegistered: face.control.checked,
      note: record && note.value === originalNote ? record.note : note.value,
      channels: channels.filter(c => c.control.checked)
        .map(c => ({ type: c.type, accountName: c.account.value }))
    })
  };
}

// Update only the profile portion of the local directory row. Visit statistics,
// rank and repeat-service hints belong to the surrounding screen.
export function profileButton(id) {
  const button=el("button","icon-button quick-profile");
  button.type="button";
  button.dataset.profile=id;
  button.setAttribute("aria-label","Xem hồ sơ khách hàng");
  button.innerHTML=icon("profile");
  return button;
}

export function editableCustomer(row, { heading = false, prefix = "", onSaved, onMissing } = {}) {
  const box = el("div", "serving-customer");
  function render() {
    const title = el(heading ? "h3" : "strong", heading ? "card-title" : "", prefix + row.name);
    withFaceMark(title, row);
    box.replaceChildren(title);
    appendReminder(box, row);
    const contact = contactText(row);
    if (contact) box.append(el("div", "list-item-description", contact));
    try { validateId(row.id); } catch { return; }
    if (row.deletedAt) return;
    const edit = lightAction("", "edit", () => openCustomerEditor({
      id: row.id,
      onMissing: () => { actions.remove(); onMissing?.(); },
      onSaved(saved) {
        Object.assign(row, saved);
        render();
        onSaved?.(row);
      }
    }));
    edit.classList.add("edit-customer");
    edit.setAttribute("aria-label", editLabel);
    const actions=el("span","customer-links");
    actions.append(profileButton(row.id),edit);
    title.insertBefore(actions, title.querySelector(".rank-tag"));
  }
  render();
  return box;
}

// Keep the dialog outside the business form and its dirty/change listeners.
export async function openCustomerEditor({ id, keyword, onSaved, onMissing }) {
  const main = document.querySelector("main");
  if (main.querySelector("dialog[open]")) return;
  const title = id ? editLabel : "Tạo khách hàng mới";
  const dialog = el("dialog", "card quick-customer");
  dialog.setAttribute("aria-label", title);
  const editor = el("form");
  editor.autocomplete = "off";
  const body = el("div", "customer-fields");
  body.append(el("h3", "card-title", title));
  const error = el("p", "form-hint");
  error.setAttribute("role", "alert");
  const actions = el("div", "customer-editor-actions");
  const cancel = btn("Hủy", "btn-text", () => dialog.close());
  actions.append(cancel);
  editor.append(body, error, actions);
  dialog.append(editor);
  main.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.oncancel = event => {
    if (editor.inert) event.preventDefault();
  };
  dialog.showModal();

  let record;
  if (id) {
    try {
      record = await getCustomer(id);
      if (!dialog.open || !dialog.isConnected) return;
      if (!record) {
        onMissing();
        error.textContent = "Hồ sơ không còn hoạt động. Vui lòng tải lại.";
        return;
      }
    } catch (err) {
      error.textContent = err.message || "Không thể đọc hồ sơ";
      return;
    }
  }
  const fields = customerFields(body, record, keyword);
  const save = btn(id ? "Lưu hồ sơ" : "Lưu và chọn khách hàng", "btn-primary");
  save.type = "submit";
  actions.append(save);
  const operationId = crypto.randomUUID();
  editor.onsubmit = async event => {
    event.preventDefault();
    if (editor.inert || !dialog.open) return;
    editor.inert = true;
    error.textContent = "";
    let saved;
    try {
      saved = await saveCustomer(fields.read(operationId));
    } catch (err) {
      if (id && !await getCustomer(id).catch(() => record)) {
        onMissing();
        save.disabled = true;
      }
      editor.inert = false;
      error.textContent = err.message || "Không thể lưu khách hàng";
      return;
    }
    dialog.close();
    onSaved(saved);
  };
  if (!id) fields.name.focus();
}
