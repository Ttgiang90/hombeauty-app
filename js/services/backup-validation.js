import { nonSale, receivables, validateDebtRow } from "./receivables.js";
import { benefits, validateBenefits } from "./benefits.js";
import { personalKey, validatePersonal } from "./personal.js";
import { rankKey, validateRankRow } from "./ranks.js";
import { isPlanKey, validatePlan } from "../plan.js";
import { assistantKey, validateAssistant } from "../assistant.js";
// Read-only validation of v1 JSON backup envelopes. Never opens IndexedDB.
import { sameJson, checksum, today } from "../utils.js";
import { CONFIG } from "../config.js";
import { validateChannels, validateReminder } from "./customers.js";
import { validateDate, validateTime, validateId, validateMoney, validateQuantity,
  ValidationError, validateBoolean, validateMonth, validateEnum, validateRequiredText,
  validateOptionalText, validatePhone, validateIcon } from "../validation.js";
import { validateRevenue, calculateLineTotal } from "./finance.js";
import { sameServiceSnapshot, calculateCardSummary, validateCardScope, validateBlockedUsage, validateUsageSet } from "./cards.js";
import { refundBasis, validateRefundDate, validateRefundAllocations } from "./finance-maintenance.js";
import { backupStores as names, checkJson, MAX_BACKUP_BYTES } from "./backup-capacity.js";
export { checkJson, MAX_BACKUP_BYTES };
const fields = ["appId", "backupVersion", "dbVersion", "appVersion", "exportedAt", "data", "checksum"];
const active = row => row.deletedAt == null;
const plain = row => row !== null && typeof row === "object" && !Array.isArray(row)
  && Object.getPrototypeOf(row) === Object.prototype;
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const fail = (where, reason) => { throw new Error(where + ": " + reason); };
const need = (ok, where, reason) => { if (!ok) fail(where, reason); };
const time = value => {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) throw new Error("timestamp");
};
const equal = (a, b) => (a ?? null) === (b ?? null);
const money = v => BigInt(validateMoney(v, "Số tiền", true));
const sum = values => values.reduce((a, b) => a + money(b), 0n);
// Writers trim before storing. Restore stores the original strings verbatim.
function bounded(value, limit, field = "Nội dung") {
  if (typeof value === "string" && value.length > limit) throw new ValidationError(field + " quá dài", field);
  return value;
}
const text = v => validateRequiredText(bounded(v, 200));
const optional = v => validateOptionalText(bounded(v, 5000));
function customerFields(row) {
  text(row.name);
  validatePhone(bounded(row.phone, 40, "Số điện thoại"));
  validateBoolean(row.isKnownCustomer);
  if (own(row, "faceRegistered")) validateBoolean(row.faceRegistered);
  if (own(row, "reminder") && validateReminder(row.reminder) !== row.reminder) {
    throw new ValidationError("Gợi nhớ không hợp lệ");
  }
  validateChannels(row.channels, row.name);
  for (const channel of row.channels) bounded(channel.accountName, 200, "Tên tài khoản");
}
const clean = (obj, keys) => plain(obj) && Object.keys(obj).length === keys.length && keys.every(k => own(obj,k));

const auditStores = {
  customer:"customers", serviceGroup:"serviceGroups", service:"services", serviceVariant:"serviceVariants",
  expenseCategory:"expenseCategories", expense:"expenses", transaction:"transactions", card:"cards",
  cardUsage:"cardUsages", appointment:"appointments", monthlyGoal:"monthlyGoals"
};

function auditWarnings(data) {
  const creates = new Set(data.auditLogs.filter(row => row.action === "create")
    .map(row => row.entityType + "/" + row.entityId));
  const warnings = [];
  for (const [type, store] of Object.entries(auditStores)) {
    const missing = data[store].filter(row => !creates.has(type + "/" + row.id)).length;
    if (missing) warnings.push(store + ": thiếu lịch sử tạo của " + missing + " bản ghi.");
  }
  return warnings;
}

