import { guarded, openDB, getById, writeFailure } from "../db.js";
import { assistantKey, validateAssistant, defaults, appointmentText, postText } from "../assistant.js";
import { now, createId } from "../utils.js";

function unpack(row) {
  return row === undefined ? { revision: null, value: defaults() } : validateAssistant(row);
}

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
    : find(value.personal, id).text;
}

// Take the appointment, linked profile and template from one committed view.
export async function savedAppointmentText(id, templateId) {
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
  const template = find(unpack(setting).value.business, templateId);
  return appointmentText(template.text, row, row.customerId ? customer?.name : row.guestName);
}
