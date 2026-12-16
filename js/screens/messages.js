import { appointmentMessage, loadAssistant, savedPersonalMessage } from "../services/assistant.js";
import { listCustomers } from "../services/customers.js";
import { cards } from "../services/cards.js";
import { buildCustomerPicker, btn, el } from "./finance.js";
import { copyText } from "./copy.js";

function composer(title) {
  const dialog = el("dialog", "card message-dialog");
  dialog.setAttribute("aria-label", title);
  const body = el("div", "customer-fields");
  const status = el("p", "form-hint");
  status.setAttribute("role", "status");
  const actions = el("div", "customer-editor-actions");
  const cancel = btn("Đóng", "btn-text", () => dialog.close());
  const panel = el("section");
  panel.append(body, status, actions);
  dialog.append(panel);
  document.querySelector("main").append(dialog);
  dialog.onclose = () => dialog.remove();

  function reset() {
    body.replaceChildren(el("h3", "card-title", title));
    actions.replaceChildren(cancel);
    body.scrollTop = 0;
    notify("");
  }
  function notify(message, error = false) {
    status.textContent = message;
    status.classList.toggle("text-danger", error);
  }
  function fail(error) {
    notify(error.message || "Không đọc được nội dung. Hãy tải lại.", true);
  }
  function manual(text) {
    reset();
    const area = el("textarea");
    area.readOnly = true;
    area.setAttribute("aria-label", "Sao chép thủ công");
    area.value = text;
    body.append(area);
    notify("Không thể sao chép tự động. Hãy chọn Sao chép thủ công.", true);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
  }

  async function preview(read, editable = false) {
    reset();
    const loading = el("p", "text-secondary", "Đang đọc tin nhắn…");
    body.append(loading);
    try {
      const initial = await read();
      if (!dialog.open) return;
      const area = el("textarea");
      area.readOnly = !editable;
      area.setAttribute("aria-label", "Nội dung tin nhắn");
      area.value = initial.text;
      loading.replaceWith(el("strong", "", initial.name), area);
      area.oninput = () => notify("");
      if (editable) body.append(el("small", "text-secondary", "Chỉnh riêng lần này, mẫu gốc được giữ nguyên."));
      const copy = btn("Sao chép", "btn-primary", async () => {
        const draft = editable ? area.value : initial.text;
        if (!draft.trim()) return notify("Chưa có nội dung để sao chép.", true);
        copy.disabled = true;
        await copyText(async () => {
          const current = await read();
          if (!dialog.open || JSON.stringify(current) !== JSON.stringify(initial)) {
            throw Error("Dữ liệu đã thay đổi. Hãy đóng và tải lại.");
          }
          return draft;
        }, notify, manual);
        copy.disabled = false;
      });
      actions.append(copy);
    } catch (error) {
      loading.remove();
      fail(error);
    }
  }

  reset();
  dialog.showModal();
  return { body, preview, manual, fail };
}

export function copyWithFallback(read, toast) {
  return copyText(read, toast, text => composer("Sao chép thủ công").manual(text));
}

export function appointmentPreview(row) {
  const { body, preview } = composer("Tin nhắn lịch hẹn");
  for (const [id, label] of [["confirm", "Xác nhận lịch hẹn"], ["remind", "Nhắc lịch hẹn"]]) {
    body.append(btn(label, "btn-secondary btn-block", () => preview(() => appointmentMessage(row.id, id, row))));
  }
}

export function cardPreview(card) {
  composer("Thông báo Gói").preview(() => cards.savedMessage(card.id, card.customerId, { preview: true }));
}

export async function profileMessages(customerId) {
  const { body, preview, fail } = composer("Tin nhắn cá nhân");
  try {
    const { value } = await loadAssistant();
    if (!value.personal.length) body.append(el("p", "text-secondary", "Chưa có mẫu. Hãy thêm tin nhắn trong Trợ lý."));
    for (const item of value.personal) {
      body.append(btn(item.icon + "  " + item.name, "btn-text btn-block message-template",
        () => preview(() => savedPersonalMessage(customerId, item), true)));
    }
  } catch (error) { fail(error); }
}

export async function pickRecipient(item) {
  const { body, preview, fail } = composer(item.name);
  try {
    const records = await listCustomers();
    buildCustomerPicker(body, records, null, {
      onPickExisting: id => preview(() => savedPersonalMessage(id, item), true)
    });
  } catch (error) { fail(error); }
}
