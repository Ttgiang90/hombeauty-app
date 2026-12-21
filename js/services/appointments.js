import { giftRows } from "./benefits.js";
import { calculateCardSummary } from "./cards.js";
import { openDB } from "../db.js";
import { operationKey, now } from "../utils.js";
import {
  ValidationError, validateDate, validateTime, validateId, validateEnum,
  validateOptionalText, validateRequiredText
} from "../validation.js";
import { createFinanceWriter, validateCustomerLink } from "./finance.js";

function compare(a, b) {
  for (const key of ["businessDate", "startTime", "createdAt", "id"]) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  return 0;
}

export function createAppointmentService(databaseProvider = openDB) {
  const { atomic, audit, serviceSnapshot } = createFinanceWriter(databaseProvider);

  function fields(input, data, old) {
    if ("status" in input || "transactionId" in input || "deletedAt" in input) {
      throw new ValidationError("Không thể đặt trạng thái hoặc liên kết thủ công");
    }
    const changeCustomer = "customerId" in input || "guestName" in input;
    const customerId = validateCustomerLink(
      changeCustomer ? input.customerId : old?.customerId, data.customers
    );
    const guest = validateOptionalText(changeCustomer ? input.guestName : old?.guestName, "Tên khách", 200);
    if (customerId && guest) throw new ValidationError("Chỉ chọn một khách hàng");

    let plannedServices = old?.plannedServices ?? [];
    if ("plannedServices" in input) {
      if (!Array.isArray(input.plannedServices)) throw new ValidationError("Danh sách dịch vụ không hợp lệ");
      for (const key of ["services", "serviceGroups", "serviceVariants"]) {
        data[key] = data[key].filter(row => !row.deletedAt);
      }
      plannedServices = input.plannedServices.map(item => {
        const serviceId = validateId(item?.serviceId, "Dịch vụ");
        const variantId = validateId(item.variantId, "Biến thể", true);
        const saved = old?.plannedServices.find(row =>
          row.serviceId === serviceId && row.variantId === variantId);
        return saved ?? serviceSnapshot({ serviceId, variantId }, data).snapshot;
      });
    }
    const merged = { ...old, ...input };
    const plannedGiftId = validateId(merged.plannedGiftId,"Quà dự kiến",true);
    let plannedGift;
    if (plannedGiftId) {
      plannedGift = giftRows(data,merged.businessDate).find(g=>g.id===plannedGiftId);
      if (!plannedGift || plannedGift.customerId!==customerId || plannedGift.purchaseDate>merged.businessDate ||
          plannedGift.effectiveStatus!=="active") throw Error("Quà không còn khả dụng cho lịch hẹn này");
    }
    const plannedCardId = validateId(merged.plannedCardId, "Gói dự kiến", true);
    if (plannedCardId) {
      const card = data.cards.find(c => c.id === plannedCardId && !c.deletedAt);
      if (!card || card.customerId !== customerId || card.purchaseDate > merged.businessDate ||
          calculateCardSummary(card, data.cardUsages, merged.businessDate).effectiveStatus !== "active") {
        throw new ValidationError("Gói không còn khả dụng cho lịch hẹn này");
      }
    }
    return {
      ...(plannedGift && {plannedGiftId,plannedGiftName:plannedGift.name}),
      ...(plannedCardId && { plannedCardId }),
      customerId, guestName: customerId ? null : validateRequiredText(guest, "Tên khách"),
      businessDate: validateDate(merged.businessDate),
      startTime: validateTime(merged.startTime),
      plannedServices, note: validateOptionalText(merged.note, "Ghi chú")
    };
  }

  function write(action, id, input) {
    const stores = ["appointments"];
    if (input.plannedCardId || action === "update") stores.push("cards", "cardUsages");
    if (action !== "create" || input.plannedGiftId) stores.push("transactions");
    if (input.plannedGiftId || action === "update") stores.push("settings");
    if (action !== "cancel") stores.push("customers", "services", "serviceGroups", "serviceVariants");
    return atomic(stores, ["appointments"], (tx, data) => {
      let old = null;
      if (action !== "create") {
        validateId(id);
        old = data.appointments.find(row => row.id === id && !row.deletedAt);
        if (!old || !input.expectedUpdatedAt || input.expectedUpdatedAt !== old.updatedAt) {
          throw new ValidationError("Lịch hẹn đã thay đổi. Vui lòng tải lại.");
        }
        if (old.status !== "pending" || old.transactionId ||
            data.transactions.some(row => !row.deletedAt && row.appointmentId === id)) {
          throw new ValidationError("Chỉ có thể thay đổi lịch chờ phục vụ chưa liên kết");
        }
      }
      const updatedAt = old ? new Date(Math.max(Date.now(), Date.parse(old.updatedAt) + 1)).toISOString() : now();
      const row = action === "cancel" ? { ...old, status: "cancelled", updatedAt } : {
        id, ...fields(input, data, old), status: "pending", transactionId: null,
        createdAt: old?.createdAt ?? updatedAt, updatedAt, deletedAt: null
      };
      const store = tx.objectStore("appointments");
      if (old) store.put(row);
      else store.add(row);
      audit(tx, "appointment", id, action, old, row);
      return row;
    });
  }

  async function read(query, status) {
    if (status != null) validateEnum(status, ["pending", "completed", "cancelled"], "Trạng thái");
    const db = await databaseProvider();
    const rows = await new Promise((resolve, reject) => {
      const request = query(db.transaction("appointments").objectStore("appointments"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return rows.filter(row => !row.deletedAt && (!status || row.status === status)).sort(compare);
  }

  return {
    createAppointment: input => write("create", operationKey(input), input),
    editAppointment: (id, input) => write("update", id, input),
    cancelAppointment: (id, expectedUpdatedAt) => write("cancel", id, { expectedUpdatedAt }),
    async getAppointment(id) {
      const rows = await read(store => store.getAll(validateId(id)));
      return rows[0] ?? null;
    },
    async listAppointments({ businessDate, from = businessDate, to = businessDate, status }) {
      if (validateDate(from) > validateDate(to)) throw new ValidationError("Khoảng ngày không hợp lệ");
      return read(store => store.index("businessDate").getAll(IDBKeyRange.bound(from, to)), status);
    },
    listByCustomer: (id, status) => read(store => store.index("customerId").getAll(validateId(id)), status)
  };
}

export const appointments = createAppointmentService();
