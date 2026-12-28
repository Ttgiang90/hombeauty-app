import { movements, debtStates } from "./cashflow.js";
import { today, now } from "../utils.js";
import { due, planFor, nextMonth, signed, spendingWarnings } from "./personal.js";
import { shiftDay } from "./report-period.js";

export const defaults = () => ({days:30, reserve:0, checks:[], carry:{}, offsets:{}});
const monthOf = date => date.slice(0,7);
const sum = rows => rows.reduce((n,e) => n + e.amount, 0);
const previous = month => monthOf(shiftDay(month + "-01", -1));

// Cache the immutable shop snapshot outside the keystroke path.
export function cashSource({transactions, expenses}, fixed = []) {
  const dates = new Map();
  const records = new Map();
  function add(day, value, key, label, type) {
    dates.set(day, (dates.get(day) ?? 0) + value);
    if (!records.has(day)) records.set(day, []);
    records.get(day).push({key, value, label, type});
  }
  for (const e of transactions) if (!e.deletedAt) {
    if (e.type==="openingDebt") continue;
    const type = {collection:"Thu nợ",service:"Dịch vụ",card_sale:"Bán gói",refund:"Hoàn tiền"}[e.type];
    add(e.businessDate, e.type === "refund" ? -e.receivedAmount : e.receivedAmount,
      "transaction:" + e.id, type, e.type);
  }
  for (const e of expenses) if (!e.deletedAt) {
    add(e.businessDate, -e.amount, "expense:" + e.id, e.categoryNameSnapshot);
  }
  // A previously linked cost can later be reclassified as owner compensation.
  const ownerCosts = new Set(fixed.filter(item => item.kind === "owner").map(item => item.id));
  return { dates, expenses, records, ownerCosts };
}

const cashEntry = e => e.kind === "income" || e.kind === "expense";

// Reconciliation owns these flags. They never change a receipt, a bill link
// or an expense. Clone the anchor too, since preview uses a shallow book copy.
export function markIncluded(book, key, included) {
  const checks = book.fund.checks.slice();
  const anchor = checks.at(-1);
  const marked = new Set(anchor.marked);
  if (included) marked.add(key);
  else marked.delete(key);
  checks[checks.length-1] = {...anchor, marked:[...marked]};
  book.fund = {...book.fund,checks};
}

export function cash(book, source, day = today()) {
  const anchor = book.fund?.checks.at(-1);
  if (!anchor || day < anchor.day) return null;
  // Old checks used only a net baseline. New checks snapshot identifiers,
  // so editing/deleting an already reconciled record cannot move cash.
  const settled = new Set([...(anchor.known ?? []), ...(anchor.marked ?? [])]);
  let value = anchor.actual - (anchor.known ? 0 : anchor.baseline);
  for (const [date,amount] of source.dates) if (date > anchor.day && date <= day) value += amount;
  for (const row of source.records.get(anchor.day) ?? []) {
    if (!settled.has(row.key)) value += row.value;
  }
  for (const e of book.entries) {
    if (!cashEntry(e) || e.date < anchor.day || e.date > day) continue;
    if (e.date !== anchor.day || !settled.has("personal:" + e.id)) value += signed(e);
  }
  for (const row of movements(book)) {
    if (row.date < anchor.day || row.date > day) continue;
    if (row.date !== anchor.day || !settled.has(row.key)) value += row.value;
  }
  return Number.isSafeInteger(value) ? value : null;
}

export function reconcile(book, source, actual, day = today()) {
  const prior = cash(book, source, day);
  book.fund ??= defaults();
  const known = (source.records.get(day) ?? []).map(row => row.key);
  for (const e of book.entries) if (cashEntry(e) && e.date === day) known.push("personal:" + e.id);
  for (const row of movements(book)) if (row.date === day) known.push(row.key);
  book.fund.checks.push({day, at:now(), actual, known, baseline:0,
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
    .filter(b => b.outstanding && b.required !== false && !(b.shop && source.ownerCosts?.has(b.source)));
  // Legacy bills without dates remain protected for their own month and arrears.
  const held = pending.filter(b => b.deadline ? b.deadline <= through : b.period <= month)
    .sort((a,b) => (a.deadline ?? a.period).localeCompare(b.deadline ?? b.period));
  const outstanding = list => list.reduce((n,b) => n + b.outstanding, 0);
  // Legacy plans treated savings as already separate from the shared balance.
  const savingsHeld = plan.savingsInFund ? plan.savings : 0;
  const debts = debtStates(book,day,through);
  const tiers = [
    reserve + outstanding(held.filter(b => b.shop)),
    outstanding(held.filter(b => !b.shop)),
    debts.reduce((n,d) => n + d.held,0)
  ];
  const protectedAmount = savingsHeld + tiers.reduce((n,amount) => n + amount,0);
  const committed = outstanding(pending.filter(b => !b.shop && b.inBudget !== false && b.period <= month));
  const actual = cash(book, source, day);
  let available = actual === null ? null : Math.max(0,actual - savingsHeld);
  const gaps = tiers.map(amount => {
    if (available === null) return null;
    const gap = Math.max(0,amount - available);
    available = Math.max(0,available - amount);
    return gap;
  });
  const free = actual === null ? null : actual - protectedAmount;
  const rows = included(book, day).filter(e => monthOf(e.date) === month);
  const budget = Math.max(0, plan.budget - offset(book, month));
  const spent = sum(rows);
  const remaining = budget - spent;
  const budgetShortage = Math.max(0, committed - Math.max(0, remaining));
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
  const provisional = debts.some(d => d.unscheduled > 0);
  const status = shortage || budgetShortage || remaining < 0 ? "danger" : actual === null ? "unknown" : fast ? "fast" : provisional ? "provisional" : "ok";
  return {provisional, debts, tiers, gaps, budget, budgetShortage, savingsHeld, spent, remaining, daily, warnings, categoryWarnings, actual, protectedAmount, held, reserve, committed, flexible,
    free, limit, shortage, essential, discretionary, status, through};
}
