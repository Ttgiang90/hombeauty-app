import { today, formatDate, nextRevision } from "../utils.js";
import { validateDate, validateQuantity, validateEnum, validateId, validateRequiredText, ValidationError } from "../validation.js";
import { openDB } from "../db.js";

export const benefitKey = "benefitsV1";
export const emptyBenefits = () => ({templates:[], gifts:[], reminders:[]});
export const benefits = data => data.settings?.find(s => s.key === benefitKey)?.value ?? emptyBenefits();

export function totalSessions(purchased, bonus) {
  return validateQuantity(
    validateQuantity(purchased, "Lượt mua") +
    validateQuantity(bonus, "Lượt tặng", true),
    "Tổng lượt"
  );
}

export function calculateCardSummary(card, usages, date = today()) {
  validateDate(date);
  validateEnum(card.status, ["active", "cancelled"], "Trạng thái");
  if (card.expiryDate != null) validateDate(card.expiryDate);

  const total = totalSessions(card.purchasedSessions, card.bonusSessions);
  let used = validateQuantity(card.openingUsedSessions, "Lượt cũ", true);
  for (const usage of usages) {
    if (usage.cardId !== card.id || usage.deletedAt) continue;
    used = validateQuantity(
      used + validateQuantity(usage.sessionsUsed, "Lượt sử dụng"),
      "Đã dùng"
    );
  }
  const remaining = validateQuantity(total - used, "Còn lại", true);
  let effectiveStatus = "active";
  if (card.status === "cancelled") effectiveStatus = "cancelled";
  else if (card.locked) effectiveStatus = "locked";
  else if (!remaining) effectiveStatus = "exhausted";
  else if (card.expiryDate && date > card.expiryDate) effectiveStatus = "expired";

  return {
    totalSessions: total, usedSessions: used,
    remainingSessions: remaining, effectiveStatus
  };
}

const fail = message => { throw new ValidationError(message); };
export function expiryFrom(date,days) {
  if (days == null) return null;
  validateDate(date);
  if (!Number.isInteger(days) || days < 1 || days > 36500) fail("Thời hạn từ 1 đến 36.500 ngày");
  const end = new Date(date);
  end.setUTCDate(end.getUTCDate()+days);
  if (end.getUTCFullYear()>9999) fail("Kiểm tra ngày hết hạn");
  return end.toISOString().slice(0,10);
}
export const daysLeft = (card,day=today()) => card.expiryDate ? (Date.parse(card.expiryDate)-Date.parse(day))/86400000 : Infinity;
export function deadlineLabel(card) {
  const days = daysLeft(card);
  return !card.expiryDate ? "Không giới hạn" : "Hạn " + formatDate(card.expiryDate) + " · " +
    (days < 0 ? "Đã hết hạn" : days ? "Còn " + days + " ngày" : "Hết hạn hôm nay");
}
export const expiring = card => card.effectiveStatus === "active" && daysLeft(card) > 0 && daysLeft(card) <= (card.warnDays ?? 3);
export function validateOffer(g) {
  validateId(g.id);
  validateRequiredText(g.name,"Tên quà",120);
  validateRequiredText(g.serviceNameSnapshot,"Quyền lợi",160);
  validateId(g.serviceId,"Dịch vụ",g.extra);
  validateId(g.groupId,"Nhóm",true);
  validateQuantity(g.purchasedSessions,"Số lượt");
  validateQuantity(g.immediate,"Dùng ngay",true);
  if (g.immediate > g.purchasedSessions || typeof g.extra !== "boolean") fail("Kiểm tra số lượt dùng ngay");
  if (g.days != null) expiryFrom("2000-01-01",g.days);
  for (const n of [g.careDays,g.warnDays]) if (n !== null && (!Number.isInteger(n)||n<0||n>36500)) fail("Kiểm tra số ngày nhắc");
  for (const field of ["conditions","note"]) if (typeof g[field] !== "string" || g[field].length>1000) fail("Kiểm tra điều kiện và ghi chú");
}

