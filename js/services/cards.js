import { setAgreement, receivables } from "./receivables.js";
import { totalSessions, calculateCardSummary, applyBenefits, validateBenefits } from "./benefits.js";
export { calculateCardSummary };
import { rankStores, requestRankState } from "./rank-settings.js";
import { customerRanks, isProfileVisit } from "./ranks.js";
import { assistantKey, assistantView, cardText, defaults } from "../assistant.js";
import { syncAppointment } from "./appointment-link.js";
import { openDB } from "../db.js";
import { operationKey, createId, now, today, formatDate } from "../utils.js";
import {
  ValidationError, validateDate, validateId, validateMoney,
  validateMoneyTotal, validateOptionalText, validateQuantity, validateEnum, validateBoolean
} from "../validation.js";
import {
  appendGiftLines, allocateRevenue, validateRevenue, calculateLineTotal, createFinanceWriter, validateCustomerLink
} from "./finance.js";

// Older JSON can omit optional fields. Compare absent variants without
// changing the stored snapshot (including its distinction from explicit null).
export function sameService(a, b) {
  return a.serviceId === b.serviceId && (a.variantId ?? null) === (b.variantId ?? null);
}

export function sameServiceSnapshot(a, b) {
  return sameService(a, b) && a.serviceNameSnapshot === b.serviceNameSnapshot &&
    (a.variantNameSnapshot ?? null) === (b.variantNameSnapshot ?? null);
}

function hasExternalLink(data, record) {
  return record.relatedTransactionId ||
    data.transactions.some(row => row.relatedTransactionId === record.id && !(row.type === "refund" && row.deletedAt));
}

function readUsage(data, id, expected) {
  const transaction = data.transactions.find(row => row.id === id);
  if (!transaction || !expected || transaction.updatedAt !== expected) {
    throw new ValidationError("Giao dịch đã thay đổi. Vui lòng tải lại.");
  }
  const usages = data.cardUsages.filter(row => row.transactionId === id);
  const [usage] = usages;
  const items = data.transactionItems.filter(row => row.transactionId === id && !row.deletedAt)
    .sort((a, b) => a.position - b.position);
  if (hasExternalLink(data, transaction) ||
      data.cards.some(row => row.saleTransactionId === id) || usages.length !== 1 ||
      data.transactions.some(row => row.id !== id && row.cardUsageId === usage.id) ||
      data.transactionItems.some(row => row.transactionId !== id && row.cardUsageId === usage.id)) {
    throw new ValidationError("Liên kết sử dụng gói không hợp lệ");
  }
  validateUsageSet(transaction, usage, items);
  return { transaction, items, usage };
}

// Callers check reverse links and supply only the current lines in position order.
export function validateUsageSet(transaction, usage, items) {
  const [covered, ...paid] = items;
  // A previous edit may have archived whole sets of lines. Only the latest
  // set is live, including while the transaction is in the trash.
  const matches = row => sameServiceSnapshot(row, covered);
  if (transaction.type !== "service" || transaction.isVisit !== true ||
      !usage.id || usage.id !== transaction.cardUsageId || usage.transactionId !== transaction.id ||
      usage.cardId !== transaction.cardId || usage.businessDate !== transaction.businessDate ||
      usage.note !== transaction.note || usage.deletedAt !== transaction.deletedAt ||
      usage.updatedAt !== transaction.updatedAt ||
      !covered || !covered.serviceId || !covered.serviceNameSnapshot ||
      covered.cardUsageId !== usage.id || covered.quantity !== usage.sessionsUsed ||
      !matches(usage) || covered.unitPrice !== 0 || covered.allocatedRevenue !== 0 || covered.isUpgradeSurcharge ||
      items.some((row, index) => row.position !== index || !row.serviceId ||
        !row.serviceNameSnapshot || row.updatedAt !== covered.updatedAt ||
        row.lineTotal !== calculateLineTotal(row.quantity, row.unitPrice)) ||
      paid.some((row, index) => row.cardUsageId || (row.isUpgradeSurcharge &&
        (index !== 0 || row.quantity !== 1 || !row.unitPrice || !matches(row) ||
          row.groupId !== covered.groupId || row.groupNameSnapshot !== covered.groupNameSnapshot)))) {
    throw new ValidationError("Liên kết sử dụng gói không hợp lệ");
  }
  const totals = paid.map(row => row.lineTotal);
  validateRevenue(paid, transaction.receivedAmount);
  if (validateMoneyTotal(totals) !== transaction.subtotal) {
    throw new ValidationError("Doanh thu giao dịch gói không nhất quán");
  }
}

export function validateRefundUsage(data, source) {
  readUsage(data, source.id, source.updatedAt);
  const card = data.cards.find(row => row.id === source.cardId);
  if (!card || card.deletedAt || card.customerId !== source.customerId) {
    throw new ValidationError("Liên kết chủ gói không hợp lệ");
  }
  readSale(data, card);
}

