import { STORES } from "../migrations.js";
import { today } from "../utils.js";
import {
  validateId, validateBoolean, validateDate, validateMonth, validateTime, validateEnum,
  validateRequiredText, validateOptionalText, validateMoney, validateMoneyTotal, validateQuantity
} from "../validation.js";
import { canonical, checksum } from "./backup.js";
import { allocateRevenue, calculateLineTotal } from "./finance.js";
import { refundBasis } from "./finance-maintenance.js";
import { calculateCardSummary, readSale, readUsage } from "./cards.js";
import { CUSTOMER_CHANNELS } from "./customers.js";

const labels = {
  customers: "Khách hàng", serviceGroups: "Nhóm dịch vụ", services: "Dịch vụ",
  serviceVariants: "Biến thể", transactions: "Giao dịch", transactionItems: "Chi tiết giao dịch",
  expenseCategories: "Danh mục chi", expenses: "Khoản chi", cards: "Thẻ",
  cardUsages: "Lượt dùng thẻ", appointments: "Lịch hẹn", monthlyGoals: "Mục tiêu tháng",
  settings: "Cài đặt", auditLogs: "Nhật ký"
};
const stores = STORES.filter(name => name !== "restoreSnapshots");
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const money = v => validateMoney(v, undefined, true);
const name = v => validateRequiredText(v);
const optional = (v, max) => validateOptionalText(v, undefined, max);

class FileError extends Error {}
function check(ok, reason = "Sai kiểu hoặc thiếu trường bắt buộc.") {
  if (!ok) throw new FileError(reason);
}

function timestamp(value) {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, "Thời điểm không hợp lệ.");
}

// Bound nesting and token count before JSON.parse allocates the object graph.
function limit(text) {
  let quoted = false, depth = 0, tokens = 0, keys = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted && c === "\\") { i++; continue; }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === ":") keys++;
    if (c === "[" || c === "{") depth++;
    if (c === "]" || c === "}") depth--;
    if (c === "," || c === "[" || c === "{") tokens++;
    check(depth <= 32 && tokens <= 500000, "Cấu trúc file quá lớn hoặc quá sâu.");
  }
  return keys;
}

export async function validateBackup(file) {
  let location = "File sao lưu";
  try {
    check(file.size <= 16 * 1024 * 1024, "File vượt giới hạn 16 MiB.");
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch { throw new FileError("Không đọc được file UTF-8."); }
    let keys = limit(text);
    const envelope = JSON.parse(text, (key, value) => {
      if (object(value)) keys -= Object.keys(value).length;
      check(!["__proto__", "prototype", "constructor"].includes(key), "Khóa dữ liệu không an toàn.");
      check(typeof value !== "number" || Number.isFinite(value), "Giá trị số không hợp lệ.");
      return value;
    });
    check(keys === 0, "JSON chứa tên trường trùng lặp.");
    check(object(envelope) && envelope.appId === "hombeauty", "Không đúng file của Hôm Beauty.");
    check(envelope.backupVersion === 1, "Chỉ hỗ trợ phiên bản sao lưu 1.");
    check(envelope.dbVersion === 2, "Chỉ hỗ trợ phiên bản cơ sở dữ liệu 2.");
    const { data, appVersion, exportedAt, backupVersion } = envelope;
    check(object(data) && Object.keys(envelope).length === 7, "Cấu trúc file không hợp lệ.");
    check(typeof appVersion === "string" && appVersion.length <= 64 && /^\d+(?:\.\d+){2,3}(?:-dev)?$/.test(appVersion), "Phiên bản ứng dụng không hợp lệ.");
    timestamp(exportedAt);
    for (const store of stores) {
      check(Array.isArray(data[store]), labels[store] + " · Thiếu nhóm hoặc sai định dạng danh sách.");
    }
    check(Object.keys(data).length === stores.length, "Có nhóm dữ liệu ngoài phạm vi sao lưu.");
    check(globalThis.crypto?.subtle, "Thiết bị không hỗ trợ kiểm tra SHA-256.");
    check(typeof envelope.checksum === "string" && /^[a-f0-9]{64}$/.test(envelope.checksum) &&
      await checksum(envelope) === envelope.checksum, "Mã kiểm tra SHA-256 không khớp. File có thể đã bị thay đổi.");

    function each(store, visit) {
      data[store].forEach((row, i) => {
        location = labels[store] + " · Bản ghi " + (i + 1);
        visit(row);
      });
    }
    const index = {};
    for (const store of stores) {
      const map = index[store] = new Map();
      each(store, row => {
        check(object(row));
        const key = store === "settings" ? row.key : validateId(row.id);
        check(typeof key === "string" && key.trim());
        check(!map.has(key), "Trùng khóa chính.");
        map.set(key, row);
        if (store !== "settings") timestamp(row.createdAt);
        if (store !== "auditLogs" && (store !== "settings" || "updatedAt" in row)) timestamp(row.updatedAt);
        if (row.deletedAt != null) timestamp(row.deletedAt);
        optional(row.note);
      });
    }
    validateRecords(each, index);
    return { ok: true, appVersion, exportedAt, backupVersion,
      counts: stores.map(store => [labels[store], data[store].length]) };
  } catch (error) {
    const reason = error instanceof FileError ? error.message :
      error instanceof SyntaxError ? "Không đọc được cấu trúc JSON." : "Trường dữ liệu hoặc liên kết không hợp lệ.";
    return { ok: false, message: location + " · " + reason };
  }
}

