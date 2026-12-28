import { openDB } from "../db.js";
import { CONFIG } from "../config.js";

export const tables = Object.freeze({
  transactions: "Giao dịch", transactionItems: "Chi tiết dịch vụ",
  expenses: "Chi phí", customers: "Khách hàng",
  cards: "Gói", cardUsages: "Lịch sử sử dụng gói"
});

const links = {
  transactions: ["cards"], transactionItems: ["transactions"],
  cards: ["transactionItems"], cardUsages: ["transactions", "transactionItems"]
};
const types = { openingDebt:"Nợ cũ", collection:"Thu nợ", service: "Dịch vụ", card_sale: "Bán thẻ", refund: "Hoàn tiền" };
const service = {
  groupId: "ID nhóm dịch vụ", groupNameSnapshot: "Nhóm dịch vụ",
  serviceId: "ID dịch vụ", serviceNameSnapshot: "Tên dịch vụ",
  variantId: "ID biến thể", variantNameSnapshot: "Tên biến thể"
};
const date = { businessDate: "Ngày kinh doanh" };
const customer = { customerId: "ID khách hàng" };
const visit = { transactionId: "ID giao dịch", ...date, ...customer,
  parentDeletedAt: "Giao dịch xóa lúc" };
const columns = {
  transactions: {
    ...date, kind: "Loại giao dịch", ...customer, appointmentId: "ID lịch hẹn",
    relatedTransactionId: "ID giao dịch gốc", cardId: "ID thẻ", cardUsageId: "ID lượt dùng thẻ",
    debtId:"ID khoản nợ", agreedAmount:"Giá chốt (VND)", openingAmount:"Nợ cũ (VND)",
    subtotal: "Tổng giá (VND)", receivedAmount: "Số tiền gốc (VND)",
    net: "Thu ròng (VND)", visits: "Lượt đến", split: "Phân bổ hoàn theo ID dòng (VND)"
  },
  transactionItems: {
    ...visit, kind: "Loại giao dịch", revision: "Phiên bản dòng", position: "Vị trí",
    ...service, cardUsageId: "ID lượt dùng thẻ", isUpgradeSurcharge: "Phụ thu nâng cấp",
    quantity: "Số lượng", unitPrice: "Đơn giá (VND)", lineTotal: "Thành tiền (VND)",
    allocatedRevenue: "Phân bổ gốc (VND)"
  },
  expenses: { ...date, categoryId: "ID danh mục", categoryNameSnapshot: "Danh mục chi phí", amount: "Chi phí (VND)" },
  customers: { name: "Tên khách hàng", phone: "Số điện thoại", isKnownCustomer: "Khách quen (thủ công)",
    zalo: "Zalo", facebook: "Facebook", phoneChannel: "Kênh điện thoại", other: "Kênh khác", reminder: "Gợi nhớ" },
  cards: {
    saleTransactionId: "ID giao dịch bán thẻ", ...customer, ...service,
    purchaseDate: "Ngày mua", expiryDate: "Ngày hết hạn", purchasedSessions: "Lượt mua",
    bonusSessions: "Lượt tặng", openingUsedSessions: "Lượt đã dùng đầu kỳ",
    isTransferred: "Thẻ chuyển sang", status: "Trạng thái thẻ"
  },
  cardUsages: { ...visit, cardId: "ID thẻ", ...service, sessionsUsed: "Lượt sử dụng",
    restoreBlockedReason: "Lý do chặn khôi phục" }
};

function cell(value) {
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Có" : "Không";
  let text = String(value ?? "");
  if (/^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－])/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function project(table, data) {
  const sales = new Map(table === "transactions" ? data.cards.map(r => [r.saleTransactionId, r.id]) : []);
  const parents = new Map(table !== "transactions" && data.transactions ? data.transactions.map(r => [r.id, r]) : []);
  const items = new Map();
  const linkedItems = table === "cards" || table === "cardUsages" ? data.transactionItems : [];
  for (const item of linkedItems) {
    if (!item.deletedAt && (table === "cards" || item.cardUsageId && !item.isUpgradeSurcharge))
      items.set(item.transactionId, item);
  }
  return row => {
    const tx = parents.get(row.transactionId);
    const item = items.get(row.saleTransactionId ?? row.transactionId);
    const common = { ...row, state: row.deletedAt ? "Đã xóa" : "Chưa xóa" };
    switch (table) {
      case "transactions":
        return { ...common, kind: types[row.type], cardId: row.cardId ?? sales.get(row.id),
          net: row.deletedAt ? 0 : row.type === "refund" ? -row.receivedAmount : row.receivedAmount,
          visits: !row.deletedAt && row.type === "service" && row.isVisit ? 1 : 0,
          split: row.allocations && JSON.stringify(row.allocations) };
      case "transactionItems":
        return { ...common, kind: types[tx?.type], customerId: tx?.customerId,
          businessDate: tx?.businessDate, parentDeletedAt: tx?.deletedAt,
          revision: row.deletedAt ? "Lưu trữ sau chỉnh sửa" : "Hiện hành" };
      case "customers":
        for (const channel of row.channels ?? []) {
          common[channel.type === "phone" ? "phoneChannel" : channel.type] = channel.accountName || "Có";
        }
        return common;
      case "cards":
        return { ...common, groupNameSnapshot: item?.groupNameSnapshot };
      case "cardUsages":
        return { ...common, customerId: tx?.customerId, parentDeletedAt: tx?.deletedAt,
          groupId: item?.groupId, groupNameSnapshot: item?.groupNameSnapshot };
      default: return common;
    }
  };
}

export function csvName(table, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CONFIG.TIMEZONE, hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const stamp = `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
  return `hombeauty-${table}-${stamp}.csv`;
}

export async function createCsv(table, provider = openDB) {
  if (!Object.hasOwn(tables, table)) throw Error("Bảng không hợp lệ");
  const db = await provider();
  const stores = [table, ...(links[table] ?? [])];
  const data = await new Promise((resolve, reject) => {
    const snapshot = {};
    const tx = db.transaction(stores, "readonly");
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(snapshot);
    for (const name of stores) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { snapshot[name] = request.result; };
    }
  });
  const fields = { id: "ID", ...columns[table], note: "Ghi chú", state: "Trạng thái bản ghi",
    createdAt: "Tạo lúc", updatedAt: "Cập nhật lúc", deletedAt: "Xóa lúc" };
  const keys = Object.keys(fields);
  const convert = project(table, data);
  const lines = [Object.values(fields).map(cell).join(",")];
  for (const record of data[table]) {
    const row = convert(record);
    lines.push(keys.map(key => cell(row[key])).join(","));
  }
  const file = new File(["\uFEFF", lines.join("\r\n"), "\r\n"], csvName(table), { type: "text/csv;charset=utf-8" });
  return { file, count: data[table].length };
}