export function validateCardScope(card) {
  if (Object.hasOwn(card, "locked")) validateBoolean(card.locked, "Khóa gói");
  if (card.status !== "active" || card.isTransferred !== false || card.openingUsedSessions !== 0) {
    throw new ValidationError("Chưa hỗ trợ gói chuyển tiếp, lượt cũ hoặc hủy gói");
  }
}

const blockedReason = changes => "Không thể khôi phục vì thẻ đã đổi " + changes.join(" và ");
const reasons = [["chủ thẻ"], ["dịch vụ hoặc biến thể"], ["chủ thẻ", "dịch vụ hoặc biến thể"]].map(blockedReason);

export function validateBlockedUsage(usage) {
  if (usage.restoreBlockedReason != null && (!usage.deletedAt || !reasons.includes(usage.restoreBlockedReason))) {
    throw new ValidationError("Lý do chặn khôi phục lượt gói không hợp lệ");
  }
}

function readSale(data, card) {
  validateCardScope(card);
  const cardId = card.id;
  const { customerId, saleTransactionId } = card;
  validateId(customerId, "Chủ gói");
  validateCustomerLink(customerId, data.customers);
  validateId(saleTransactionId, "Giao dịch bán");
  const sale = data.transactions.find(row => row.id === saleTransactionId);
  const lines = data.transactionItems.filter(row => row.transactionId === saleTransactionId && !row.deletedAt);
  const [original] = lines;
  if (!sale || sale.updatedAt !== card.updatedAt || (sale.deletedAt ?? null) !== (card.deletedAt ?? null) || sale.isVisit !== false || sale.cardId || sale.cardUsageId ||
      sale.appointmentId || data.appointments.some(row => row.transactionId === sale.id) ||
      hasExternalLink(data, sale) || lines.length !== 1 || original.cardUsageId ||
      original.isUpgradeSurcharge || original.unitPrice !== original.lineTotal ||
      data.cardUsages.some(row => row.transactionId === saleTransactionId) ||
      sale.type !== "card_sale" || sale.customerId !== customerId ||
      sale.businessDate !== card.purchaseDate ||
      !sameServiceSnapshot(original, card) ||
      original.groupId !== card.groupId || original.quantity !== 1 ||
      original.lineTotal !== sale.subtotal || original.allocatedRevenue !== sale.receivedAmount ||
      data.cards.some(row => row.id !== cardId && row.saleTransactionId === saleTransactionId)) {
    throw new ValidationError("Liên kết bán gói không hợp lệ");
  }
  validateMoney(sale.subtotal, "Giá bán", true);
  validateMoney(sale.receivedAmount, "Thực thu", true);
  // The balance must not rely on an orphaned usage or omit a linked visit.
  const visits = new Map(data.transactions.filter(row => row.cardId === cardId)
    .map(row => [row.id, row]));
  for (const usage of data.cardUsages) {
    if (usage.cardId !== cardId) continue;
    validateBlockedUsage(usage);
    const visit = visits.get(usage.transactionId);
    if (!visit || visit.cardUsageId !== usage.id || (visit.customerId !== customerId && !(usage.deletedAt && usage.restoreBlockedReason)) ||
        (!usage.deletedAt && usage.restoreBlockedReason) ||
        visit.deletedAt !== usage.deletedAt || visit.businessDate !== usage.businessDate) {
      throw new ValidationError("Liên kết lịch sử gói không hợp lệ");
    }
    visits.delete(visit.id);
  }
  if (visits.size) throw new ValidationError("Thiếu lịch sử sử dụng gói");
  return { sale, original };
}

// A converted invoice keeps its ID and cash receipt. A first session on a
// sale is a separate zero-cash visit, committed under the same IDB lock.
export function coverVisit(tx,data,record,items,input,audit) {
  const card=data.cards.find(c=>c.id===input.cardId);
  const day=record.businessDate;
  if (!card || card.deletedAt || card.customerId!==record.customerId ||
      (input.expectedCardUpdatedAt && input.expectedCardUpdatedAt!==card.updatedAt) ||
      day<card.purchaseDate || calculateCardSummary(card,data.cardUsages,day).effectiveStatus!=="active")
    throw new ValidationError("Gói không khả dụng cho khách hoặc ngày đã chọn.");
  const {original}=readSale(data,card);
  const count=validateQuantity(input.sessionsUsed ?? 1,"Lượt sử dụng");
  const stamp=record.updatedAt;
  const usage={id:createId(),transactionId:record.id,cardId:card.id,businessDate:day,
    sessionsUsed:count,note:record.note,serviceId:original.serviceId,variantId:original.variantId,
    serviceNameSnapshot:original.serviceNameSnapshot,variantNameSnapshot:original.variantNameSnapshot,
    createdAt:stamp,updatedAt:stamp,deletedAt:null};
  calculateCardSummary(card,[...data.cardUsages,usage],day);
  record.cardId=card.id;
  record.cardUsageId=usage.id;
  items.unshift({...original,id:createId(),transactionId:record.id,cardUsageId:usage.id,
    quantity:count,unitPrice:0,lineTotal:0,allocatedRevenue:0,createdAt:stamp,updatedAt:stamp,deletedAt:null});
  items.forEach((item,index)=>{item.position=index;});
  validateUsageSet(record,usage,items);
  tx.objectStore("cardUsages").add(usage);
  audit(tx,"cardUsage",usage.id,"create",null,usage);
}