export function validateRecords(data) {
  need(clean(data, names), "Dữ liệu", "Thiếu hoặc thừa nhóm dữ liệu");
  const maps = Object.create(null);
  const each = (name, fn) => data[name].forEach((row, index) => {
    try { fn(row); }
    catch (error) {
      const detail = error.name === "ValidationError" ? error.message :
        error.message === "timestamp" ? "Thời điểm không hợp lệ" : "Bản ghi hoặc liên kết không hợp lệ";
      fail(name + " #" + (index + 1), detail);
    }
  });
  const assert = (ok, reason = "Bản ghi hoặc liên kết không hợp lệ") => { if (!ok) throw new ValidationError(reason); };
  for (const name of names) {
    need(Array.isArray(data[name]), name, "Phải là danh sách");
    const map = maps[name] = new Map();
    each(name, row => {
      assert(plain(row));
      const key = validateId(name === "settings" ? row.key : row.id);
      assert(!map.has(key));
      map.set(key, row);
      if (name !== "settings") time(row.createdAt);
      if (name !== "auditLogs" && (name !== "settings" || row.updatedAt != null)) time(row.updatedAt);
      if (row.deletedAt != null) time(row.deletedAt);
    });
  }
  const link = (name, id, optionalLink = false, live = false) => {
    if (id == null && optionalLink) return null;
    validateId(id);
    const row = maps[name].get(id);
    assert(row && (!live || active(row)), "Thiếu liên kết hợp lệ đến " + name);
    return row;
  };
  // Catalog names and parent selections may change. Saved snapshots are historical.
  const service = row => {
    link("serviceGroups", row.groupId);
    link("services", row.serviceId);
    link("serviceVariants", row.variantId, true);
    text(row.serviceNameSnapshot);
    if (row.variantId != null) text(row.variantNameSnapshot);
    else assert(row.variantNameSnapshot == null);
  };
  each("customers", row => {
    customerFields(row); optional(row.note);
  });
  for (const name of ["serviceGroups","services","serviceVariants","expenseCategories"]) {
    each(name, row => {
      text(row.name); validateBoolean(row.isActive); validateQuantity(row.sortOrder, "Thứ tự", true);
      if (name === "services") { link("serviceGroups", row.groupId); money(row.defaultPrice); }
      if (name === "serviceVariants") { link("services", row.serviceId); money(row.defaultPrice); }
      if (name === "expenseCategories") validateIcon(bounded(row.icon, 64, "Biểu tượng"));
    });
  }
  each("expenses", row => {
    validateDate(row.businessDate); validateMoney(row.amount); optional(row.note);
    link("expenseCategories", row.categoryId); text(row.categoryNameSnapshot);
  });
  const months = new Set();
  each("monthlyGoals", row => {
    validateMonth(row.month); validateMoney(row.targetAmount);
    assert(!months.has(row.month)); months.add(row.month);
  });
  each("settings", row => {
    assert(own(row,"value"));
    if (row.key === personalKey) validatePersonal(row);
    if (row.key === rankKey) validateRankRow(row);
    if (isPlanKey(row.key)) validatePlan(row);
    if (row.key === assistantKey) validateAssistant(row);
    if (row.key === "theme") validateEnum(row.value, ["olive","pink","lavender","blue","caramel","teal","dusty-rose", "plum-velvet", "lilac-mist", "champagne", "mocha", "terracotta", "sage-garden", "emerald", "deep-petrol", "ocean-mist", "midnight-navy", "graphite"]);
    if (row.key === "firstLaunchAt") time(row.value);
    if (row.key === "lastBackupAt") {
      time(row.value); time(row.updatedAt);
      // Receipts before B2 have no digest.
      if (own(row, "digest")) assert(typeof row.digest === "string" && /^[a-f0-9]{64}$/.test(row.digest));
    }
    if (row.key === "catalogSeedV1") validateBoolean(row.value);
    if (row.key === "installationId") validateId(row.value);
  });
  validateBenefits(data);
  const giftIndex = new Map(benefits(data).gifts.map(g=>[g.id,g]));
  const byTx = new Map();
  const line = (row, legacyAudit = false) => {
    service(row); text(row.groupNameSnapshot);
    if (!legacyAudit) validateQuantity(row.position, "Thứ tự", true);
    assert(row.lineTotal === calculateLineTotal(row.quantity, row.unitPrice));
    money(row.allocatedRevenue);
    if (row.isUpgradeSurcharge !== undefined) validateBoolean(row.isUpgradeSurcharge);
    if (row.cardUsageId != null) link("cardUsages", row.cardUsageId);
  };
  each("transactionItems", row => {
    const tx = link("transactions", row.transactionId);
    assert(tx.type !== "refund" && !nonSale(tx));
    line(row);
    if (row.giftSupplement != null || row.giftId != null) assert(row.giftSession === true);
    if (row.giftSession != null) {
      assert(row.giftSession === true && (tx.giftId || tx.issuedGiftId) &&
        row.unitPrice === 0 && row.allocatedRevenue === 0);
    }
    if (row.cardUsageId != null) assert(link("cardUsages",row.cardUsageId).transactionId === tx.id);
    if (active(row)) {
      if (!byTx.has(tx.id)) byTx.set(tx.id, []);
      byTx.get(tx.id).push(row);
    }
  });
  const lines = id => (byTx.get(id) || []).sort((a,b) => a.position - b.position || a.id.localeCompare(b.id));

  const limit = today();
  const refundCounts = new Map();
  for (const row of data.transactions) {
    if (row.type !== "refund") continue;
    const id = row.relatedTransactionId;
    refundCounts.set(id, (refundCounts.get(id) || 0) + 1);
  }
  // Audit snapshots and deleted refunds refer to the original at the time
  // of payment. Only live rows must also match today's lines and balance.
  function checkRefund(row) {
    const original = link("transactions", row.relatedTransactionId);
    const basis = row.refundBasis;
    assert(row.cardId == null && row.cardUsageId == null && row.appointmentId == null);
    assert(original.type === "service" && plain(basis) && basis.id === original.id &&
      basis.customerId === row.customerId && equal(basis.cardId, original.cardId) &&
      equal(basis.cardUsageId, original.cardUsageId) && equal(basis.appointmentId, original.appointmentId));
    link("customers", row.customerId, true);
    validateRefundDate(row.businessDate, basis.businessDate, limit);
    validateMoney(basis.receivedAmount);
    assert(Array.isArray(basis.items) && basis.items.length);
    const ids = new Set();
    for (const [i,item] of basis.items.entries()) {
      assert(plain(item) && item.transactionId === original.id && item.position === i);
      assert(link("transactionItems", item.id).transactionId === original.id && !ids.has(item.id));
      ids.add(item.id);
      line(item);
    }
    validateRevenue(basis.items, basis.receivedAmount);
    validateRefundAllocations(row, basis.items, refundCounts.get(original.id) === 1);
    return original;
  }

  // Only an audited conversion may change a service's original link/type.
  const conversions = new Map();
  for (const log of data.auditLogs) {
    if (log.entityType!=="transaction" || log.action!=="update") continue;
    const from=log.before?.transaction, to=log.after?.transaction;
    if (from?.type!=="service" || from.cardId || from.cardUsageId ||
        !(to?.type==="card_sale" || (to?.type==="service" && to.cardId && to.cardUsageId))) continue;
    assert(!conversions.has(log.entityId) && from.businessDate===to.businessDate &&
      (!from.customerId || from.customerId===to.customerId) && to.customerId);
    conversions.set(log.entityId,to);
  }
  const revisions = new Map();
  function checkTransactionAudit(snapshot, current, isEditResult) {
    const { transaction:record } = snapshot;
    const entityId = current.id;
    validateEnum(record.type, ["service","card_sale","refund","collection","openingDebt"]);
    validateDate(record.businessDate); money(record.receivedAmount);
    assert(record.customerId === null || typeof record.customerId === "string");
    link("customers", record.customerId, true);
    const conversion=conversions.get(entityId);
    const prior=conversion && record.updatedAt<conversion.updatedAt;
    assert(equal(record.appointmentId,current.appointmentId));
    for (const key of ["cardId","cardUsageId"])
      assert(equal(record[key],prior ? null : current[key]));
    assert(record.type === (prior ? "service" : current.type) && record.isVisit === (record.type === "service"));
    assert(record.createdAt === current.createdAt && record.updatedAt <= current.updatedAt);
    assert(Array.isArray(snapshot.items));
    // Before V0.3.3, createIncome omitted both position and deletedAt on
    // every line. The first edit added positions only to the new revision.
    const legacy = !isEditResult && record.updatedAt < current.updatedAt &&
      record.type === "service" && record.customerId === null && record.appointmentId === null &&
      record.cardId == null && record.cardUsageId == null &&
      snapshot.items.every(item => !own(item,"position") && !own(item,"deletedAt") &&
        item.cardUsageId === null && item.createdAt === record.createdAt && item.updatedAt === record.createdAt);
    validateDebtRow(record);
    if (nonSale(record)) {
      assert(!snapshot.items.length && current.debtId===record.debtId && current.customerId===record.customerId);
    } else if (record.type === "refund") {
      assert(!snapshot.items.length && record.relatedTransactionId === current.relatedTransactionId &&
        sameJson(record.refundBasis, current.refundBasis));
      checkRefund(record);
    } else {
      assert(snapshot.items.length && record.relatedTransactionId == null);
      const ids = new Set(), positions = new Set();
      for (const item of snapshot.items) {
        assert(link("transactionItems", item.id).transactionId === entityId && item.transactionId === entityId);
        assert(!ids.has(item.id));
        ids.add(item.id);
        line(item, legacy);
        assert(active(item));
        if (!legacy) {
          assert(item.position < snapshot.items.length && !positions.has(item.position));
          positions.add(item.position);
        }
      }
      assert(sum(snapshot.items.map(i=>i.lineTotal)) === money(record.subtotal));
      validateRevenue(snapshot.items, record.receivedAmount);
    }
    // getAll() orders by primary key, whereas create/edit use line position.
    // Compare the same revision only, never infer event order from audit IDs.
    const items = [...snapshot.items].sort((a,b) => legacy ? a.id.localeCompare(b.id) : a.position - b.position);
    const revision = { transaction:record, items };
    if (!revisions.has(entityId)) revisions.set(entityId, new Map());
    const history = revisions.get(entityId);
    if (record.updatedAt === current.updatedAt)
      assert(sameJson(revision, {transaction:current, items:lines(entityId)}), "Audit khác giao dịch cùng phiên bản");
    if (history.has(record.updatedAt)) assert(sameJson(history.get(record.updatedAt), revision));
    history.set(record.updatedAt, revision);
  }

  function appointmentFields(record) {
    validateDate(record.businessDate); validateTime(record.startTime);
    validateEnum(record.status, ["pending","completed","cancelled"]);
    link("customers",record.customerId,true);
    if (record.customerId == null) text(record.guestName); else assert(record.guestName == null);
    assert(Array.isArray(record.plannedServices));
    for (const item of record.plannedServices) { assert(plain(item)); service(item); text(item.groupNameSnapshot); }
  }

  function appointmentTransition(action, before, after) {
    if (action === "create") return after.status === "pending";
    if (action === "cancel") return before.status === "pending" && after.status === "cancelled";
    return (before.status === "pending" && ["pending","completed"].includes(after.status)) ||
      (before.status === "completed" && after.status === "pending");
  }

  const catalogTypes = new Set(["serviceGroup", "service", "serviceVariant"]);
  const deletedCatalog = new Set(data.auditLogs
    .filter(row => row.action === "delete" && catalogTypes.has(row.entityType))
    .map(row => row.entityType + "/" + row.entityId));
  const created = new Set();
  const reopened = new Map();
  each("auditLogs", row => {
    const { entityType, entityId, action, before, after } = row;
    validateId(entityId);
    validateEnum(entityType, Object.keys(auditStores), "Loại bản ghi audit");
    const actions = ["create", "update"];
    if (entityType === "appointment") actions.push("cancel");
    if (entityType === "monthlyGoal" || catalogTypes.has(entityType)) actions.push("delete");
    if (["transaction","expense","card","cardUsage"].includes(entityType)) actions.push("delete","restore");
    validateEnum(action, actions);
    const hardDelete = (entityType === "monthlyGoal" || catalogTypes.has(entityType)) && action === "delete";
    assert((before === null) === (action === "create") && (after === null) === hardDelete, "Sai trạng thái trước hoặc sau thao tác");
    const current = maps[auditStores[entityType]].get(entityId);
    const removed = deletedCatalog.has(entityType + "/" + entityId);
    if (removed) assert(!current);
    assert(current || removed || entityType === "monthlyGoal", "Không tìm thấy bản ghi của audit");
    if (action === "create") {
      const key = entityType + "/" + entityId;
      assert(!created.has(key), "Trùng lịch sử tạo");
      created.add(key);
    }
    if (entityType === "appointment")
      assert(appointmentTransition(action, before, after), "Sai chuyển trạng thái lịch hẹn");
    for (const snapshot of [before, after]) {
      if (snapshot === null) continue;
      assert(plain(snapshot));
      const record = entityType === "transaction" ? snapshot.transaction : snapshot;
      assert(plain(record) && record.id === entityId);
      time(record.createdAt); time(record.updatedAt);
      if (record.deletedAt != null) time(record.deletedAt);
      if (action === "delete" && !hardDelete) assert(active(record) === (snapshot === before));
      if (action === "restore") assert(active(record) === (snapshot === after));
      if (action === "create" || action === "cancel" || hardDelete ||
          (action === "update" && entityType !== "cardUsage")) assert(active(record));
      switch (entityType) {
        case "transaction":
          checkTransactionAudit(snapshot, current, action === "update" && snapshot === after);
          break;
        case "monthlyGoal": validateMonth(record.month); validateMoney(record.targetAmount); break;
        case "customer":
          customerFields(record); break;
        case "expense": validateDate(record.businessDate); validateMoney(record.amount); validateId(record.categoryId); break;
        case "appointment":
          appointmentFields(record);
          assert(record.createdAt === current.createdAt && record.updatedAt <= current.updatedAt);
          if (record.updatedAt === current.updatedAt) assert(sameJson(record, current));
          if (record.status === "completed") assert(link("transactions",record.transactionId).appointmentId === entityId);
          else assert(record.transactionId == null);
          if (snapshot === after && before?.status === "completed" && record.status === "pending") {
            // IndexedDB returns audit rows by ID, not by event time.
            const previous = reopened.get(before.transactionId);
            if (!previous || previous.updatedAt < record.updatedAt) reopened.set(before.transactionId, record);
          }
          break;
        case "card":
          validateCardScope(record); validateId(record.saleTransactionId); validateId(record.customerId);
          service(record);
          validateDate(record.purchaseDate);
          if (record.expiryDate != null) assert(validateDate(record.expiryDate) >= record.purchaseDate);
          calculateCardSummary(record, [], record.purchaseDate); break;
        case "cardUsage":
          validateBlockedUsage(record); validateId(record.cardId); validateId(record.transactionId);
          validateQuantity(record.sessionsUsed); validateDate(record.businessDate); break;
        default:
          text(record.name); validateBoolean(record.isActive); validateQuantity(record.sortOrder,"Thứ tự",true);
          if (entityType === "expenseCategory") validateIcon(bounded(record.icon, 64, "Biểu tượng"));
          if (entityType === "service") { validateId(record.groupId); money(record.defaultPrice); }
          if (entityType === "serviceVariant") { validateId(record.serviceId); money(record.defaultPrice); }
      }
      optional(record.note);
    }
    if (!before || !after) return;
    const from = entityType === "transaction" ? before.transaction : before;
    const to = entityType === "transaction" ? after.transaction : after;
    assert(from.createdAt === to.createdAt);
    if (entityType === "transaction" || entityType === "appointment") assert(from.updatedAt < to.updatedAt);
    if (entityType === "transaction" && from.type === "refund" && from.receivedAmount === to.receivedAmount)
      assert(sameJson(from.allocations,to.allocations), "Không được đổi phân bổ khi tiền hoàn không đổi");
    if (action === "delete" || action === "restore") {
      // Toggling a visit may also reopen or relink its appointment.
      const state = ({ updatedAt, deletedAt, appointmentReopenedAt, ...fields }) => fields;
      assert(sameJson(state(from),state(to)), "Xóa hoặc khôi phục không được sửa nội dung");
      if (entityType === "transaction") assert(sameJson(before.items,after.items));
    }
    if (entityType === "cardUsage" && action === "update" && (!active(from) || !active(to))) {
      // Changing a card can block a trashed visit without revising its paired timestamps.
      assert(!active(from) && !from.restoreBlockedReason && to.restoreBlockedReason &&
        sameJson({...from, restoreBlockedReason:to.restoreBlockedReason},to));
    }
  });
  receivables(data.transactions);
  const sales = new Map(), visits = new Map(), balances = new Map();
  each("transactions", row => {
    validateEnum(row.type, ["service","card_sale","refund","collection","openingDebt"]); validateDate(row.businessDate);
    assert(row.isVisit === (row.type === "service"));
    assert(row.customerId === null || typeof row.customerId === "string");
    link("customers", row.customerId, true, active(row));
    optional(row.note); money(row.receivedAmount);
    if (active(row) || row.appointmentId == null) assert(row.appointmentReopenedAt == null);
    if (nonSale(row)) { assert(!lines(row.id).length); return; }
    if (row.type === "refund") return;
    assert(row.relatedTransactionId == null);
    money(row.subtotal);
    const items = lines(row.id);
    const expected = new Map();
    if (row.giftId) expected.set(row.giftId,row.giftSessions ?? 1);
    const issued = giftIndex.get(row.issuedGiftId);
    if (issued?.immediate) expected.set(issued.id,issued.immediate);
    for (const item of items.filter(i=>i.giftSession)) {
      const gift = giftIndex.get(item.giftId);
      assert(gift && expected.get(item.giftId) === item.quantity && !item.cardUsageId &&
        !item.isUpgradeSurcharge && Boolean(item.giftSupplement) === gift.extra &&
        (gift.extra || item.serviceId === gift.serviceId), "Dòng sử dụng quà không khớp");
      expected.delete(item.giftId);
    }
    assert(!expected.size,"Thiếu dòng sử dụng quà");
    assert(items.length && items.every((item,i) => item.position === i));
    assert(sum(items.map(i => i.lineTotal)) === BigInt(row.subtotal), "Tổng giá các dòng không khớp");
    assert(sum(items.map(i => i.allocatedRevenue)) === BigInt(row.receivedAmount), "Tổng phân bổ khác thực thu");
    validateRevenue(items, row.receivedAmount);
    if (row.type === "card_sale") {
      assert(row.customerId && items.length === 1 && items[0].quantity === 1 &&
        row.cardId == null && row.cardUsageId == null && row.appointmentId == null && !items[0].cardUsageId && !items[0].isUpgradeSurcharge);
      sales.set(row.id,row);
    }
    if (row.cardId != null || row.cardUsageId != null) {
      assert(row.type === "service" && row.customerId);
      link("cards", row.cardId, false, active(row));
      const usage = link("cardUsages", row.cardUsageId);
      assert(usage.transactionId === row.id && usage.cardId === row.cardId);
      validateUsageSet(row, usage, items);
      visits.set(row.id,row);
    } else assert(items.every(i => !i.cardUsageId && !i.isUpgradeSurcharge));
    if (row.appointmentId != null) {
      assert(row.type === "service");
      const appointment = link("appointments", row.appointmentId);
      if (active(row)) assert(active(appointment) && appointment.status === "completed" && appointment.transactionId === row.id);
      else {
        assert(row.appointmentReopenedAt != null, "Thiếu thời điểm mở lại lịch hẹn");
        time(row.appointmentReopenedAt);
        const history = reopened.get(row.id);
        if (history) assert(history.id === appointment.id && history.updatedAt === row.appointmentReopenedAt,
          "Thời điểm hoặc lịch mở lại khác lịch sử giao dịch");
        assert(row.appointmentReopenedAt >= appointment.createdAt && row.appointmentReopenedAt <= appointment.updatedAt);
        if (row.appointmentReopenedAt === appointment.updatedAt)
          assert(active(appointment) && appointment.status === "pending" && appointment.transactionId == null);
      }
    }
  });
  const sold = new Set();
  each("cards", row => {
    service(row);
    link("customers",row.customerId,false,active(row));
    validateDate(row.purchaseDate);
    if (row.expiryDate != null) assert(validateDate(row.expiryDate) >= row.purchaseDate);
    validateCardScope(row); optional(row.note);
    calculateCardSummary(row, [], row.purchaseDate);
    const sale = sales.get(row.saleTransactionId);
    assert(sale && !sold.has(sale.id)); sold.add(sale.id);
    const item = lines(sale.id)[0];
    assert(equal(sale.deletedAt,row.deletedAt) && sale.customerId === row.customerId &&
      sale.businessDate === row.purchaseDate && sale.note === row.note && sale.updatedAt === row.updatedAt);
    assert(row.groupId === item.groupId && sameServiceSnapshot(row, item));
    balances.set(row.id, BigInt(row.purchasedSessions) + BigInt(row.bonusSessions) - BigInt(row.openingUsedSessions));
  });
  need(sold.size === sales.size, "cards", "Thiếu gói của giao dịch bán");
  const used = new Set();
  each("cardUsages", row => {
    const card = link("cards",row.cardId,false,active(row));
    const tx = visits.get(row.transactionId);
    assert(tx && tx.cardUsageId === row.id && !used.has(tx.id)); used.add(tx.id);
    validateDate(row.businessDate); validateQuantity(row.sessionsUsed); optional(row.note);
    validateBlockedUsage(row);
    assert(tx.customerId === card.customerId || (!active(row) && row.restoreBlockedReason));
    if (active(row)) {
      assert(card.status === "active" && row.businessDate >= card.purchaseDate &&
        (card.expiryDate == null || row.businessDate <= card.expiryDate));
      const remaining = balances.get(card.id) - BigInt(row.sessionsUsed);
      assert(remaining >= 0n, "Lượt dùng vượt tổng lượt gói"); balances.set(card.id,remaining);
    }
  });
  need(used.size === visits.size, "cardUsages", "Thiếu lịch sử dùng gói");
  each("appointments", row => {
    if (row.plannedCardId != null) link("cards", row.plannedCardId);
    appointmentFields(row); optional(row.note);
    if (active(row)) link("customers",row.customerId,true,true);
    if (row.status === "completed" && active(row)) {
      const tx = link("transactions",row.transactionId,false,true);
      assert(tx.type === "service" && tx.appointmentId === row.id);
    } else assert(row.transactionId == null);
  });
  const refunded = new Map();
  each("transactions", row => {
    if (row.type !== "refund") return;
    const original = checkRefund(row);
    const basis = row.refundBasis;
    if (!active(row)) return; // Historical split can differ from edited original.
    assert(active(original) && original.customerId === row.customerId && original.businessDate <= row.businessDate);
    const items = lines(original.id);
    assert(sameJson(basis, refundBasis(original,items)));
    for (const [i,part] of row.allocations.entries()) {
      const amount = (refunded.get(part.itemId) || 0n) + BigInt(part.amount);
      assert(amount <= BigInt(items[i].allocatedRevenue)); refunded.set(part.itemId,amount);
    }
  });
  return Object.fromEntries(names.map(name => [name,data[name].length]));
}

