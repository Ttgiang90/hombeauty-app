import { today, now } from "../utils.js";
import { due, planFor, nextMonth, signed, spendingWarnings } from "./personal.js";
import { shiftDay } from "./report-period.js";

export const defaults = () => ({days:30, reserve:0, checks:[], carry:{}, offsets:{}});
const monthOf = date => date.slice(0,7);
const sum = rows => rows.reduce((n,e) => n + e.amount, 0);
const previous = month => monthOf(shiftDay(month + "-01", -1));

// Cache the immutable shop snapshot outside the keystroke path.
export function cashSource({transactions, expenses}) {
  const dates = new Map();
  function add(day, value) {
    dates.set(day, (dates.get(day) ?? 0) + value);
  }
  for (const e of transactions) if (!e.deletedAt) {
    add(e.businessDate, e.type === "refund" ? -e.receivedAmount : e.receivedAmount);
  }
  for (const e of expenses) if (!e.deletedAt) add(e.businessDate, -e.amount);
  return { dates, expenses };
}

function movement(book, source, start, end) {
  let net = 0;
  for (const [date, amount] of source.dates) if (date >= start && date <= end) net += amount;
  for (const e of book.entries) {
    if ((e.kind === "income" || e.kind === "expense") && e.date >= start && e.date <= end) net += signed(e);
  }
  return net;
}

export function cash(book, source, day = today()) {
  const anchor = book.fund?.checks.at(-1);
  if (!anchor || day < anchor.day) return null;
  // The declared amount already includes entries present on that day.
  // Earlier business dates are outside this reconciliation, even on late entry.
  const value = anchor.actual + movement(book, source, anchor.day, day) - anchor.baseline;
  return Number.isSafeInteger(value) ? value : null;
}

export function reconcile(book, source, actual, day = today()) {
  const prior = cash(book, source, day);
  book.fund ??= defaults();
  book.fund.checks.push({day, at:now(), actual, baseline:movement(book, source, day, day),
    difference:prior == null ? null : actual - prior});
}

export function carryEnabled(book, month) {
  const changes = book.fund?.carry ?? {};
  const key = Object.keys(changes).filter(k => k <= month).sort().at(-1);
  return changes[key] ?? false;
}

function included(book, day) {
  const excluded = new Set(book.bills.filter(b => b.inBudget === false).map(b => b.id));
  return book.entries.filter(e => e.kind === "expense" && e.date <= day && !excluded.has(e.bill));
}

// Only the original monthly cap is used to compute the following month's
// reduction. A reduction is not a transaction and cannot roll forward twice.
export function offset(book, month) {
  const prior = previous(month);
  const override = book.fund?.offsets[month];
  if (override != null) return override;
  if (!carryEnabled(book, prior)) return 0;
  const spent = sum(included(book, prior + "-31").filter(e => monthOf(e.date) === prior));
  return Math.max(0, spent - planFor(book, prior).budget);
}

export function protection(book, source, day = today()) {
  const month = monthOf(day);
  const plan = planFor(book, month);
  const { days, reserve } = book.fund ?? defaults();
  const through = shiftDay(day, days);
  const pending = due(book, monthOf(through), day, null, source.expenses)
    .filter(b => b.outstanding && b.required !== false);
  // Legacy bills without dates remain protected for their own month and arrears.
  const held = pending.filter(b => b.deadline ? b.deadline <= through : b.period <= month)
    .sort((a,b) => (a.deadline ?? a.period).localeCompare(b.deadline ?? b.period));
  const outstanding = list => list.reduce((n,b) => n + b.outstanding, 0);
  const protectedAmount = reserve + outstanding(held);
  const committed = outstanding(pending.filter(b => !b.shop && b.inBudget !== false && b.period <= month));
  const actual = cash(book, source, day);
  const free = actual === null ? null : actual - protectedAmount;
  const rows = included(book, day).filter(e => monthOf(e.date) === month);
  const budget = Math.max(0, plan.budget - offset(book, month));
  const spent = sum(rows);
  const remaining = budget - spent;
  const limit = Math.max(0, remaining - committed);
  const flexible = free === null ? null : Math.max(0, Math.min(free, limit));
  const shortage = free === null ? null : Math.max(0, -free);
  const length = Number(shiftDay(nextMonth(month) + "-01", -1).slice(-2));
  const elapsed = Number(day.slice(-2));
  const daily = Math.floor((flexible ?? limit) / (length - elapsed + 1));
  const required = new Set(book.bills.filter(b => b.required !== false).map(b => b.id));
  const essential = sum(rows.filter(e => e.essential || required.has(e.bill)));
  const discretionary = spent - essential;
  const allowance = Math.max(0, budget - essential - committed);
  const fast = discretionary > 0 && (discretionary * length > allowance * elapsed ||
    discretionary >= allowance * 0.9);
  const categoryWarnings = spendingWarnings(rows,plan,spent,true);
  const warnings = spendingWarnings(rows,{budget,limits:[]},spent).concat(categoryWarnings);
  const status = shortage || remaining < 0 ? "danger" : actual === null ? "unknown" : fast ? "fast" : "ok";
  return {budget, spent, remaining, daily, warnings, categoryWarnings, actual, protectedAmount, held, reserve, committed, flexible,
    free, limit, shortage, essential, discretionary, status, through};
}