export function issuePackage(tx,data,sale,item,input,audit,buildItem) {
  const {purchasedSessions,bonusSessions=0,expiryDate=null,immediate=0,grant}=input;
  const {customerId,businessDate,updatedAt,note}=sale;
  validateId(customerId,"Khách hàng");
  const count=validateQuantity(immediate,"Lượt dùng ngay",true);
  if (count>totalSessions(purchasedSessions,bonusSessions) ||
      (expiryDate!==null && validateDate(expiryDate)<businessDate))
    throw new ValidationError("Kiểm tra số lượt và hạn gói.");
  const card={id:createId(),saleTransactionId:sale.id,customerId,note,
    createdAt:updatedAt,updatedAt,purchasedSessions,bonusSessions,openingUsedSessions:0,
    purchaseDate:businessDate,expiryDate,isTransferred:false,status:"active",
    groupId:item.groupId,serviceId:item.serviceId,variantId:item.variantId,
    serviceNameSnapshot:item.serviceNameSnapshot,variantNameSnapshot:item.variantNameSnapshot};
  tx.objectStore("cards").add(card);
  audit(tx,"card",card.id,"create",null,card);
  saleBenefits(tx,data,sale,item,card,count,grant,audit,buildItem);
  return card;
}

function saleBenefits(tx,data,sale,item,card,count,grant,audit,buildItem) {
  const {customerId,businessDate,updatedAt,note}=sale;
  const gifts=grant?.immediate ?? 0;
  if (grant) {
    if (sale.issuedGiftId) throw new ValidationError("Hóa đơn đã phát hành quà.");
    validateQuantity(gifts,"Lượt quà dùng ngay",true);
    applyBenefits(tx,data,sale,{grant:{...grant,immediate:0}});
  }
  if (count || gifts) {
    const visit={id:createId(),type:"service",isVisit:true,customerId,businessDate,note,
      appointmentId:null,relatedTransactionId:null,subtotal:0,receivedAmount:0,
      createdAt:updatedAt,updatedAt,deletedAt:null};
    const rows=[];
    const projected={...data,cards:[...data.cards.filter(c=>c.id!==card.id),card],
      transactionItems:[...data.transactionItems.filter(i=>i.transactionId!==sale.id),item],
      transactions:[...data.transactions.filter(t=>t.id!==sale.id),sale]};
    if (count) coverVisit(tx,projected,visit,rows,{cardId:card.id,sessionsUsed:count},audit);
    if (gifts) {
      visit.giftId=grant.id;
      visit.giftName=grant.name;
      visit.giftSessions=gifts;
      const lines=rows.length ? rows : [item];
      appendGiftLines(lines,[grant],visit,data,buildItem);
      if (lines!==rows) rows.push({...lines[1],position:0});
      projected.transactions.push(visit);
      validateBenefits(projected);
    }
    tx.objectStore("transactions").add(visit);
    for (const row of rows) tx.objectStore("transactionItems").add(row);
    audit(tx,"transaction",visit.id,"create",null,{transaction:visit,items:rows});
  }
}