export async function readBackupText(source) {
  need(typeof source === "string" && source.length <= MAX_BACKUP_BYTES, "File", "File quá lớn");
  checkBackupSize(new Blob([source]));
  let envelope;
  try { envelope = JSON.parse(source); } catch { fail("File","JSON không đọc được"); }
  checkJson(envelope);
  need(clean(envelope,fields), "File", "Cấu trúc bản sao không hợp lệ");
  need(envelope.appId === "hombeauty", "File", "Không phải bản sao Hôm Beauty");
  need(envelope.backupVersion === CONFIG.BACKUP_VERSION && envelope.dbVersion === CONFIG.FILE_DB_VERSION,
    "File", "Phiên bản bản sao chưa được hỗ trợ");
  need(typeof envelope.appVersion === "string" && /^(?:\d+\.\d+(?:\.\d+){1,3}(?:-dev)?|0\.9\.0-rc\.1)$/.test(envelope.appVersion),
    "File", "Phiên bản ứng dụng không hợp lệ");
  try { time(envelope.exportedAt); } catch { fail("File","Thời điểm xuất không hợp lệ"); }
  need(typeof envelope.checksum === "string" && /^[a-f0-9]{64}$/.test(envelope.checksum),
    "File","Checksum không hợp lệ");
  need(await checksum(envelope) === envelope.checksum, "File","Checksum không khớp");
  const counts = validateRecords(envelope.data);
  const warnings = auditWarnings(envelope.data);
  if (Date.parse(envelope.exportedAt) > Date.now()) warnings.push("Thời điểm chụp dữ liệu nằm trong tương lai.");
  return { envelope, info: { appVersion: envelope.appVersion, backupVersion: envelope.backupVersion,
    dbVersion: envelope.dbVersion, exportedAt: envelope.exportedAt, warnings, counts } };
}

export async function validateBackupText(source) {
  return (await readBackupText(source)).info;
}

export function checkBackupSize(file) {
  need(file && Number.isSafeInteger(file.size), "File","File không hợp lệ");
  need(file.size <= MAX_BACKUP_BYTES, "File","File vượt giới hạn 64 MiB");
}

export async function readBackupFile(file) {
  checkBackupSize(file);
  return readBackupText(await file.text());
}

export async function validateBackupFile(file) {
  return (await readBackupFile(file)).info;
}