// Linked grants and redemptions follow the live transaction, never a mutable
// counter. A full refund withdraws its grant but leaves delivered visits intact.
export function giftRows(data,day=today(),includeVoid=false) {
  const {gifts} = benefits(data);
  if (!gifts.length) return [];
  const byId = new Map(), uses = new Map(), refunds = new Map();
  for (const row of data.transactions) {
    byId.set(row.id,row);
    if (row.deletedAt) continue;
    if (row.type === "refund") refunds.set(row.relatedTransactionId,(refunds.get(row.relatedTransactionId)||0)+row.receivedAmount);
    if (row.giftId) {
      if (!uses.has(row.giftId)) uses.set(row.giftId,[]);
      uses.get(row.giftId).push(row);
    }
  }
  const result = [];
  for (const gift of gifts) {
    const sale = byId.get(gift.issueId);
    const voided = !!sale && (!!sale.deletedAt || (sale.receivedAmount>0 && refunds.get(sale.id) >= sale.receivedAmount));
    const history = uses.get(gift.id) ?? [];
    if (voided && history.length) fail("Quà đã được sử dụng. Cần hoàn tác lượt dùng trước khi thu hồi quà.");
    if (voided && !includeVoid) continue;
    const usages = history.map(row=>({cardId:gift.id,businessDate:row.businessDate,transactionId:row.id,sessionsUsed:row.giftSessions ?? 1}));
    if (gift.immediate) usages.push({cardId:gift.id,businessDate:gift.purchaseDate,transactionId:gift.issueId,sessionsUsed:gift.immediate});
    for (const u of usages) if (u.businessDate < gift.purchaseDate || (gift.expiryDate && u.businessDate > gift.expiryDate))
      fail("Ngày dùng quà ngoài thời hạn.");
    const summary = calculateCardSummary(gift,usages,day);
    result.push({...gift,...summary,usages,voided,issueType:sale?.type});
  }
  return result;
}

export function validateBenefits(data) {
  const {templates,gifts,reminders} = benefits(data);
  const ids = new Set();
  const owners = new Set(data.customers.map(c=>c.id));
  const txs = new Map(data.transactions.map(t=>[t.id,t]));
  const byId = new Map(gifts.map(g=>[g.id,g]));
  for (const g of [...templates,...gifts]) {
    validateOffer(g);
    if (ids.has(g.id)) fail("Quà đã lưu");
    ids.add(g.id);
  }
  const sales = new Map((data.cards ?? []).map(c=>[c.id,txs.get(c.saleTransactionId)]));
  for (const g of gifts) {
    validateDate(g.purchaseDate);
    if (!owners.has(g.customerId) || g.bonusSessions !== 0 || g.openingUsedSessions !== 0 ||
        (g.expiryDate && validateDate(g.expiryDate)<g.purchaseDate)) fail("Quà không hợp lệ");
    if (g.issueId || g.immediate) {
      const t = txs.get(g.issueId);
      if (!t || t.issuedGiftId!==g.id || t.businessDate!==g.purchaseDate || t.customerId!==g.customerId ||
          (g.immediate && t.type!=="service")) fail("Kiểm tra liên kết phát hành quà");
    }
  }
  for (const t of data.transactions) {
    if (t.giftSessions!=null) {
      validateQuantity(t.giftSessions);
      if (!t.giftId) fail("Thiếu quà đã dùng.");
    }
    if (!t.giftId && !t.issuedGiftId) continue;
    const g = byId.get(t.giftId);
    const issued = byId.get(t.issuedGiftId);
    if (!["service","card_sale"].includes(t.type) ||
        (t.giftId && (t.type!=="service" || !g || g.customerId!==t.customerId || g.issueId===t.id)) ||
        (t.issuedGiftId && issued?.issueId!==t.id)) fail("Kiểm tra liên kết quà và khách hàng.");
    if (!t.deletedAt && !t.receivedAmount && (g?.extra || (issued?.immediate && issued.extra))) {
      const issuer = txs.get(g?.issueId);
      if (g?.extra && !issued?.immediate && issuer?.type==="card_sale" && issuer.receivedAmount &&
          !issuer.deletedAt && t.businessDate===issuer.businessDate && t.giftSessions) continue;
      const sale = sales.get(t.cardId);
      if (!t.cardUsageId || !sale?.receivedAmount || sale.deletedAt || sale.customerId!==t.customerId)
        fail("Quyền lợi bổ sung cần dịch vụ có phí hoặc gói đã trả trước.");
    }
  }
  for (const row of data.appointments ?? []) {
    if (row.plannedGiftId && !byId.has(row.plannedGiftId)) fail("Thiếu quà dự kiến trong lịch hẹn");
  }
  for (const r of reminders) {
    validateId(r.id);
    validateId(r.customerId);
    validateRequiredText(r.stage);
    if (r.until != null) validateDate(r.until);
    if (!Number.isFinite(Date.parse(r.at))) fail("Mốc nhắc không hợp lệ");
  }
  giftRows(data);
}

function persist(tx,data,value) {
  const old = data.settings.find(s=>s.key===benefitKey);
  tx.objectStore("settings").put({key:benefitKey,value,updatedAt:nextRevision(old)});
}
export function grant(value,offer,customerId,date,issueId=null) {
  const gift = {...offer,customerId,issueId,purchaseDate:date,expiryDate:expiryFrom(date,offer.days),
    bonusSessions:0,openingUsedSessions:0,status:"active",updatedAt:nextRevision(null)};
  value.gifts.push(gift);
  return gift;
}