function validateRecords(each, index) {
  function ref(store, id) {
    const row = index[store].get(validateId(id));
    check(row, "Không tìm thấy liên kết đến nhóm " + labels[store] + ".");
    return row;
  }
  function customer(row) {
    if (row.customerId != null) {
      const owner = ref("customers", row.customerId);
      check(row.deletedAt || !owner.deletedAt, "Khách hàng đã bị xóa.");
    }
  }
  // Catalog names and parent selections can change after a snapshot was saved.
  function snapshot(row, kind = "item") {
    if (kind !== "usage") ref("serviceGroups", row.groupId);
    if (kind === "item") name(row.groupNameSnapshot);
    ref("services", row.serviceId);
    name(row.serviceNameSnapshot);
    if (row.variantId != null) {
      ref("serviceVariants", row.variantId);
      name(row.variantNameSnapshot);
    } else check(row.variantNameSnapshot == null);
  }
  each("customers", row => {
    name(row.name);
    optional(row.phone, 40);
    validateBoolean(row.isKnownCustomer);
    check(Array.isArray(row.channels));
    const seen = new Set();
    for (const channel of row.channels) {
      validateEnum(channel.type, CUSTOMER_CHANNELS.map(c => c.type));
      check(!seen.has(channel.type));
      seen.add(channel.type);
      optional(channel.accountName, 200);
    }
  });
  for (const store of ["serviceGroups", "services", "serviceVariants", "expenseCategories"]) {
    each(store, row => {
      name(row.name);
      money(row.sortOrder);
      validateBoolean(row.isActive);
      if (store === "services") ref("serviceGroups", row.groupId);
      if (store === "serviceVariants") ref("services", row.serviceId);
      if (store === "services" || store === "serviceVariants") money(row.defaultPrice);
      if (store === "expenseCategories") optional(row.icon, 64);
    });
  }
  each("expenses", row => {
    ref("expenseCategories", row.categoryId);
    name(row.categoryNameSnapshot);
    validateDate(row.businessDate);
    validateMoney(row.amount);
  });
  const months = new Set();
  each("monthlyGoals", row => {
    validateMonth(row.month);
    check(!row.month.startsWith("0"));
    check(!months.has(row.month), "Trùng tháng đặt mục tiêu.");
    months.add(row.month);
    validateMoney(row.targetAmount);
  });
  each("settings", row => {
    check("value" in row && (!("id" in row) || row.id === row.key));
    if (row.key === "catalogSeedV1") validateBoolean(row.value);
    if (row.key === "theme") validateEnum(row.value, ["olive", "pink", "lavender", "blue", "caramel", "teal"]);
    if (["lastBackupAt", "firstLaunchAt"].includes(row.key)) timestamp(row.value);
    if (row.key === "installationId") validateId(row.value);
  });
  each("auditLogs", row => {
    validateId(row.entityId);
    name(row.entityType);
    validateEnum(row.action, ["create", "update", "delete", "restore", "refund", "cancel"]);
    check((row.before === null || object(row.before)) && (row.after === null || object(row.after)) &&
      (row.before || row.after));
  });
  each("appointments", row => {
    customer(row);
    if (row.customerId == null) name(row.guestName);
    else check(row.guestName == null || row.guestName === "");
    validateDate(row.businessDate);
    validateTime(row.startTime);
    check(Array.isArray(row.plannedServices));
    row.plannedServices.forEach(item => snapshot(item));
    validateEnum(row.status, ["pending", "completed", "cancelled"]);
    if (row.status === "completed") {
      const visit = ref("transactions", row.transactionId);
      check(!row.deletedAt && !visit.deletedAt && visit.type === "service" && visit.appointmentId === row.id);
    } else check(row.transactionId == null);
  });

  const lines = new Map(), history = new Map(), sales = new Set();
  function append(map, key, row) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  function detail(row, transactionId) {
    validateId(row.id);
    check(row.transactionId === transactionId);
    snapshot(row);
    money(row.position);
    validateQuantity(row.quantity);
    money(row.unitPrice);
    check(calculateLineTotal(row.quantity, row.unitPrice) === row.lineTotal, "Thành tiền không khớp.");
    money(row.allocatedRevenue);
    if ("isUpgradeSurcharge" in row) validateBoolean(row.isUpgradeSurcharge);
    if (row.cardUsageId != null) {
      check(ref("cardUsages", row.cardUsageId).transactionId === transactionId &&
        !row.position && !row.unitPrice && !row.allocatedRevenue && !row.isUpgradeSurcharge);
    }
  }
  each("transactionItems", row => {
    const parent = ref("transactions", row.transactionId);
    check(parent.type !== "refund");
    detail(row, parent.id);
    if (row.isUpgradeSurcharge) check(parent.cardUsageId && row.position === 1 && row.quantity === 1 && row.unitPrice);
    if (!row.deletedAt) append(lines, parent.id, row);
  });
  for (const items of lines.values()) items.sort((a, b) => a.position - b.position);
  each("cardUsages", row => {
    const card = ref("cards", row.cardId);
    const visit = ref("transactions", row.transactionId);
    check(visit.cardUsageId === row.id && visit.cardId === card.id && visit.customerId != null);
    validateQuantity(row.sessionsUsed);
    validateDate(row.businessDate);
    snapshot(row, "usage");
    if (row.restoreBlockedReason != null) {
      check(row.deletedAt);
      name(row.restoreBlockedReason);
    }
    if (!row.deletedAt) check(!card.deletedAt && row.businessDate >= card.purchaseDate &&
      (!card.expiryDate || row.businessDate <= card.expiryDate), "Ngày dùng thẻ ngoài thời hạn.");
    append(history, card.id, row);
  });
  each("cards", card => {
    const sale = ref("transactions", card.saleTransactionId);
    check(!sales.has(sale.id) && (sale.note ?? "") === (card.note ?? "") && sale.updatedAt === card.updatedAt);
    sales.add(sale.id);
    snapshot(card, "card");
    validateDate(card.purchaseDate);
    check(card.expiryDate == null || validateDate(card.expiryDate) >= card.purchaseDate);
    check(card.isTransferred === false && card.openingUsedSessions === 0, "Không hỗ trợ thẻ chuyển tiếp hoặc lượt dùng đầu kỳ.");
    const usages = history.get(card.id) ?? [];
    try {
      calculateCardSummary({ ...card, expiryDate: card.expiryDate ?? null }, usages, card.purchaseDate);
    } catch {
      throw new FileError("Trạng thái hoặc số lượt mua, tặng và sử dụng không hợp lệ.");
    }
    // Scope the existing pure checks to one sale and its visits. Reverse keys
    // and uniqueness across the file are checked by the surrounding passes.
    readSale({ customers: [ref("customers", card.customerId)], cards: [card], appointments: [],
      cardUsages: usages, transactionItems: lines.get(sale.id) ?? [],
      transactions: [sale, ...usages.map(u => ref("transactions", u.transactionId))] }, card);
  });

  const refunded = new Map(), bases = new Map();
  const currentDate = today();
  each("transactions", row => {
    customer(row);
    validateDate(row.businessDate);
    validateEnum(row.type, ["service", "card_sale", "refund"]);
    check(row.isVisit === (row.type === "service"), "Loại giao dịch không khớp trạng thái phục vụ.");
    if (row.appointmentId != null) {
      const appt = ref("appointments", row.appointmentId);
      check(row.isVisit && !appt.deletedAt, "Liên kết lịch hẹn không hợp lệ.");
      if (row.deletedAt) timestamp(row.appointmentReopenedAt);
      else check(appt.status === "completed" && appt.transactionId === row.id);
    }
    if (!row.deletedAt || row.appointmentId == null) check(row.appointmentReopenedAt == null);
    if (!row.isVisit) check(row.cardId == null && row.cardUsageId == null);
    if (row.type === "refund") {
      const source = ref("transactions", row.relatedTransactionId);
      const basis = row.refundBasis;
      check(source.type === "service" && basis.id === source.id && basis.customerId === row.customerId);
      check(row.subtotal == null);
      if (basis.appointmentId != null) ref("appointments", basis.appointmentId);
      check((basis.cardId == null) === (basis.cardUsageId == null));
      if (basis.cardId != null) {
        ref("cards", basis.cardId);
        const usage = ref("cardUsages", basis.cardUsageId);
        check(usage.transactionId === source.id && usage.cardId === basis.cardId);
      }
      validateMoney(row.receivedAmount);
      validateMoney(basis.receivedAmount);
      check(row.businessDate >= validateDate(basis.businessDate) && row.businessDate <= currentDate);
      check(Array.isArray(basis.items) && Array.isArray(row.allocations) &&
        row.allocations.length === basis.items.length && basis.items.length);
      if (!row.deletedAt) {
        const items = lines.get(source.id);
        check(!source.deletedAt && items?.length === basis.items.length);
        if (!bases.has(source.id)) {
          // The exporter omits undefined optional properties before hashing.
          const exported = JSON.parse(JSON.stringify(refundBasis(source, items)));
          bases.set(source.id, canonical(exported));
        }
        check(bases.get(source.id) === canonical(basis), "Dữ liệu hoàn tiền không khớp giao dịch gốc.");
      }
      const ids = new Set();
      basis.items.forEach((item, i) => {
        detail(item, source.id);
        timestamp(item.createdAt);
        if (i === 0) check((item.cardUsageId ?? null) === (basis.cardUsageId ?? null));
        if (item.isUpgradeSurcharge) check(basis.cardId && i === 1 && item.quantity === 1 && item.unitPrice);
        const split = row.allocations[i];
        check(item.position === i && !ids.has(item.id) && split.itemId === item.id);
        ids.add(item.id);
        const total = money(split.amount) + (row.deletedAt ? 0 : refunded.get(item.id) ?? 0);
        check(total <= item.allocatedRevenue, "Tiền hoàn vượt doanh thu của dòng dịch vụ.");
        if (!row.deletedAt) refunded.set(item.id, total);
      });
      validateDistribution(basis.items, basis.receivedAmount);
      check(validateMoneyTotal(basis.items.map(i => i.allocatedRevenue)) === basis.receivedAmount &&
        validateMoneyTotal(row.allocations.map(i => i.amount)) === row.receivedAmount, "Tổng tiền hoàn không khớp.");
      return;
    }
    check(row.relatedTransactionId == null && row.allocations == null && row.refundBasis == null);
    check((row.type === "card_sale") === sales.has(row.id), "Liên kết bán thẻ không hợp lệ.");
    money(row.receivedAmount);
    const items = lines.get(row.id);
    check(items?.length, "Thiếu dòng chi tiết.");
    const totals = items.map(item => item.lineTotal);
    check(validateMoneyTotal(totals) === row.subtotal, "Tổng tiền không khớp chi tiết.");
    if (row.cardUsageId != null) {
      const usage = ref("cardUsages", row.cardUsageId);
      readUsage({ transactions: [row], transactionItems: items, cards: [], cardUsages: [usage] },
        row.id, row.updatedAt);
    } else {
      check(row.cardId == null && items.every(item => item.cardUsageId == null && !item.isUpgradeSurcharge));
      validateDistribution(items, row.receivedAmount);
    }
  });
}

// Maintenance can preserve a previous tie break when equal remainders
// change position. Reconstruct an equivalent order within each tie.
function validateDistribution(items, received) {
  check(items.every((item, i) => item.position === i), "Thứ tự dòng không hợp lệ.");
  const total = BigInt(validateMoneyTotal(items.map(item => item.lineTotal)));
  const ranked = items.map(item => {
    const product = BigInt(item.lineTotal) * BigInt(received);
    return { item, extra: BigInt(item.allocatedRevenue) - (total ? product / total : 0n) };
  }).sort((a, b) => Number(b.extra - a.extra));
  const expected = allocateRevenue(ranked.map(r => r.item.lineTotal), received);
  check(ranked.every(({ item }, i) => item.allocatedRevenue === expected[i]), "Phân bổ doanh thu không khớp.");
}
