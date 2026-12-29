import { validateMoney, validateId, ValidationError } from "../validation.js";

export const nonSale = row => row.type === "openingDebt" || row.type === "collection";
function requireDebt(ok) {
  if (!ok) throw new ValidationError("Kiểm tra khách hàng, giá chốt, ngày và số tiền thu nợ");
}

export function setAgreement(row, value) {
  if (value == null) delete row.agreedAmount;
  else row.agreedAmount = validateMoney(value,"Giá chốt");
  validateDebtRow(row);
}

export function validateDebtRow(row) {
  if (row.agreedAmount != null) {
    requireDebt(["service","card_sale"].includes(row.type) && row.customerId &&
      validateMoney(row.agreedAmount) > row.receivedAmount && row.agreedAmount <= row.subtotal);
  }
  if (row.type !== "collection") requireDebt(row.debtId == null);
  if (row.type !== "openingDebt") requireDebt(row.openingAmount == null);
  if (!nonSale(row)) return;
  requireDebt(row.customerId && row.isVisit === false && row.subtotal === 0 &&
    !row.appointmentId && !row.relatedTransactionId && !row.cardId && !row.cardUsageId && !row.giftId && !row.issuedGiftId);
  if (row.type === "collection") {
    validateId(row.debtId);
    validateMoney(row.receivedAmount);
  } else {
    requireDebt(row.receivedAmount === 0);
    validateMoney(row.openingAmount);
  }
}

// A refund returns money already received. It never reopens forgiven debt.
export function receivables(rows) {
  const accounts = new Map();
  for (const row of rows) {
    validateDebtRow(row);
    const amount = row.openingAmount ?? (row.agreedAmount == null ? 0 : row.agreedAmount-row.receivedAmount);
    if (amount) accounts.set(row.id,{source:row, amount, balance:amount, payments:[]});
  }
  for (const row of rows) if (row.type === "collection") {
    const account = accounts.get(row.debtId);
    requireDebt(account && account.source.customerId === row.customerId &&
      row.businessDate >= account.source.businessDate);
    if (row.deletedAt) continue;
    requireDebt(!account.source.deletedAt && row.receivedAmount <= account.balance);
    account.balance -= row.receivedAmount;
    account.payments.push(row);
  }
  return [...accounts.values()].filter(a=>!a.source.deletedAt);
}

export function debtTotals(rows, range) {
  let balance=0n, added=0n, collected=0n;
  for (const {source,amount,payments} of receivables(rows)) {
    if (!range || source.businessDate>range.end) continue;
    balance+=BigInt(amount);
    if (source.businessDate>=range.start) added+=BigInt(amount);
    for (const p of payments) if (p.businessDate<=range.end) {
      balance-=BigInt(p.receivedAmount);
      if (p.businessDate>=range.start) collected+=BigInt(p.receivedAmount);
    }
  }
  return {balance,added,collected};
}
