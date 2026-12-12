// Read-only validation of v1 JSON backup envelopes. Never opens IndexedDB.
import { sameJson, checksum } from "../utils.js";
import { CONFIG } from "../config.js";
import { STORES } from "../migrations.js";
import { validateChannels } from "./customers.js";
import { validateDate, validateTime, validateId, validateMoney, validateQuantity,
  ValidationError, validateBoolean, validateMonth, validateEnum, validateRequiredText,
  validateOptionalText, validatePhone, validateIcon } from "../validation.js";
import { validateRevenue, calculateLineTotal } from "./finance.js";
import { calculateCardSummary, validateCardScope, validateBlockedUsage, validateUsageSet } from "./cards.js";
import { refundBasis } from "./finance-maintenance.js";

export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
const names = STORES.filter(name => name !== "restoreSnapshots");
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
const text = v => validateRequiredText(v);
const optional = v => validateOptionalText(v);
const clean = (obj, keys) => plain(obj) && Object.keys(obj).length === keys.length && keys.every(k => own(obj,k));

// Bound traversal before recursive checksum, and reject ambiguous object keys.
export function checkJson(root) {
  const stack = [[root, 0]];
  let count = 0;
  while (stack.length) {
    const [value, depth] = stack.pop();
    need(++count <= 2000000, "File", "Cấu trúc quá lớn (tối đa 2.000.000 nút)");
    need(depth <= 64, "File", "Cấu trúc quá sâu (tối đa 64 cấp)");
    if (value && typeof value === "object") {
      need(Array.isArray(value) || plain(value), "File", "Cấu trúc không hợp lệ");
      for (const key of Object.keys(value)) {
        need(!["__proto__", "constructor", "prototype"].includes(key), "File", "Khóa dữ liệu không hợp lệ");
        stack.push([value[key], depth + 1]);
      }
    } else if (typeof value === "number") {
      need(Number.isFinite(value), "File", "Giá trị số không hợp lệ");
    }
  }
}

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
    text(row.name); validatePhone(row.phone); optional(row.note);
    validateBoolean(row.isKnownCustomer);
    validateChannels(row.channels, row.name);
  });
  for (const name of ["serviceGroups","services","serviceVariants","expenseCategories"]) {
    each(name, row => {
      text(row.name); validateBoolean(row.isActive); validateQuantity(row.sortOrder, "Thứ tự", true);
      if (name === "services") { link("serviceGroups", row.groupId); money(row.defaultPrice); }
      if (name === "serviceVariants") { link("services", row.serviceId); money(row.defaultPrice); }
      if (name === "expenseCategories") validateIcon(row.icon);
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
    if (row.key === "theme") validateEnum(row.value, ["olive","pink","lavender","blue","caramel","teal"]);
    if (row.key === "lastBackupAt" || row.key === "firstLaunchAt") time(row.value);
    if (row.key === "catalogSeedV1") validateBoolean(row.value);
    if (row.key === "installationId") validateId(row.value);
  });
  const reopened = new Map();
  each("auditLogs", row => {
    const { entityType, entityId, action, before, after } = row;
    validateId(entityId);
    validateEnum(entityType, Object.keys(auditStores), "Loại bản ghi audit");
    const actions = ["create", "update"];
    if (entityType === "appointment") actions.push("cancel");
    if (entityType === "monthlyGoal") actions.push("delete");
    if (["transaction","expense","card","cardUsage"].includes(entityType)) actions.push("delete","restore");
    validateEnum(action, actions);
    const removedGoal = entityType === "monthlyGoal" && action === "delete";
    assert((before === null) === (action === "create") && (after === null) === removedGoal, "Sai trạng thái trước hoặc sau thao tác");
    for (const snapshot of [before, after]) {
      if (snapshot === null) continue;
      assert(plain(snapshot));
      const record = entityType === "transaction" ? snapshot.transaction : snapshot;
      assert(plain(record) && record.id === entityId);
      time(record.createdAt); time(record.updatedAt);
      if (record.deletedAt != null) time(record.deletedAt);
      if (action === "delete" && !removedGoal) assert(active(record) === (snapshot === before));
      if (action === "restore") assert(active(record) === (snapshot === after));
      switch (entityType) {
        case "transaction":
          validateEnum(record.type, ["service","card_sale","refund"]);
          validateDate(record.businessDate); money(record.receivedAmount);
          assert(record.isVisit === (record.type === "service"));
          assert(Array.isArray(snapshot.items));
          if (record.type === "refund") {
            assert(!snapshot.items.length && Array.isArray(record.allocations) && plain(record.refundBasis));
          } else {
            assert(snapshot.items.length);
            for (const item of snapshot.items) {
              validateId(item.id);
              assert(item.transactionId === entityId && item.lineTotal === calculateLineTotal(item.quantity,item.unitPrice));
            }
            assert(sum(snapshot.items.map(i=>i.lineTotal)) === money(record.subtotal));
            validateRevenue(snapshot.items, record.receivedAmount);
          }
          break;
        case "monthlyGoal": validateMonth(record.month); validateMoney(record.targetAmount); break;
        case "customer":
          text(record.name); validatePhone(record.phone); validateBoolean(record.isKnownCustomer);
          validateChannels(record.channels, record.name); break;
        case "expense": validateDate(record.businessDate); validateMoney(record.amount); validateId(record.categoryId); break;
        case "appointment":
          validateDate(record.businessDate); validateTime(record.startTime);
          validateEnum(record.status, ["pending","completed","cancelled"]);
          assert(Array.isArray(record.plannedServices));
          if (record.status === "completed") validateId(record.transactionId);
          else assert(record.transactionId == null);
          if (snapshot === after && before?.status === "completed" && record.status === "pending") {
            // IndexedDB returns audit rows by ID, not by event time.
            const previous = reopened.get(before.transactionId);
            if (!previous || previous.updatedAt < record.updatedAt) reopened.set(before.transactionId, record);
          }
          if (action === "cancel") assert(record.status === (snapshot === before ? "pending" : "cancelled"));
          break;
        case "card":
          validateCardScope(record); validateId(record.saleTransactionId); validateId(record.customerId);
          validateId(record.serviceId);
          validateDate(record.purchaseDate); calculateCardSummary(record, [], record.purchaseDate); break;
        case "cardUsage":
          validateBlockedUsage(record); validateId(record.cardId); validateId(record.transactionId);
          validateQuantity(record.sessionsUsed); validateDate(record.businessDate); break;
        default:
          text(record.name); validateBoolean(record.isActive); validateQuantity(record.sortOrder,"Thứ tự",true);
          if (entityType === "expenseCategory") validateIcon(record.icon);
          if (entityType === "service") { validateId(record.groupId); money(record.defaultPrice); }
          if (entityType === "serviceVariant") { validateId(record.serviceId); money(record.defaultPrice); }
      }
      optional(record.note);
    }
  });
  const byTx = new Map();
  const line = row => {
    service(row); text(row.groupNameSnapshot);
    validateQuantity(row.position, "Thứ tự", true);
    assert(row.lineTotal === calculateLineTotal(row.quantity, row.unitPrice));
    money(row.allocatedRevenue);
    if (row.isUpgradeSurcharge !== undefined) validateBoolean(row.isUpgradeSurcharge);
    if (row.cardUsageId != null) link("cardUsages", row.cardUsageId);
  };
  each("transactionItems", row => {
    const tx = link("transactions", row.transactionId);
    assert(tx.type !== "refund");
    line(row);
    if (row.cardUsageId != null) assert(link("cardUsages",row.cardUsageId).transactionId === tx.id);
    if (active(row)) {
      if (!byTx.has(tx.id)) byTx.set(tx.id, []);
      byTx.get(tx.id).push(row);
    }
  });
  const lines = id => (byTx.get(id) || []).sort((a,b) => a.position - b.position || a.id.localeCompare(b.id));
  const sales = new Map(), visits = new Map(), balances = new Map();
  each("transactions", row => {
    validateEnum(row.type, ["service","card_sale","refund"]); validateDate(row.businessDate);
    assert(row.isVisit === (row.type === "service"));
    assert(row.customerId === null || typeof row.customerId === "string");
    link("customers", row.customerId, true, active(row));
    optional(row.note); money(row.receivedAmount);
    if (active(row) || row.appointmentId == null) assert(row.appointmentReopenedAt == null);
    if (row.type === "refund") {
      assert(row.cardId == null && row.cardUsageId == null && row.appointmentId == null);
      validateMoney(row.receivedAmount);
      link("transactions", row.relatedTransactionId);
      return;
    }
    assert(row.relatedTransactionId == null);
    money(row.subtotal);
    const items = lines(row.id);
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
    if (row.expiryDate !== null) assert(validateDate(row.expiryDate) >= row.purchaseDate);
    validateCardScope(row); optional(row.note);
    calculateCardSummary(row, [], row.purchaseDate);
    const sale = sales.get(row.saleTransactionId);
    assert(sale && !sold.has(sale.id)); sold.add(sale.id);
    const item = lines(sale.id)[0];
    assert(equal(sale.deletedAt,row.deletedAt) && sale.customerId === row.customerId &&
      sale.businessDate === row.purchaseDate && sale.note === row.note && sale.updatedAt === row.updatedAt);
    for (const key of ["groupId","serviceId","variantId","serviceNameSnapshot","variantNameSnapshot"])
      assert(equal(row[key],item[key]));
    balances.set(row.id, BigInt(row.purchasedSessions) + BigInt(row.bonusSessions) - BigInt(row.openingUsedSessions));
  });
  need(sold.size === sales.size, "cards", "Thiếu thẻ của giao dịch bán");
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
        (card.expiryDate === null || row.businessDate <= card.expiryDate));
      const remaining = balances.get(card.id) - BigInt(row.sessionsUsed);
      assert(remaining >= 0n, "Lượt dùng vượt tổng lượt thẻ"); balances.set(card.id,remaining);
    }
  });
  need(used.size === visits.size, "cardUsages", "Thiếu lịch sử dùng thẻ");
  each("appointments", row => {
    validateDate(row.businessDate); validateTime(row.startTime); optional(row.note);
    validateEnum(row.status, ["pending","completed","cancelled"]);
    link("customers",row.customerId,true,active(row));
    if (row.customerId == null) text(row.guestName); else assert(row.guestName == null);
    assert(Array.isArray(row.plannedServices));
    for (const item of row.plannedServices) { assert(plain(item)); service(item); text(item.groupNameSnapshot); }
    if (row.status === "completed" && active(row)) {
      const tx = link("transactions",row.transactionId,false,true);
      assert(tx.type === "service" && tx.appointmentId === row.id);
    } else assert(row.transactionId == null);
  });
  const refunded = new Map();
  each("transactions", row => {
    if (row.type !== "refund") return;
    const original = link("transactions",row.relatedTransactionId,false,active(row));
    const basis = row.refundBasis;
    assert(original.type === "service" && plain(basis) && basis.id === original.id &&
      basis.customerId === row.customerId && basis.businessDate <= row.businessDate);
    validateDate(basis.businessDate); validateMoney(basis.receivedAmount);
    assert(Array.isArray(basis.items) && basis.items.length && Array.isArray(row.allocations) &&
      row.allocations.length === basis.items.length);
    const ids = new Set();
    for (const [i,item] of basis.items.entries()) {
      assert(plain(item) && item.transactionId === original.id && item.position === i);
      validateId(item.id); assert(!ids.has(item.id)); ids.add(item.id);
      line(item);
      const part = row.allocations[i];
      assert(plain(part) && part.itemId === item.id && money(part.amount) <= money(item.allocatedRevenue));
    }
    validateRevenue(basis.items, basis.receivedAmount);
    assert(sum(basis.items.map(i=>i.allocatedRevenue)) === BigInt(basis.receivedAmount));
    assert(sum(row.allocations.map(i=>i.amount)) === BigInt(row.receivedAmount));
    if (!active(row)) return; // Historical split can differ from edited original.
    assert(original.customerId === row.customerId && original.businessDate <= row.businessDate);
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
  need(typeof envelope.appVersion === "string" && /^\d+\.\d+(?:\.\d+){1,2}(?:-dev)?$/.test(envelope.appVersion),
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