export function applyBenefits(tx,data,record,input={},previous=null) {
  for (const key of ["giftId","issuedGiftId","giftName","issuedGiftName"]) {
    if (previous?.[key]) record[key] = previous[key];
  }
  const redeem=input.giftId && !previous?.giftId && !record.deletedAt;
  if (redeem) record.giftId = validateId(input.giftId);
  if (!record.giftId && !input.grant && !record.issuedGiftId) return;
  if (!record.customerId) fail("Chọn hồ sơ khách để dùng quà");
  const value = benefits(data);
  const adding = input.grant && !previous?.issuedGiftId;
  if (adding && previous && (record.type!=="service" || previous.deletedAt ||
      record.customerId!==previous.customerId || record.businessDate!==previous.businessDate))
    fail("Giữ nguyên khách và ngày hóa đơn khi bổ sung quà.");
  if (adding) {
    record.issuedGiftName = input.grant.name;
    record.issuedGiftId = grant(value,input.grant,record.customerId,record.businessDate,record.id).id;
    persist(tx,data,value);
    data.settings=[...data.settings.filter(s=>s.key!==benefitKey),{key:benefitKey,value}];
  }
  if (redeem) record.giftName = value.gifts.find(g=>g.id===record.giftId)?.name;
  if (record.issuedGiftId && previous && record.businessDate!==previous.businessDate)
    fail("Không thể đổi ngày phát hành quà đã liên kết.");
  const projected = {...data,settings:[{key:benefitKey,value}],
    transactions:data.transactions.filter(t=>t.id!==record.id).concat(record)};
  if (record.giftId && !record.deletedAt && (redeem || previous?.deletedAt)) {
    const g = giftRows(data,record.businessDate).find(g=>g.id===record.giftId);
    if (!g || g.effectiveStatus!=="active" || g.purchaseDate>record.businessDate ||
        (input.giftRevision && input.giftRevision!==g.updatedAt)) fail("Quà không còn khả dụng hoặc đã thay đổi.");
  }
  validateBenefits(projected);
  if (previous && (adding || redeem)) return value.gifts.filter(g=>
    (redeem && g.id===record.giftId) || (adding && g.id===record.issuedGiftId && g.immediate));
  if (!previous) return value.gifts.filter(g=>g.id===record.giftId ||
    (g.id===record.issuedGiftId && g.immediate));

}

export async function readBenefits(day=today()) {
  const db = await openDB();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(["settings","transactions"]);
    const state = tx.objectStore("settings").get(benefitKey);
    state.onsuccess = () => {
      const value = state.result?.value ?? emptyBenefits();
      if (!value.gifts.length) return resolve({...value,rows:[]});
      const req = tx.objectStore("transactions").getAll();
      req.onsuccess = () => {
        try { resolve({...value,rows:giftRows({settings:[state.result],transactions:req.result},day)}); }
        catch(error) { reject(error); }
      };
    };
    tx.onabort = () => reject(tx.error);
  });
}

// Re-read under the same serialized writer as the two financial entry forms.
export function changeBenefits(atomic, change) {
  return atomic(["settings","transactions","customers","cards","cardUsages"],[],(tx,data)=>{
    const value = benefits(data);
    const result = change(value,data);
    validateBenefits({...data,settings:[{key:benefitKey,value}]});
    persist(tx,data,value);
    return result;
  });
}

export function careStage(card, day=today()) {
  if (card.purchaseDate>day || !card.remainingSessions ||
      !["active","expired"].includes(card.effectiveStatus)) return null;
  if (card.expiryDate && day>card.expiryDate) return "expired:"+card.expiryDate;
  if (day===card.expiryDate) return "today:"+day;
  if (daysLeft(card,day) <= (card.warnDays ?? 3)) return "expiry:"+card.expiryDate;
  if (card.careDays!=null && daysLeft({expiryDate:day},card.purchaseDate)>=card.careDays)
    return "care:"+card.careDays;
  return "unused";
}

export function careTask(card,reminders,day=today()) {
  const stage=careStage(card,day);
  const marks=reminders.filter(r=>r.id===card.id && r.customerId===card.customerId);
  const done=marks.some(r=>r.stage===stage && !r.until);
  const later=marks.find(r=>r.stage===stage && r.until>day)?.until;
  const history=marks.filter(r=>!r.until);
  return {stage,history,done,later,pending:!!stage && stage!=="unused" && !done && !later};
}