export function createCardService(databaseProvider = openDB) {
  const { atomic, audit, buildItem } = createFinanceWriter(databaseProvider);

  function writeUsage(action, id, input, expectedUpdatedAt) {
    if (action !== "create") validateId(id, "Giao dịch");
    // IndexedDB serializes writers across tabs. Read the balance under the same lock.
    return atomic(
      ["cards", "customers", "transactions", "transactionItems", "cardUsages",
        "appointments", "services", "serviceGroups", "serviceVariants", "settings"], [],
      (tx, data) => {
        const previous = action === "create" ? null : readUsage(data, id, expectedUpdatedAt);
        const old = previous?.transaction;
        const cardId = validateId(old?.cardId ?? input.cardId, "Gói");
        const toggling = action === "delete" || action === "restore";
        const businessDate = validateDate(toggling ? old.businessDate : input.businessDate ?? today());
        const sessionsUsed = validateQuantity(toggling ? previous.usage.sessionsUsed :
          input.sessionsUsed ?? 1, "Lượt sử dụng");
        const card = data.cards.find(row => row.id === cardId);
        if (!card || card.deletedAt) throw new ValidationError("Không tìm thấy gói");
        if (action === "restore" && previous.usage.restoreBlockedReason) {
          throw new ValidationError(previous.usage.restoreBlockedReason.replaceAll("thẻ", "gói"));
        }
        const { customerId } = card;
        if ((old && old.customerId !== customerId) || (input.cardId !== undefined && input.cardId !== cardId) ||
            (input.customerId !== undefined && (old || input.appointmentId) && input.customerId !== customerId)) {
          throw new ValidationError("Không thể đổi gói hoặc chủ gói");
        }
        const { original } = readSale(data, card);
        if (input.expectedCardUpdatedAt && input.expectedCardUpdatedAt !== card.updatedAt) {
          throw new ValidationError("Gói đã thay đổi. Vui lòng tải lại.");
        }
        if (businessDate < validateDate(card.purchaseDate)) {
          throw new ValidationError("Ngày sử dụng trước ngày mua");
        }
        const summary = calculateCardSummary(card, data.cardUsages, businessDate);
        if (card.status !== "active" || (card.expiryDate && businessDate > card.expiryDate)) {
          throw new ValidationError("Gói đã hủy hoặc quá hạn vào ngày sử dụng");
        }
        if (old?.deletedAt && action === "edit") throw new ValidationError("Giao dịch đã xóa");
        if (toggling && Boolean(old.deletedAt) === (action === "delete")) return previous;
        if (card.locked && (action === "create" || action === "restore" ||
            (action === "edit" && sessionsUsed > previous.usage.sessionsUsed))) {
          throw new ValidationError("Gói đang khóa. Không thể dùng thêm lượt.");
        }
        const available = summary.remainingSessions + (previous && !old.deletedAt ? previous.usage.sessionsUsed : 0);
        if (sessionsUsed > available) {
          throw new ValidationError("Không đủ lượt để " + (action === "restore" ? "khôi phục" : "sử dụng") +
            ": cần " + sessionsUsed + ", còn " + available + " lượt");
        }

        // Keep versions distinct even for successive writes within one millisecond.
        const timestamp = old ? new Date(Math.max(Date.now(), Date.parse(old.updatedAt) + 1)).toISOString() : now();
        const transactionId = old?.id ?? operationKey(input);
        function persist(transaction, items, usage) {
          if (!toggling) {
            setAgreement(transaction,input.agreedAmount===undefined ? old?.agreedAmount : input.agreedAmount);
            if (old?.giftSessions) transaction.giftSessions=old.giftSessions;
          }
          if (transaction.agreedAmount || old?.agreedAmount)
            receivables(data.transactions.filter(t=>t.id!==transaction.id).concat(transaction));
          const gifts = applyBenefits(tx,data,transaction,input,old);
          if (gifts?.length) appendGiftLines(items,gifts,transaction,data,buildItem);
          if (action==="edit") {
            for (const line of previous.items.filter(i=>i.giftSession)) {
              items.push({...line,id:createId(),position:items.length,createdAt:timestamp,updatedAt:timestamp});
            }
          }
          syncAppointment(tx, data, audit, action, transaction, input);
          const method = old ? "put" : "add";
          tx.objectStore("transactions")[method](transaction);
          tx.objectStore("cardUsages")[method](usage);
          audit(tx, "transaction", transactionId, action === "edit" ? "update" : action,
            old ? { transaction: old, items: previous.items } : null, { transaction, items });
          audit(tx, "cardUsage", usage.id, action === "edit" ? "update" : action, previous?.usage, usage);
          return { transaction, items, usage };
        }
        if (toggling) {
          // As in finance-maintenance, item tombstones belong only to edits.
          const state = { updatedAt: timestamp, deletedAt: action === "delete" ? timestamp : null };
          return persist({ ...old, ...state }, previous.items, { ...previous.usage, ...state });
        }

        const { upgrade, surcharge = 0, extras = [], receivedAmount } = input;
        validateMoney(surcharge, "Phụ thu", true);
        if (!upgrade && surcharge) throw new ValidationError("Chưa chọn dịch vụ nâng cấp");
        const note = validateOptionalText(input.note, "Ghi chú");
        const common = {
          businessDate, note, createdAt: old?.createdAt ?? timestamp, updatedAt: timestamp, deletedAt: null
        };
        function makeItem(choice, source) {
          if (!source || !sameService(choice, source)) return buildItem(choice, data, transactionId, timestamp);
          const quantity = choice.quantity ?? source.quantity;
          const unitPrice = choice.unitPrice ?? source.unitPrice;
          return { ...source, id: createId(), transactionId, quantity, unitPrice,
            lineTotal: calculateLineTotal(quantity, unitPrice), allocatedRevenue: 0,
            createdAt: timestamp, updatedAt: timestamp };
        }
        const choice = upgrade || original;
        const prior = previous?.items[0];
        const covered = makeItem({ ...choice, quantity: sessionsUsed, unitPrice: 0 },
          prior && sameService(choice, prior) ? prior : upgrade ? null : original);
        const usage = {
          ...common, id: previous?.usage.id ?? createId(), transactionId, cardId, sessionsUsed,
          serviceId: covered.serviceId, variantId: covered.variantId,
          serviceNameSnapshot: covered.serviceNameSnapshot, variantNameSnapshot: covered.variantNameSnapshot
        };
        covered.cardUsageId = usage.id;
        covered.position = 0;
        // Edits archive the previous set. Track source IDs before issuing new IDs.
        const sources = [];
        const reused = new Set();
        const paid = extras.map(extra => {
          const source = previous?.items.find(item => item.id === extra.id && !item.giftSession && !item.cardUsageId && !item.isUpgradeSurcharge);
          if (extra.id && (!source || reused.has(extra.id))) {
            throw new ValidationError("Dòng dịch vụ phát sinh không hợp lệ");
          }
          if (source) reused.add(source.id);
          sources.push(source && sameService(extra, source) ? source : null);
          return makeItem(extra, source);
        });
        if (surcharge) {
          const priorFee = previous?.items.find(item => item.isUpgradeSurcharge);
          sources.unshift(priorFee && sameService(upgrade, priorFee) ? priorFee : null);
          paid.unshift({ ...makeItem({ ...upgrade, quantity: 1, unitPrice: surcharge }, covered), cardUsageId: null,
            isUpgradeSurcharge: true });
        }
        const totals = paid.map(item => item.lineTotal);
        const subtotal = validateMoneyTotal(totals);
        const actual = receivedAmount === undefined ? subtotal : receivedAmount;
        const unchanged = old && actual === old.receivedAmount && previous.items.length === paid.length + 1 &&
          sources.every((source, index) => source?.lineTotal === totals[index]);
        const allocations = unchanged ? sources.map(source => source.allocatedRevenue) : allocateRevenue(totals, actual);
        paid.forEach((item, index) => {
          item.position = index + 1;
          item.allocatedRevenue = allocations[index];
        });
        const items = [covered, ...paid];
        const transaction = {
          ...common, id: transactionId, customerId, type: "service", isVisit: true,
          subtotal, receivedAmount: actual, appointmentId: old?.appointmentId ?? null, relatedTransactionId: null,
          cardId, cardUsageId: usage.id
        };
        const store = tx.objectStore("transactionItems");
        for (const item of previous?.items ?? []) {
          store.put({ ...item, deletedAt: timestamp, updatedAt: timestamp });
        }
        const saved = persist(transaction, items, usage);
        for (const item of items) store.add(item);
        return saved;
      }
    );
  }

  async function sellCard(input) {
    const {
      customerId, serviceId, variantId, purchasedSessions,
      bonusSessions = 0, openingUsedSessions = 0,
      expiryDate = null, businessDate, salePrice, receivedAmount = salePrice
    } = input;
    validateId(customerId, "Khách hàng");
    validateDate(businessDate);
    if (expiryDate !== null && validateDate(expiryDate) < businessDate) {
      throw new ValidationError("Ngày hết hạn trước ngày bán");
    }
    totalSessions(purchasedSessions, bonusSessions);
    validateCardScope({status:"active", isTransferred:false, ...input, openingUsedSessions});
    const note = validateOptionalText(input.note, "Ghi chú");
    validateMoney(salePrice, "Giá bán", true);
    const [allocatedRevenue] = allocateRevenue([salePrice], receivedAmount);

    return atomic(
      ["customers", "serviceGroups", "services", "serviceVariants",
        ...(input.immediate || input.grant?.immediate ?
          ["settings","transactions","cards","cardUsages","transactionItems","appointments"] :
          input.grant ? ["settings","transactions","cards"] : [])],
      ["cards", "transactions", "transactionItems"],
      (tx, catalog) => {
        validateCustomerLink(customerId, catalog.customers);
        const timestamp = now();
        const transactionId = operationKey(input);
        const item = buildItem(
          { serviceId, variantId, unitPrice: salePrice },
          catalog, transactionId, timestamp
        );
        item.position = 0;
        item.allocatedRevenue = allocatedRevenue;

        const common = { customerId, note, createdAt: timestamp, updatedAt: timestamp };
        const transaction = {
          ...common, id: transactionId, type: "card_sale", isVisit: false,
          businessDate, subtotal: salePrice, receivedAmount,
          appointmentId: null, relatedTransactionId: null, deletedAt: null
        };
        setAgreement(transaction,input.agreedAmount);
        const card=issuePackage(tx,catalog,transaction,item,input,audit,buildItem);
        tx.objectStore("transactions").add(transaction);
        tx.objectStore("transactionItems").add(item);
        const sale = { transaction, items: [item] };
        audit(tx, "transaction", transactionId, "create", null, sale);
        return { card, ...sale };
      }
    );
  }

  function maintainSale(action, saleId, expected, input = {}) {
    validateId(saleId, "Giao dịch bán");
    return atomic(
      ["cards", "customers", "transactions", "transactionItems", "cardUsages",
        "appointments", "services", "serviceGroups", "serviceVariants","settings"], [],
      (tx, data) => {
        const old = data.cards.find(row => row.saleTransactionId === saleId);
        if (!old || !expected || old.updatedAt !== expected) {
          throw new ValidationError("Gói đã thay đổi. Vui lòng tải lại.");
        }
        const { sale, original } = readSale(data, old);
        validateCardScope({ ...old, ...input });
        validateId(old.id, "Gói");
        validateId(old.serviceId, "Dịch vụ");
        validateId(old.groupId, "Nhóm dịch vụ");
        validateId(old.variantId, "Biến thể", true);
        validateOptionalText(old.note, "Ghi chú");
        if (sale.updatedAt !== expected || old.note !== sale.note || original.position !== 0 ||
            !old.serviceNameSnapshot || !original.groupNameSnapshot ||
            Boolean(old.variantId) !== Boolean(old.variantNameSnapshot)) {
          throw new ValidationError("Dữ liệu bán gói không nhất quán");
        }
        if (action === "lock" || action === "extend") {
          if (old.deletedAt) throw new ValidationError("Gói đã xóa");
          const patch = {};
          if (action === "extend") {
            if (!old.expiryDate || validateDate(input.expiryDate) <= old.expiryDate) throw Error("Chọn hạn mới sau hạn cũ");
            patch.expiryDate = input.expiryDate;
          } else {
            patch.locked = validateBoolean(input.locked, "Khóa gói");
            if (Boolean(old.locked) === patch.locked) return old;
          }
          // Keep the paired revision without touching prices, lines or usage history.
          const updatedAt = new Date(Math.max(Date.now(), Date.parse(expected) + 1)).toISOString();
          const card = { ...old, ...patch, updatedAt };
          const transaction = { ...sale, updatedAt };
          tx.objectStore("cards").put(card);
          tx.objectStore("transactions").put(transaction);
          audit(tx, "card", card.id, "update", old, card);
          audit(tx, "transaction", saleId, "update", { transaction: sale, items: [original] },
            { transaction, items: [original] });
          return card;
        }
        const usages = data.cardUsages.filter(row => row.cardId === old.id);
        const history = usages.filter(row => !row.deletedAt);
        const editing = action === "update";
        if (editing && old.deletedAt) throw new ValidationError("Gói đã xóa");
        const fields = ["customerId", "serviceId", "variantId", "purchasedSessions", "bonusSessions", "expiryDate"];
        const card = { ...old };
        for (const key of fields) {
          if (input[key] !== undefined) card[key] = input[key];
        }
        if (history.length && (!editing || fields.some(key => card[key] !== old[key]))) {
          throw new ValidationError("Gói còn lượt sử dụng chưa xóa");
        }
        validateCustomerLink(validateId(card.customerId, "Khách hàng"), data.customers);
        card.purchaseDate = validateDate(input.businessDate === undefined ? old.purchaseDate : input.businessDate);
        if ((card.expiryDate != null && validateDate(card.expiryDate) < card.purchaseDate) ||
            history.some(row => validateDate(row.businessDate) < card.purchaseDate ||
              (card.expiryDate && row.businessDate > card.expiryDate))) {
          throw new ValidationError("Ngày bán không phù hợp với lịch sử hoặc thời hạn gói");
        }
        calculateCardSummary(card, history, card.purchaseDate);
        const price = validateMoney(input.salePrice === undefined ? sale.subtotal : input.salePrice, "Giá bán", true);
        const receivedAmount = input.receivedAmount === undefined ? sale.receivedAmount : input.receivedAmount;
        const [allocatedRevenue] = allocateRevenue([price], receivedAmount);
        if (input.note !== undefined) card.note = validateOptionalText(input.note, "Ghi chú");
        if (!editing && Boolean(old.deletedAt) === (action === "delete")) {
          return { card: old, transaction: sale, items: [original] };
        }

        const updatedAt = new Date(Math.max(Date.now(), Date.parse(expected) + 1)).toISOString();
        const state = { updatedAt, deletedAt: action === "delete" ? updatedAt : null };
        Object.assign(card, state);
        const transaction = { ...sale, ...state, customerId: card.customerId, note: card.note,
          businessDate: card.purchaseDate, subtotal: price, receivedAmount };
        setAgreement(transaction,input.agreedAmount===undefined ? sale.agreedAmount : input.agreedAmount);
        if (transaction.agreedAmount || sale.agreedAmount)
          receivables(data.transactions.map(t=>t.id===sale.id ? transaction : t));
        if (sale.issuedGiftId) applyBenefits(tx,data,transaction,{},sale);
        else if (editing && !receivedAmount && sale.receivedAmount) {
          validateBenefits({...data,transactions:data.transactions.map(t=>t.id===saleId ? transaction : t)});
        }
        let item = original;
        if (editing) {
          // Only a different selection needs a current catalog entry.
          const source = sameService(card, old) ? original :
            buildItem({ ...card, unitPrice: price }, data, saleId, updatedAt);
          item = { ...source, id: original.id, createdAt: original.createdAt, position: 0,
            updatedAt, unitPrice: price, lineTotal: price, allocatedRevenue };
          for (const key of ["groupId", "serviceId", "variantId", "serviceNameSnapshot", "variantNameSnapshot"]) {
            card[key] = item[key];
          }
          // Compare the original entitlement, since a visit may cover an upgrade.
          const changes = [];
          if (card.customerId !== old.customerId) changes.push("chủ thẻ");
          if (!sameService(card, old)) changes.push("dịch vụ hoặc biến thể");
          if (changes.length) {
            const restoreBlockedReason = blockedReason(changes);
            for (const usage of usages) {
              if (!usage.deletedAt || usage.restoreBlockedReason) continue;
              // Preserve the visit and its paired timestamps, including deletedAt.
              const blocked = { ...usage, restoreBlockedReason };
              tx.objectStore("cardUsages").put(blocked);
              audit(tx, "cardUsage", usage.id, "update", usage, blocked);
            }
          }
          tx.objectStore("transactionItems").put(item);
        }
        if (editing && (input.grant || input.immediate)) {
          const count=validateQuantity(input.immediate ?? 0,"Lượt gói dùng ngay",true);
          if (card.customerId!==old.customerId || card.purchaseDate!==old.purchaseDate ||
              (count && usages.length)) throw new ValidationError("Giữ ngày, khách và lịch sử sử dụng gói.");
          saleBenefits(tx,data,transaction,item,card,count,input.grant,audit,buildItem);
        }
        tx.objectStore("cards").put(card);
        tx.objectStore("transactions").put(transaction);
        const after = { transaction, items: [item] };
        audit(tx, "transaction", saleId, action, { transaction: sale, items: [original] }, after);
        audit(tx, "card", card.id, action, old, card);
        return { card, ...after };
      }
    );
  }

  // Read cards and usages in the same snapshot. Use the cardId index
  // for targeted queries and a single scan for the entire list.
  async function readCards(filter, date = today()) {
    validateDate(date);
    const db = await databaseProvider();
    return new Promise((resolve, reject) => {
      const detail = filter.id || filter.saleId;
      const stores = ["cards", "cardUsages"];
      if (detail) stores.push("transactions", "customers");
      if (filter.message) stores.push("settings");
      else if (detail) stores.push("transactionItems", ...rankStores);
      const tx = db.transaction(stores);
      const template = filter.message && tx.objectStore("settings").get(assistantKey);
      const readRanks = detail && !filter.message && requestRankState(tx);
      const reference = today();
      let owner, sale, history, rankItems;
      const cards = tx.objectStore("cards");
      const usages = tx.objectStore("cardUsages");
      const request = filter.saleId
        ? cards.index("saleTransactionId").getAll(filter.saleId)
        : filter.customerId
        ? cards.index("customerId").getAll(filter.customerId)
        : cards.getAll(filter.id);
      const payments = new Map();
      const items = new Map();
      const byCard = new Map();
      request.onsuccess = () => {
        if (detail && request.result.length === 1) {
          const [card] = request.result;
          if (card.customerId) owner = tx.objectStore("customers").get(card.customerId);
          if (card.customerId && !filter.message) {
            history = tx.objectStore("transactions").index("customerId").getAll(card.customerId);
            history.onsuccess = () => {
              const visits = history.result.filter(row => isProfileVisit(row, reference));
              if (visits.length) {
                const lines = tx.objectStore("transactionItems");
                rankItems = visits.length === 1 ? lines.index("transactionId").getAll(visits[0].id) : lines.getAll();
              }
            };
          }
          if (card.saleTransactionId) sale = tx.objectStore("transactions").get(card.saleTransactionId);
        }
        if (detail || filter.customerId) {
          for (const card of request.result) {
            const rows = usages.index("cardId").getAll(card.id);
            rows.onsuccess = () => {
              byCard.set(card.id, rows.result);
              if (detail) for (const row of rows.result) {
                if (!row.deletedAt && row.transactionId) {
                  payments.set(row.id, tx.objectStore("transactions").get(row.transactionId));
                  if (!filter.message) items.set(row.id,
                    tx.objectStore("transactionItems").index("transactionId").getAll(row.transactionId));
                }
              }
            };
          }
        } else {
          const rows = usages.getAll();
          rows.onsuccess = () => {
            for (const row of rows.result) {
              if (!byCard.has(row.cardId)) byCard.set(row.cardId, []);
              byCard.get(row.cardId).push(row);
            }
          };
        }
      };
      tx.onabort = () => reject(tx.error || new Error("Không đọc được gói"));
      tx.oncomplete = () => {
        try {
          const result = request.result.filter(card => !card.deletedAt).map(card => ({
            ...card, ...calculateCardSummary(card, byCard.get(card.id) || [], date)
          }));
          if (detail && result.length) {
            const [card] = result;
            const transaction = sale?.result;
            if (result.length !== 1 || !owner?.result || owner.result.deletedAt ||
                !transaction || transaction.deletedAt || transaction.type !== "card_sale" ||
                transaction.customerId !== card.customerId || transaction.businessDate !== card.purchaseDate) {
              throw new ValidationError("Liên kết gói không hợp lệ");
            }
            if (history) {
              const { rules } = readRanks();
              card.ownerRank = customerRanks(history.result, reference, null,
                rankItems?.result ?? [], rules).get(card.customerId) ?? null;
              card.ownerRankStyle = rules.tiers[card.ownerRank];
            }
            card.ownerName = owner.result.name;
            card.ownerPhone = owner.result.phone;
            card.ownerReminder = owner.result.reminder;
            card.faceRegistered = owner.result.faceRegistered;
            card.channels = owner.result.channels;
            if (template) {
              card.messageTemplate = assistantView(template.result).value.business[2].text;
              card.ownerUpdatedAt = owner.result.updatedAt;
            }
            card.salePrice = validateMoney(transaction.subtotal, "Giá bán", true);
            card.agreedAmount=transaction.agreedAmount;
            card.issuedGiftName=transaction.issuedGiftName;
            card.hasUsageHistory=Boolean(byCard.get(card.id)?.length);
            if (history && card.agreedAmount) card.collected=history.result.reduce((n,t)=>
              !t.deletedAt && t.debtId===transaction.id ? n+t.receivedAmount : n,0);
            card.receivedAmount = validateMoney(transaction.receivedAmount, "Thực thu", true);
            card.hasActiveUsage = card.usedSessions > 0;
            card.usages = (byCard.get(card.id) || []).filter(row => !row.deletedAt);
            for (const row of card.usages) {
              const payment = payments.get(row.id)?.result;
              if (payment && !payment.deletedAt && payment.cardUsageId === row.id && payment.cardId === card.id) {
                row.additionalReceived = payment.receivedAmount;
                row.extras = items.get(row.id)?.result.filter(item => !item.deletedAt && !item.cardUsageId)
                  .sort((a, b) => a.position - b.position);
              }
            }
          }
          resolve(result.sort((a, b) =>
            Number(a.effectiveStatus !== "active") - Number(b.effectiveStatus !== "active") ||
            Number(!a.remainingSessions) - Number(!b.remainingSessions) ||
            String(a.purchaseDate || "").localeCompare(b.purchaseDate || "") ||
            String(a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id)
          ));
        } catch (error) {
          reject(error);
        }
      };
    });
  }

  return Object.freeze({
    sellCard,
    extend: (id, expiryDate, version) => maintainSale("extend",id,version,{expiryDate}),
    setLocked: (saleId, locked, version) => maintainSale("lock", saleId, version, { locked }),
    editSale: (id, input) => maintainSale("update", id, input.expectedUpdatedAt, input),
    deleteSale: (id, version) => maintainSale("delete", id, version),
    restoreSale: (id, version) => maintainSale("restore", id, version),
    useCard: input => writeUsage("create", null, input),
    editUsage: (id, input) => writeUsage("edit", id, input, input.expectedUpdatedAt),
    deleteUsage: (id, version) => writeUsage("delete", id, {}, version),
    restoreUsage: (id, version) => writeUsage("restore", id, {}, version),
    listCards: date => readCards({}, date),
    async listCustomerCards(customerId, date) {
      return readCards({ customerId: validateId(customerId, "Khách hàng") }, date);
    },
    async getCardBySale(saleId, date) {
      const rows = await readCards({ saleId: validateId(saleId, "Giao dịch") }, date);
      return rows[0] ?? null;
    },
    async savedMessage(id, ownerId, { preview = false } = {}) {
      const [card] = await readCards({ id: validateId(id, "Gói"), message: true });
      if (!card || card.customerId !== ownerId) throw Error("Gói đã thay đổi. Hãy mở lại.");
      const text = cardMessage(card, card.messageTemplate);
      if (!preview) return text;
      return { text, name: card.ownerName, context: [card.updatedAt, card.ownerUpdatedAt, card.messageTemplate,
        card.effectiveStatus, card.remainingSessions, card.usages.map(row => [row.id, row.updatedAt])] };
    },
    async getCard(id, date) {
      const rows = await readCards({ id: validateId(id, "Gói") }, date);
      return rows[0] ?? null;
    }
  });
}

