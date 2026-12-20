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
// A plan takes effect until the next explicit change. Never write on read.
export function planFor(book, month) {
  const effective = Object.keys(book.plans).filter(key => key <= month).sort().at(-1);
  return effective ? structuredClone(book.plans[effective]) : { budget: 5000000, savings: 0, limits: [] };
}

// Older entries implicitly paid the occurrence in their transaction month.
export const paymentMonth = entry => entry.billMonth ?? entry.date.slice(0, 7);
export const billKey = (id, month) => month + id;

function occurs(b, month) {
  return b.start === month || (b.repeat && b.start < month && (!b.end || month < b.end));
}

export function nextMonth(month) {
  const date = new Date(month + "-01");
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}

// Derive outstanding occurrences from the original schedule. A late payment
// never changes a previous month's closing reserve or creates another bill.
export function due(book, month, through = month + "-31", excludeId) {
  const payments = new Map();
  for (const e of book.entries) {
    if (!e.bill || e.id === excludeId || e.date > through) continue;
    const key = billKey(e.bill, paymentMonth(e));
    payments.set(key, (payments.get(key) ?? 0) + e.amount);
  }
  const result = [];
  for (const b of book.bills) {
    for (let period = b.start; period <= month && occurs(b, period); period = nextMonth(period)) {
      const key = billKey(b.id, period);
      const paid = payments.get(key) ?? 0;
      const outstanding = Math.max(0, b.amount - paid);
      if (outstanding || period === month) result.push({ ...b, period, key, paid, outstanding });
      if (!b.repeat || period === month) break;
    }
  }
  return result;
}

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
  const paid = new Map();
  const schedules = new Map(book.bills.map(b => [b.id, b]));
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
    if (e.billMonth != null) check(e.bill != null);
    if (e.bill != null) {
      const month = paymentMonth(e);
      monthKey(month);
      const bill = schedules.get(e.bill);
      check(e.kind === "expense" && bill && month <= e.date.slice(0, 7) && occurs(bill, month));
      const key = billKey(e.bill, month);
      const prior = paid.get(key) ?? 0;
      // A single legacy expense could exceed the estimate. Keep it readable.
      if ((prior || e.billMonth != null) && e.amount > bill.amount - prior) {
        throw Error("Tổng thanh toán vượt số tiền phải trả của kỳ này.");
      }
      paid.set(key, prior + e.amount);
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
  const rows = book.entries.filter(e => e.date.startsWith(month) && e.date <= day);
  const spent = totals(rows, "expense");
  const balance = book.opening === null ? null :
    book.entries.filter(e => e.date <= day).reduce((n, e) => n + signed(e), book.opening);
  const pending = due(book, month, day).filter(b => b.outstanding > 0);
  const reserved = pending.reduce((s, b) => s + b.outstanding, 0);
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
