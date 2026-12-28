import { validateDate, validateId, validateMoney, validateRequiredText } from "../validation.js";

export const flowNames = {
  storeIn:"Thu cửa hàng sau hoàn tiền", storeOut:"Chi cửa hàng",
  income:"Thu cá nhân", expense:"Chi cá nhân", loan:"Vay thực nhận",
  payment:"Trả nợ", otherIn:"Thu khác", otherOut:"Chi khác"
};

export function movements(book) {
  const rows = [];
  for (const d of book.debts ?? []) if (d.received) {
    rows.push({key:"loan:"+d.id, date:d.date, value:d.amount, kind:"loan"});
  }
  for (const e of book.flows ?? []) {
    const value = e.kind === "otherIn" ? e.amount : -(e.amount + (e.fee ?? 0));
    rows.push({key:"flow:"+e.id, date:e.date, value, kind:e.kind});
  }
  return rows;
}

// Period totals include reconciled entries. Only the running balance excludes them.
export function breakdown(book, source, period) {
  const totals = Object.fromEntries(Object.keys(flowNames).map(key => [key,0]));
  for (const [day,rows] of source.records) if (day.startsWith(period)) {
    for (const row of rows) {
      if (row.key.startsWith("expense:")) totals.storeOut -= row.value;
      else totals.storeIn += row.value;
    }
  }
  for (const e of book.entries) if (e.date.startsWith(period) && ["income","expense"].includes(e.kind))
    totals[e.kind] += e.amount;
  for (const row of movements(book)) if (row.date.startsWith(period)) totals[row.kind] += Math.abs(row.value);
  return totals;
}

// Apply principal and fees separately to the earliest scheduled amounts.
// Recompute from receipts so undoing a payment also restores its reservation.
export function debtStates(book, day, through) {
  const byDebt = new Map();
  for (const row of book.flows ?? []) if (row.kind === "payment" && row.date <= day) {
    if (!byDebt.has(row.debt)) byDebt.set(row.debt,[]);
    byDebt.get(row.debt).push(row);
  }
  return (book.debts ?? []).filter(d => d.date <= day)
    .map(d => debtState(d,byDebt.get(d.id) ?? [],day,through));
}

function debtState(debt, payments, day, through) {
  let principal = payments.reduce((n,e) => n + e.amount,0);
  let fees = payments.reduce((n,e) => n + e.fee,0);
  const balance = debt.amount - principal;
  let unscheduled = balance;
  let held = 0;
  const schedule = debt.schedule.map(item => {
    const paid = Math.min(item.amount,principal);
    const feePaid = Math.min(item.fee,fees);
    principal -= paid;
    fees -= feePaid;
    unscheduled -= item.amount - paid;
    const outstanding = item.amount - paid + item.fee - feePaid;
    if (item.date <= through) held += outstanding;
    return {...item,paid,feePaid,outstanding};
  });
  const next = schedule.find(item => item.outstanding);
  if (debt.flexible) unscheduled=0;
  const status = !balance && !next ? "Đã trả hết" : next?.date < day ? "Quá hạn" :
    held ? "Sắp đến hạn" : "Đang trả";
  return {debt, balance, payments, schedule, next, held, status, unscheduled};
}

export function validateFlows(book) {
  const debts = new Map();
  const ids = new Set();
  let magnitude = 0n;
  function record(row) {
    validateId(row.id);
    validateDate(row.date);
    if (ids.has(row.id) || typeof row.note !== "string" || row.note.length > 500)
      throw Error("Mã hoặc ghi chú dòng tiền không hợp lệ.");
    ids.add(row.id);
    magnitude += BigInt(row.amount);
  }
  function parts(row) {
    validateMoney(row.amount,"Tiền gốc",true);
    validateMoney(row.fee,"Lãi/phí",true);
    validateMoney(row.amount + row.fee,"Tổng thanh toán");
    magnitude += BigInt(row.fee);
  }
  if (!Array.isArray(book.debts ?? []) || !Array.isArray(book.flows ?? [])) throw Error("Sổ nợ không hợp lệ.");
  for (const d of book.debts ?? []) {
    validateRequiredText(d.name,"Tên khoản nợ",80);
    validateMoney(d.amount,"Dư nợ");
    record(d);
    if (typeof d.received !== "boolean" || !Array.isArray(d.schedule)) throw Error("Lịch trả nợ không hợp lệ.");
    if (d.flexible != null && typeof d.flexible!=="boolean") throw Error("Kiểm tra loại nợ.");
    if (d.flexible && d.schedule.length) throw Error("Nợ linh hoạt không có lịch bắt buộc.");
    if (d.target != null) {
      validateMoney(d.target,"Dự định trả");
      validateDate(d.targetMonth+"-01");
      if (!d.flexible) throw Error("Kiểm tra mục tiêu trả nợ.");
    }
    // Existing balances may already be overdue when first recorded.
    let date = d.received ? d.date : "", left = d.amount;
    for (const item of d.schedule) {
      validateDate(item.date);
      parts(item);
      if (item.date < date) throw Error("Xếp các kỳ theo ngày đến hạn. Khoản vay mới chỉ đến hạn sau khi nhận.");
      date = item.date;
      left -= item.amount;
      if (left < 0) throw Error("Tổng gốc theo lịch vượt dư nợ ban đầu.");
    }
    debts.set(d.id,{date:d.date,left:d.amount});
  }
  for (const e of book.flows ?? []) {
    if (e.kind === "payment") {
      parts(e);
      const debt = debts.get(e.debt);
      if (!debt || e.date < debt.date) throw Error("Kiểm tra khoản nợ và ngày trả.");
      debt.left -= e.amount;
      if (debt.left < 0) throw Error("Tiền gốc vượt dư nợ còn lại.");
    } else {
      if (!["otherIn","otherOut"].includes(e.kind) || e.debt != null || e.fee != null)
        throw Error("Loại dòng tiền không hợp lệ.");
      validateMoney(e.amount);
    }
    record(e);
  }
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Tổng dòng tiền quá lớn.");
}