export const cards = createCardService();

export const statusLabels = {
  active: "Còn hiệu lực", locked: "Đã khóa", expired: "Hết hạn",
  exhausted: "Hết lượt", cancelled: "Đã hủy"
};

export function cardMessage(card, text = defaults().business[2].text) {
  const days = new Map();
  for (const row of card.usages) {
    if (row.deletedAt || row.cardId !== card.id) continue;
    try { validateDate(row.businessDate); } catch { continue; }
    days.set(row.businessDate, (days.get(row.businessDate) || 0) + row.sessionsUsed);
  }
  const history = [...days.keys()].sort().map(date => {
    const [, month, day] = date.split("-").map(Number);
    const count = days.get(date);
    return day + "/" + month + (count > 1 ? " (×" + count + ")" : "");
  });
  const clean = value => (value || "").replace(/\s+/g, " ").trim();
  const name = [card.serviceNameSnapshot, card.variantNameSnapshot].filter(Boolean).join(" · ");
  const pack = card.purchasedSessions + (card.bonusSessions ? "+" + card.bonusSessions : "");
  const { usedSessions, remainingSessions, totalSessions, effectiveStatus } = calculateCardSummary(card, card.usages);
  return cardText(text, {
    "tên khách": clean(card.ownerName), "tên gói": clean(name), "mua + tặng": pack,
    "lượt mua": card.purchasedSessions, "lượt tặng": card.bonusSessions, "tổng lượt": totalSessions,
    "đã dùng": usedSessions, "còn lại": remainingSessions, "ngày mua": formatDate(card.purchaseDate),
    "hạn sử dụng": card.expiryDate ? formatDate(card.expiryDate) : "Không giới hạn",
    "trạng thái": statusLabels[effectiveStatus],
    "lịch sử sử dụng": history.join(", ") || (usedSessions ? "Chưa có ngày sử dụng" : "Chưa sử dụng")
  }, card.locked);
}
