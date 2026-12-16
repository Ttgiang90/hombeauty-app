import { guarded, openDB, getById, writeFailure } from "../db.js";
import { assistantKey, validateAssistant, assistantView as unpack, appointmentText, personalText, postText } from "../assistant.js";
import { now, createId } from "../utils.js";

export async function loadAssistant() {
  return unpack(await getById("settings", assistantKey));
}

export async function saveAssistant(value, expectedRevision) {
  const row = validateAssistant({ key: assistantKey, revision: createId(), updatedAt: now(),
    value: structuredClone(value) });
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, "settings", "readwrite", reject);
    const settings = tx.objectStore("settings");
    let failure;
    tx.oncomplete = () => resolve(row);
    tx.onabort = () => reject(failure || tx.error || Error("Không thể lưu Trợ lý."));
    settings.get(assistantKey).onsuccess = ({ target }) => {
      try {
        if (unpack(target.result).revision !== expectedRevision) {
          throw Error("Kho Trợ lý đã thay đổi. Hãy sao chép bản nháp rồi mở lại Trợ lý.");
        }
        settings.put(row);
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}

function find(list, id) {
  const item = list.find(entry => entry.id === id);
  if (!item) throw Error("Nội dung đã thay đổi. Hãy mở lại Trợ lý.");
  return item;
}

export async function savedText(id, adminId) {
  const { value } = await loadAssistant();
  return adminId ? postText(find(value.posts, id), find(value.admins, adminId))
    : personalText(find(value.personal, id).text);
}

function requireCustomer(row) {
  if (row?.deletedAt || !row?.name?.trim()) throw Error("Hồ sơ khách không còn khả dụng. Hãy tải lại.");
}

export async function savedPersonalMessage(customerId, item) {
  const db = await openDB();
  const { customer, setting } = await new Promise((resolve, reject) => {
    const tx = db.transaction(["customers", "settings"]);
    const profile = tx.objectStore("customers").get(customerId);
    const library = tx.objectStore("settings").get(assistantKey);
    tx.onabort = () => reject(tx.error || Error("Không đọc được hồ sơ khách."));
    tx.oncomplete = () => resolve({ customer: profile.result, setting: library.result });
  });
  requireCustomer(customer);
  const current = find(unpack(setting).value.personal, item.id);
  if (current.text !== item.text || current.name !== item.name) throw Error("Mẫu đã thay đổi. Hãy tải lại.");
  return { text: personalText(current.text, customer.name), name: customer.name,
    context: [customer.id, customer.updatedAt, customer.phone, customer.reminder] };
}

// Take the appointment, linked profile and template from one committed view.
export async function savedAppointmentText(id, templateId) {
  return (await appointmentMessage(id, templateId)).text;
}

export async function appointmentMessage(id, templateId, expected) {
  const db = await openDB();
  const { row, customer, setting } = await new Promise((resolve, reject) => {
    const tx = db.transaction(["appointments", "customers", "settings"]);
    const appointment = tx.objectStore("appointments").get(id);
    const setting = tx.objectStore("settings").get(assistantKey);
    let profile;
    appointment.onsuccess = () => {
      const customerId = appointment.result?.customerId;
      if (customerId) profile = tx.objectStore("customers").get(customerId);
    };
    tx.onabort = () => reject(tx.error || Error("Không đọc được lịch hẹn."));
    tx.oncomplete = () => resolve({ row: appointment.result, customer: profile?.result, setting: setting.result });
  });
  if (row?.status !== "pending" || row.deletedAt || row.transactionId) {
    throw Error("Lịch không còn chờ phục vụ.");
  }
  if (expected && (row.customerId !== expected.customerId || row.updatedAt !== expected.updatedAt)) {
    throw Error("Lịch đã thay đổi. Hãy tải lại.");
  }
  if (row.customerId) requireCustomer(customer);
  const name = row.customerId ? customer.name : row.guestName;
  const template = find(unpack(setting).value.business, templateId);
  return { text: appointmentText(template.text, row, name), name,
    context: [row.updatedAt, row.customerId, customer?.updatedAt, template.text] };
}
