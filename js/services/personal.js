import { openDB, getById, guarded, writeFailure } from "../db.js";
import { nextRevision, today, formatMoney } from "../utils.js";
import { validateDate, validateMoney, validateId, validateRequiredText } from "../validation.js";

export const personalKey = "personalFinanceV1";
export const labels = {
  expense: "Ghi chi", income: "Ghi thu", fromStore: "Cửa hàng → Cá nhân",
  toStore: "Cá nhân → Cửa hàng", adjustment: "Đối chiếu"
};
export const emptyBook = () => ({
  opening: null, entries: [], plans: {}, bills: [],
  expense: ["Ăn uống", "Đi lại", "Nhà ở", "Khác"], income: ["Lương", "Khác"]
});
export const planFor = (book, month) => book.plans[month] ??
  { budget: 5000000, savings: 0, limits: [] };
export const due = (book, month) => book.bills.filter(b =>
  b.start === month || (b.repeat && b.start < month && (!b.end || b.end > month)));
export const signed = e => ["expense", "toStore"].includes(e.kind) ? -e.amount : e.amount;
export const transfers = (book, day) => book.entries.filter(e =>
  e.date === day && ["fromStore", "toStore"].includes(e.kind));

function check(ok) {
  if (!ok) throw Error("Dữ liệu tài chính cá nhân không hợp lệ");
}
function monthKey(month) {
  validateDate(month + "-01");
}
function unique(values) {
  check(Array.isArray(values) && new Set(values).size === values.length);
}
function name(value) {
  check(validateRequiredText(value, "Tên", 80) === value);
}

export function validatePersonal(row) {
  const book = row.value;
  check(row.key === personalKey && Number.isFinite(Date.parse(row.updatedAt)));
  if (book.opening !== null) validateMoney(book.opening, "Số dư", true);
  for (const type of ["income", "expense"]) {
    unique(book[type]);
    check(book[type].length);
    book[type].forEach(name);
  }
  check(book.plans && typeof book.plans === "object" && !Array.isArray(book.plans));
  for (const [month, plan] of Object.entries(book.plans)) {
    monthKey(month);
    validateMoney(plan.budget);
    validateMoney(plan.savings, "Tiết kiệm", true);
    unique(plan.limits.map(l => l.category));
    for (const limit of plan.limits) {
      check(book.expense.includes(limit.category));
      validateMoney(limit.amount);
    }
  }
  unique(book.bills.map(b => b.id));
  let commitments = 0n;
  for (const b of book.bills) {
    validateId(b.id);
    name(b.name);
    validateMoney(b.amount);
    commitments += BigInt(b.amount);
    monthKey(b.start);
    check(typeof b.repeat === "boolean");
    if (b.end != null) {
      monthKey(b.end);
      check(b.end > b.start);
    }
  }
  check(commitments <= BigInt(Number.MAX_SAFE_INTEGER));
  unique(book.entries.map(e => e.id));
  const paid = new Set();
  let magnitude = BigInt(book.opening ?? 0);
  for (const e of book.entries) {
    validateId(e.id);
    validateDate(e.date);
    check(Object.hasOwn(labels, e.kind));
    if (e.kind === "adjustment") check(book.opening !== null && Number.isSafeInteger(e.amount));
    else validateMoney(e.amount);
    magnitude += BigInt(Math.abs(e.amount));
    check(typeof e.note === "string" && e.note.length <= 200);
    if (["income", "expense"].includes(e.kind)) check(book[e.kind].includes(e.category));
    if (e.bill != null) {
      const month = e.date.slice(0, 7);
      const key = month + e.bill;
      check(e.kind === "expense" && due(book, month).some(b => b.id === e.bill));
      if (paid.has(key)) throw Error("Khoản này đã được thanh toán trong tháng.");
      paid.add(key);
    }
  }
  check(magnitude <= BigInt(Number.MAX_SAFE_INTEGER));
  return book;
}

export function totals(entries, kind) {
  return entries.filter(e => e.kind === kind).reduce((s, e) => s + e.amount, 0);
}

export function overview(book, day = today()) {
  const month = day.slice(0, 7);
  const plan = planFor(book, month);
  const rows = book.entries.filter(e => e.date.startsWith(month));
  const spent = totals(rows, "expense");
  const balance = book.opening === null ? null :
    book.entries.filter(e => e.date <= day).reduce((n, e) => n + signed(e), book.opening);
  const pending = due(book, month).filter(b => !rows.some(e => e.bill === b.id));
  const reserved = pending.reduce((s, b) => s + b.amount, 0);
  const remaining = plan.budget - spent;
  const available = balance === null ? null :
    Math.max(0, Math.min(remaining, balance - plan.savings) - reserved);
  const end = new Date(day);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const days = end.getUTCDate() - Number(day.slice(-2)) + 1;
  const warnings = [];
  function warn(label, amount, cap) {
    if (amount < cap * 0.9) return;
    const status = amount > cap ? "Vượt hạn mức " + formatMoney(amount - cap) :
      amount === cap ? "Đã hết hạn mức" : "Còn " + formatMoney(cap - amount) + " · Đã dùng ít nhất 90%";
    warnings.push(label + " · " + status);
  }
  warn("Ngân sách", spent, plan.budget);
  for (const l of plan.limits) warn(l.category, totals(rows.filter(e => e.category === l.category), "expense"), l.amount);
  return { balance, spent, remaining, reserved, pending, available, warnings,
    daily: available === null ? null : Math.floor(available / days) };
}

export async function loadPersonal() {
  const row = await getById("settings", personalKey);
  if (row) validatePersonal(row);
  return row ?? { key: personalKey, value: emptyBook(), updatedAt: null };
}

// Both views read the same transfer. Never create a salon sale or expense.
export async function savePersonal(previous, value) {
  const row = { key: personalKey, value, updatedAt: nextRevision(previous.updatedAt ? previous : null) };
  validatePersonal(row);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = guarded(db, ["settings"], "readwrite", reject);
    const store = tx.objectStore("settings");
    let failure;
    tx.oncomplete = () => resolve(row);
    tx.onabort = () => reject(failure || tx.error || Error("Không lưu được sổ cá nhân"));
    store.get(personalKey).onsuccess = ({ target }) => {
      try {
        if ((target.result?.updatedAt ?? null) !== previous.updatedAt) {
          throw Error("Sổ đã thay đổi. Mở lại Cá nhân để cập nhật.");
        }
        store.put(row);
      } catch (error) {
        failure = writeFailure(error);
        tx.abort();
      }
    };
  });
}
