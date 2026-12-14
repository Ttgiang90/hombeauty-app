import { ValidationError, validateId } from "../validation.js";

// Always called under the writer's readwrite lock, before the transaction is stored.
export function syncAppointment(tx, data, audit, action, record, input = {}) {
  if (action === "create") {
    if (input.appointmentId == null) return;
    record.appointmentId = validateId(input.appointmentId, "Lịch hẹn");
  }
  const reverse = data.appointments.filter(row => row.transactionId === record.id);
  const invalid = () => { throw new ValidationError("Liên kết lịch hẹn không hợp lệ"); };
  if (record.appointmentId == null) {
    if (reverse.length) invalid();
    return;
  }

  const old = data.appointments.find(row => row.id === record.appointmentId);
  if (old?.deletedAt) throw new ValidationError("Lịch hẹn đã xóa");
  if (!old || record.type !== "service" || !record.isVisit) invalid();
  const reopening = action === "delete";
  const active = data.transactions.filter(row => !row.deletedAt && row.appointmentId === old.id);
  if (reopening || action === "edit") {
    if (old.status !== "completed" || reverse.length !== 1 || reverse[0] !== old ||
        active.length !== 1 || active[0].id !== record.id) invalid();
    if (!reopening) return;
  } else {
    if (old.status === "cancelled") throw new ValidationError("Lịch hẹn đã hủy");
    if (old.status !== "pending" || old.transactionId != null || reverse.length || active.length) {
      throw new ValidationError("Lịch hẹn đã hoàn thành hoặc có giao dịch khác");
    }
    const expected = action === "restore" ? record.appointmentReopenedAt : input.expectedAppointmentUpdatedAt;
    if (!expected || expected !== old.updatedAt) {
      throw new ValidationError("Lịch hẹn đã thay đổi. Vui lòng kiểm tra lại.");
    }
    if (action === "create" && record.cardId && old.customerId !== record.customerId &&
        input.customerId !== record.customerId) {
      throw new ValidationError("Vui lòng xác nhận chủ gói dùng chung");
    }
  }
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(old.updatedAt) + 1)).toISOString();
  const next = { ...old, updatedAt, status: reopening ? "pending" : "completed",
    transactionId: reopening ? null : record.id };
  if (reopening) record.appointmentReopenedAt = updatedAt;
  else delete record.appointmentReopenedAt;
  tx.objectStore("appointments").put(next);
  audit(tx, "appointment", old.id, "update", old, next);
}
