import { dateValue } from "./date-time.js";
import { grantPicker, visitBenefits, duration, extendControl, giftDetail, giftEditor } from "./benefits.js";
import { deadlineLabel, daysLeft, expiring, readBenefits } from "../services/benefits.js";
import { cardPreview, remindBenefit } from "./messages.js";
import { editableCustomer, profileButton, appendReminder } from "./customer-editor.js";
import { icon, actionDock, lightAction, withFaceMark } from "../icons.js";
import { moneyInput, readMoney, setMoney, markMoneyClean, hasMoneyChanges } from "../money.js";
import { maintenance } from "../services/finance-maintenance.js";
import { cards, statusLabels, sameService } from "../services/cards.js";
import { listCustomers } from "../services/customers.js";
import { getActiveCatalog } from "../services/catalog.js";
import { today, formatDate, formatMoney, normalizeText } from "../utils.js";
import { validateDate } from "../validation.js";
import {
  agreementField, el, btn, field, input, dayField, optionalField, noteView, numeric, quantityCounter, integer, plannedChoices, buildCustomerPicker, buildServicePicker
} from "./finance.js";

import { copyText } from "./copy.js";

export function serviceName(card) {
  return [card.serviceNameSnapshot, card.variantNameSnapshot].filter(Boolean).join(" · ");
}

function screen(main, title, back) {
  const root = el("section", "screen card-view");
  const heading = el("div", "screen-heading");
  heading.append(el("h2", "screen-title", title));
  if (back) {
    const button = btn("‹ Quay lại", "btn-text", back);
    button.dataset.workspaceBack = "";
    heading.append(button);
  }
  if (back) {
    heading.firstChild.dataset.workspaceTitle = "";
    root.append(heading);
  }
  main.replaceChildren(root);
  return root;
}

function loadInto(root, render, scroll = 0) {
  const loading = el("p", "text-secondary", "Đang tải...");
  root.append(loading);
  render().then(() => {
    loading.remove();
    if (scroll && root.isConnected) window.scrollTo(0, scroll);
  }).catch(() => {
    loading.textContent = "Không thể đọc dữ liệu gói. Vui lòng kiểm tra và thử lại.";
  });
}

function cardRow(card, name, customer, open) {
  const row = el("button", "service-card card");
  row.type = "button";
  row.onclick = () => open(card.id);
  row.dataset.status = card.effectiveStatus;
  const header = el("span", "profile-entry-header");
  header.append(
    withFaceMark(el("strong", "", name), customer),
    el("strong", "text-primary", "Còn " + card.remainingSessions + "/" + card.totalSessions + " lượt")
  );
  row.append(header);
  appendReminder(row, customer);
  row.append(el("span", "", card.name ? card.name+" · "+serviceName(card) : serviceName(card)),
    el("span", "text-secondary", (card.name ? "Tặng " : "Mua ") + (formatDate(card.purchaseDate) || "—") + " · " +
      deadlineLabel(card)));
  if (card.name) row.append(el("small","text-secondary","Đã dùng "+card.usedSessions+" lượt · "+statusLabels[card.effectiveStatus]));
  if (expiring(card)) row.append(el("strong","fund-state fast","Sắp hết hạn"));
  if (card.effectiveStatus !== "active") {
    row.append(el("strong", "", statusLabels[card.effectiveStatus]));
  }
  return row;
}

export function renderCardList(root, navigate, customer = null, keyword = "", status = "active", scroll = 0, gifts = false, filter = "") {
  const origin = () => customer
    ? { route: "customers", customerId: customer.id, cardsTab: true }
    : { route: "cards", keyword, status, gifts, filter, scroll: window.scrollY };
  const guard = () => true;
  guard.context = origin;
  const giftPage=(giftAction,id)=>navigate("card-detail",{giftAction,id,origin:origin()});
  if (!customer) {
    const modes=el("div","benefit-tabs");
    for (const [value,label] of [[false,"Gói dịch vụ"],[true,"Quà tặng"]]) {
      const button=btn(label,"btn-text",()=>navigate("cards",{gifts:value,keyword}));
      button.setAttribute("aria-pressed",gifts===value);
      modes.append(button);
    }
    root.append(modes);
  }
  if (gifts) root.append(btn("+ Tặng quà","btn-primary btn-block",()=>giftPage("issue")));
  else root.append(btn("+ Bán gói", "btn-primary btn-block", () =>
    navigate("sell-card", { origin: origin() })));
  loadInto(root, async () => {
    const [packages, records] = customer
      ? [await cards.listCustomerCards(customer.id), [customer]]
      : await Promise.all([gifts ? [] : cards.listCards(), listCustomers()]);
    const state = (customer || gifts) ? await readBenefits() : {rows:[],templates:[]};
    const rows=packages.concat(state.rows.filter(g=>!customer || g.customerId===customer.id)
      .sort((a,b)=>(a.expiryDate||"~").localeCompare(b.expiryDate||"~")));
    if (gifts) {
      const templates=el("section","gift-fields template-list");
      const header=el("div","fund-actions");
      header.append(el("strong","form-label","Mẫu quà tặng"),btn("+ Tạo mẫu","btn-text",()=>giftPage("template")));
      templates.append(header);
      if (!state.templates.length) templates.append(el("small","form-hint","Chưa tạo mẫu quà tặng."));
      for (const t of state.templates) {
        const edit=btn("","btn-text",()=>giftPage("template",t.id));
        edit.innerHTML=icon("edit");
        edit.prepend(el("span","",t.name),el("small","",t.purchasedSessions+" lượt · "+(t.days?t.days+" ngày":"Không giới hạn")));
        edit.setAttribute("aria-label","Sửa mẫu "+t.name);
        templates.append(edit);
      }
      root.append(templates);
    }
    if (!root.isConnected) return;
    if (!customer) root.append(el("small","form-hint",
      rows.filter(c=>c.effectiveStatus==="active").length+" đang hoạt động · "+rows.filter(expiring).length+" sắp hết hạn"));
    const phones = new Map(records.map(c => [c.id, (c.phone || "").replace(/\D/g, "")]));
    const profiles = new Map(records.map(c => [c.id, c]));
    const list = el("div", "card-results");
    const tabs = el("div", "package-tabs");
    for (const key of ["active", "inactive"]) {
      const tab = btn("", "btn-text", () => {
        status = key;
        refresh();
      });
      tab.dataset.tab = key;
      tabs.append(tab);
    }
    function refresh() {
      const counts = { active: 0, inactive: 0 };
      const words = normalizeText(keyword).split(/\s+/);
      list.replaceChildren();
      for (const card of rows) {
        if (filter==="today" && (card.effectiveStatus!=="active" || daysLeft(card)!==0)) continue;
        if (filter==="soon" && !expiring(card)) continue;
        if (["expired","exhausted"].includes(filter) && card.effectiveStatus!==filter) continue;
        if (filter.startsWith("template:") && card.templateId!==filter.slice(9)) continue;
        const key = card.effectiveStatus === "active" ? "active" : "inactive";
        const profile = profiles.get(card.customerId);
        const name = profile?.name || "Hồ sơ không khả dụng";
        const text = normalizeText(name + " " + phones.get(card.customerId) + " " + (card.name||"")+" "+serviceName(card));
        if (words.every(word => text.includes(word))) {
          counts[key]++;
          if (!customer && key !== status) continue;
          const item=cardRow(card, name, profile, id => card.name ? giftPage("detail",id) : navigate("card-detail", { id, origin: origin() }));
          if (customer || !profile) list.append(item);
          else {
            const result=el("div","customer-result");
            result.append(item,profileButton(profile.id));
            list.append(result);
          }
        }
      }
      for (const tab of tabs.children) {
        const key = tab.dataset.tab;
        tab.setAttribute("aria-pressed", String(key === status));
        tab.textContent = (key === "active" ? "Hoạt động" : "Ngừng / Hết") + " (" + counts[key] + ")";
      }
      if (!list.childElementCount) {
        list.append(el("p", "text-secondary", gifts ? "Chưa có quà phù hợp" : rows.length ? "Không tìm thấy gói phù hợp" : "Chưa có gói"));
      }
    }
    if (!customer) {
      const search = input("search", keyword);
      search.placeholder = "Tìm khách, SĐT, dịch vụ";
      search.setAttribute("aria-label", "Tìm gói");
      search.addEventListener("input", () => {
        keyword = search.value;
        refresh();
      });
      const filters=el("select");
      filters.setAttribute("aria-label","Lọc quyền lợi");
      for (const [id,label] of [["","Tất cả"],["soon","Sắp hết hạn"],["today","Hết hạn hôm nay"],["expired","Hết hạn"],["exhausted","Hết lượt"],
        ...state.templates.map(t=>["template:"+t.id,t.name])]) filters.add(new Option(label,id));
      filters.value=filter;
      filters.onchange=()=>{
        filter=filters.value;
        status=["expired","exhausted"].includes(filter)?"inactive":"active";
        refresh();
      };
      tabs.addEventListener("click",()=>{ filter=filters.value="";refresh(); });
      if (gifts) search.setAttribute("aria-label","Tìm quà");
      root.append(search,tabs,filters);
    }
    root.append(list);
    refresh();
  }, scroll);
  return guard;
}

function copyControl(box, actions, card, toast) {
  const manual = el("textarea");
  manual.readOnly = true;
  manual.rows = 7;
  manual.setAttribute("aria-label", "Nội dung gửi khách");
  manual.hidden = true;
  actions.append(lightAction("Sao chép gửi khách", "copy", async () => {
    manual.hidden = true;
    await copyText(() => cards.savedMessage(card.id, card.customerId), toast, text => {
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      manual.setSelectionRange(0, text.length);
      toast("Chọn Sao chép để sao chép thủ công");
    });
  }));
  box.append(manual);
}

function cardOwner(card) {
  return editableCustomer({
    id: card.customerId, name: card.ownerName, rank: card.ownerRank, rankStyle: card.ownerRankStyle, faceRegistered: card.faceRegistered,
    channels: card.channels, phone: card.ownerPhone, reminder: card.ownerReminder
  }, { heading: true, onSaved: owner => { card.ownerName = owner.name; } });
}

function usageForm(root, toast, id, onSaved, transactionId, appointment, ownerId, initialDate) {
  let busy = false;
  let dirty = false;
  loadInto(root, async () => {
    const [card, catalog, edit] = await Promise.all([
      cards.getCard(id, initialDate ?? appointment?.businessDate), getActiveCatalog(),
      transactionId ? maintenance.getRecord("income", transactionId) : null
    ]);
    if ((appointment || ownerId) && card?.customerId !== ownerId) throw new Error("Chủ gói đã thay đổi");
    const record = edit?.transaction;
    if (edit?.refunds.refunded) {
      root.append(el("p", "card", "Đang khóa sửa và xóa lượt dùng vì còn khoản hoàn. Xem chi tiết trong Thu chi."));
      return;
    }
    const usage = edit && card?.usages.find(row => row.transactionId === transactionId);
    if (edit && (!usage || usage.updatedAt !== record.updatedAt || record.deletedAt ||
        record.cardId !== id || record.cardUsageId !== usage.id)) throw new Error("Liên kết không hợp lệ");
    const balanceBefore = card?.remainingSessions + (usage?.sessionsUsed ?? 0);
    const available = card?.locked ? usage?.sessionsUsed : balanceBefore;
    if (!root.isConnected) return;
    if (!edit && card?.effectiveStatus !== "active") throw new Error("Gói không khả dụng");
    const operationId = crypto.randomUUID();
    const form = el("form", "card card-sale card-use");
    const count = numeric(usage?.sessionsUsed ?? 1);
    const balance = el("output");
    const date = input("date", record?.businessDate ?? initialDate ?? appointment?.businessDate ?? today());
    date.required = true;
    date.min = card.purchaseDate;
    if (card.expiryDate) date.max = card.expiryDate;
    const note = el("textarea");
    note.rows = 2;
    note.value = record?.note ?? "";
    note.maxLength = 5000;
    note.placeholder = "Có thể ghi tên người dùng chung";
    const actual = moneyInput(0);
    const difference = moneyInput(0);
    const save = el("button", "btn btn-primary btn-block", edit ? "Lưu thay đổi" : "Xác nhận sử dụng");
    save.type = "submit";
    const rows = [];
    let needsChoice = false;
    const suggestions = [];
    let upgrade = null;
    const missingChoice = () => needsChoice && !upgrade && !rows.length;
    let auto = true;

    function refresh() {
      const n = Number(count.value);
      const valid = Number.isInteger(n) && n > 0 && n <= available;
      balance.textContent = valid ? "Sau khi dùng còn " + (balanceBefore - n) + " lượt"
        : "Chọn từ 1 đến " + available + " lượt";
      save.disabled = !valid || missingChoice();
      for (const { choice, panel, promote } of suggestions) {
        panel.hidden = upgrade === choice || rows.some(row => row.choice === choice);
        promote.disabled = Boolean(upgrade);
      }
      actual.readOnly = !rows.length && !upgrade;
      if (actual.readOnly) auto = true;
      if (auto) {
        try {
          const total = rows.reduce((sum, row) =>
            sum + integer(row.qty.value, "Số lượng") * readMoney(row.price, "Đơn giá"),
            upgrade ? readMoney(difference, "Chênh lệch") : 0);
          setMoney(actual, Number.isSafeInteger(total) ? total : null);
        } catch {
          setMoney(actual, null);
        }
      }
    }
    function change() {
      dirty = true;
      refresh();
    }
    function step(delta) {
      count.value = Math.min(available, Math.max(1, (Number(count.value) || 0) + delta));
      change();
    }
    const controls = el("div", "usage-count");
    controls.append(btn("−", "btn-secondary", () => step(-1)), field("Số lượt sử dụng", count),
      btn("+", "btn-secondary", () => step(1)));
    if (appointment) form.append(el("p", "text-secondary", "Chủ gói ghi nhận lượt đến"));
    form.append(cardOwner(card), el("p", "", serviceName(card)),
      el("strong", "text-primary", (card.locked ? "Thẻ đã khóa · Tối đa " : edit ? "Có thể dùng tối đa " : "Còn ") + available + " lượt"), controls, balance,
      dayField("Ngày sử dụng", date), optionalField("Ghi chú", note));

    function section(title) {
      const panel = el("details");
      panel.append(el("summary", "", title));
      form.append(panel);
      return panel;
    }
    const replacement = section("Nâng cấp dịch vụ dùng gói");
    const fee = field("Tổng tiền chênh lệch (đ)", difference);
    function resetUpgrade(initial) {
      upgrade = null;
      setMoney(difference, 0);
      replacement.replaceChildren(replacement.firstChild);
      buildServicePicker(replacement, catalog, choice => {
        upgrade = choice;
        fee.hidden = cancel.hidden = false;
        replacement.firstChild.textContent = "Nâng cấp · " + choice.title;
        change();
      }, { single: true });
      const cancel = btn("Bỏ nâng cấp", "btn-text", () => {
        resetUpgrade();
        change();
      });
      replacement.firstChild.textContent = "Nâng cấp dịch vụ dùng gói";
      fee.hidden = cancel.hidden = true;
      replacement.append(fee, cancel);
      if (initial) {
        upgrade = initial;
        fee.hidden = cancel.hidden = false;
        replacement.firstChild.textContent = "Nâng cấp · " + (initial.title || serviceName(initial));
      }
    }
    const covered = edit?.items.find(row => row.cardUsageId);
    const feeItem = edit?.items.find(row => row.isUpgradeSurcharge);
    resetUpgrade(covered && (feeItem || !sameService(covered, card)) ? covered : null);
    setMoney(difference, feeItem?.unitPrice ?? 0);
    const extra = section("Thêm dịch vụ ngoài gói");
    const lines = el("div");
    extra.append(lines);
    function updateExtras() {
      extra.firstChild.textContent = "Thêm dịch vụ ngoài gói" + (rows.length ? " (" + rows.length + ")" : "");
      change();
    }
    function addExtra(choice) {
      const line = el("div", "card");
      const row = { choice, qty: numeric(choice.quantity ?? 1), price: moneyInput(choice.unitPrice ?? choice.price) };
      rows.push(row);
      line.append(el("strong", "", choice.title ?? serviceName(choice)), field("Số lượng", row.qty),
        field("Đơn giá (đ)", row.price), btn("Bỏ dịch vụ", "btn-text", () => {
          rows.splice(rows.indexOf(row), 1);
          line.remove();
          updateExtras();
        }));
      lines.append(line);
      updateExtras();
    }
    buildServicePicker(extra, catalog, addExtra);
    if (appointment) {
      const planned = plannedChoices(form, catalog, appointment);
      const coveredIndex = planned.findIndex(c => c && sameService(c, card));
      if (appointment.plannedCardId === card.id) {
        for (const choice of planned) if (choice) addExtra(choice);
        extra.open = rows.length > 0;
      } else if (coveredIndex >= 0) {
        planned.splice(coveredIndex, 1);
        for (const choice of planned) if (choice) addExtra(choice);
        extra.open = rows.length > 0;
      } else if (planned.length) {
        needsChoice = true;
        replacement.before(el("p", "form-hint",
          "Dịch vụ dự kiến không trùng gói. Chọn nâng cấp hoặc thêm dịch vụ ngoài gói trước khi xác nhận."));
        for (const item of planned) {
          if (!item) continue;
          // Repeated bookings of the same service are separate choices.
          const choice = { ...item };
          const panel = el("div", "card");
          const promote = btn("Chọn nâng cấp", "btn-secondary", () => {
            resetUpgrade(choice);
            replacement.open = true;
            change();
          });
          panel.append(el("strong", "", choice.label), promote,
            btn("Tính ngoài gói", "btn-secondary", () => {
              addExtra(choice);
              extra.open = true;
            }));
          suggestions.push({ choice, panel, promote });
          replacement.before(panel);
        }
      }
      dirty = false;
    }
    if (edit) {
      for (const row of edit.items.sort((a, b) => a.position - b.position)) {
        if (row.giftSession) form.append(el("p","form-hint","Quà · "+serviceName(row)+" × "+row.quantity+" · "+formatMoney(0)));
        else if (!row.cardUsageId && !row.isUpgradeSurcharge) addExtra(row);
      }
      setMoney(actual, record.receivedAmount);
      auto = record.receivedAmount === record.subtotal;
      dirty = false;
    }
    actual.oninput = () => { auto = false; };
    form.oninput = form.onchange = event => {
      if (event.target.matches("[data-money]")) refresh();
      else if (event.target.type !== "search") change();
    };
    const perks = await visitBenefits(form,catalog,date,()=>card.customerId,
      appointment?.plannedGiftId,()=>[card.groupId,...rows.map(r=>r.choice.groupId)],false,record);
    form.append(field("Thực thu (đ)", actual));
    const agreement=agreementField(form,actual,record);
    form.append(perks.box);
    if (edit && record.issuedGiftId) form.append(el("p","form-hint","Đã tặng · "+record.issuedGiftName));
    form.append(actionDock(save));
    refresh();
    if (edit) {
      form.append(btn("Xóa giao dịch", "btn-text btn-block", () => {
        if (!busy && confirm("Xóa giao dịch sử dụng gói đã lưu? Hoàn lại " + usage.sessionsUsed +
            " lượt và loại " + formatMoney(record.receivedAmount) + " khỏi doanh thu." +
            (dirty || hasMoneyChanges(root) ? " Các thay đổi chưa lưu sẽ bị bỏ." : ""))) submit(true);
      }));
    }
    form.onsubmit = event => {
      event.preventDefault();
      submit(false);
    };
    async function submit(deleting) {
      if (busy || missingChoice()) return;
      busy = form.inert = save.disabled = true;
      try {
        if (deleting) {
          await cards.deleteUsage(transactionId, record.updatedAt);
        } else {
          const payload = { operationId,
            cardId: id, expectedCardUpdatedAt: card.updatedAt, businessDate: dateValue(date), note: note.value,
            sessionsUsed: integer(count.value, "Số lượt"), upgrade,
            surcharge: readMoney(difference, "Chênh lệch"),
            extras: rows.map(({ choice, qty, price }) => ({
              ...choice, quantity: integer(qty.value, "Số lượng"), unitPrice: readMoney(price, "Đơn giá")
            })),
            receivedAmount: readMoney(actual, "Thực thu")
          };
          if (appointment) {
            payload.appointmentId = appointment.id;
            payload.expectedAppointmentUpdatedAt = appointment.updatedAt;
            payload.customerId = ownerId;
          }
          payload.agreedAmount=agreement.read();
          Object.assign(payload,perks.read());
          if (edit && (payload.giftId || payload.grant || (payload.agreedAmount ?? null)!==(record.agreedAmount ?? null)) &&
              !confirm("Dùng "+payload.sessionsUsed+" lượt gói"+(payload.giftId ? " và 1 lượt quà" : "")+
                (payload.grant ? "\nTặng "+payload.grant.name : "")+"\nThực thu "+formatMoney(payload.receivedAmount)+" · Lưu thay đổi?")) return;
          if (edit) await cards.editUsage(transactionId, { ...payload, expectedUpdatedAt: record.updatedAt });
          else await cards.useCard(payload);
        }
        dirty = false;
        markMoneyClean(root);
      } catch (error) {
        toast(error.message || "Không thể trừ lượt", true);
        return;
      } finally {
        busy = form.inert = false;
        refresh();
      }
      onSaved(dateValue(date));
    }
    markMoneyClean(form);
    root.append(form);
  });
  return guardForm(() => busy, () => dirty || hasMoneyChanges(root));
}

function showDetail(root, options, navigate, toast, origin) {
  let busy = false;
  loadInto(root, async () => {
    const card = options.saleId
      ? await cards.getCardBySale(options.saleId)
      : await cards.getCard(options.id);
    if (!card) throw new Error("Không tìm thấy gói");
    const box = el("article", "card card-detail");
    box.append(cardOwner(card), el("p", "", serviceName(card)),
      el("h2", "text-primary", "Còn " + card.remainingSessions + "/" + card.totalSessions + " lượt"));
    if (card.effectiveStatus === "active" && card.purchaseDate <= today()) {
      root.append(actionDock(btn("Sử dụng gói", "btn-primary btn-block", () =>
        navigate("use-card", { id: card.id, origin: options.origin }))));
    }
    const progress = el("progress", "usage-progress");
    progress.max = card.totalSessions;
    progress.value = card.usedSessions;
    const used = "Đã dùng " + card.usedSessions + "/" + card.totalSessions + " lượt";
    progress.setAttribute("aria-label", used);
    box.append(el("strong", "", statusLabels[card.effectiveStatus]), progress, el("small", "text-secondary", used));
    const actions = el("div", "record-actions");
    box.append(actions);
    copyControl(box, actions, card, toast);
    actions.append(lightAction("Tin nhắn", "message", () => cardPreview(card)));
    for (const [label, value] of [
      ["Lượt mua và tặng", card.purchasedSessions + " mua + " + card.bonusSessions + " tặng"],
      ["Ngày mua", formatDate(card.purchaseDate)],
      ["Giá bán", formatMoney(card.salePrice)],
      ["Thực thu", formatMoney(card.receivedAmount)],
      ["Thời hạn", deadlineLabel(card)]
    ]) {
      const line = el("div", "profile-entry-header");
      line.append(el("span", "text-secondary", label), el("strong", "", value));
      box.append(line);
    }
    if (card.issuedGiftName) box.append(el("p","form-hint","Đã tặng · "+card.issuedGiftName));
    if (card.agreedAmount) box.append(el("p","form-hint","Giá chốt "+formatMoney(card.agreedAmount)+
      " · Còn nợ "+formatMoney(card.agreedAmount-card.receivedAmount-(card.collected ?? 0))));
    if (card.expiryDate) box.append(extendControl(card,()=>navigate("card-detail",options),toast));
    if (card.effectiveStatus==="active") box.append(btn("Nhắc khách","btn-text",()=>remindBenefit(card,card.owner,toast)));
    if (card.note) box.append(noteView(card.note));
    const history = el("section", "profile-entry");
    card.usages.sort((a, b) => String(a.businessDate).localeCompare(String(b.businessDate)) ||
      String(a.createdAt).localeCompare(String(b.createdAt)));
    let latest;
    let balance = card.totalSessions - card.openingUsedSessions;
    const complete = card.usages.every(row => {
      try { validateDate(row.businessDate); return true; } catch { return false; }
    }) && card.usages.reduce((sum, row) => sum + row.sessionsUsed, 0) + card.openingUsedSessions === card.usedSessions;
    const dates = new Map();
    for (const row of card.usages) dates.set(row.businessDate, (dates.get(row.businessDate) || 0) + 1);
    for (const usage of card.usages) {
      let date = "Chưa rõ ngày";
      try { validateDate(usage.businessDate); latest = date = formatDate(usage.businessDate); } catch { /* Keep undated entries accessible. */ }
      balance -= usage.sessionsUsed;
      const entry = el("div", "usage-row");
      entry.append(el("strong", "", date + " · " + usage.sessionsUsed + " lượt"));
      if (serviceName(usage) !== serviceName(card)) entry.append(el("p", "",
        serviceName(usage) ? (sameService(usage, card) ? "" : "Nâng cấp · ") + serviceName(usage) : "Chưa rõ dịch vụ"));
      for (const extra of usage.extras || []) entry.append(el("p", "", extra.isUpgradeSurcharge
        ? "Phụ thu nâng cấp · " + formatMoney(extra.lineTotal)
        : serviceName(extra) + " × " + extra.quantity + " · " + formatMoney(extra.lineTotal)));
      if (complete && dates.get(usage.businessDate) === 1) entry.append(el("p", "text-secondary", "Còn " + balance + " lượt"));
      if (usage.additionalReceived > 0) entry.append(el("p", "", "Thu thêm " + formatMoney(usage.additionalReceived)));
      if (usage.note) entry.append(noteView(usage.note));
      if (usage.transactionId) entry.append(lightAction("Sửa / Xóa", "edit", () =>
        navigate("use-card", { id: card.id, transactionId: usage.transactionId, origin: options.origin })));
      history.prepend(entry);
    }
    if (history.childElementCount) {
      history.prepend(el("h3", "card-title", "Lịch sử sử dụng"));
      box.append(el("strong", "", "Dùng gần nhất: " + (latest || "Chưa rõ")), history);
    }
    if (card.status === "active" && !card.isTransferred) {
      const lockLabel = card.locked ? "Mở khóa thẻ" : "Vô hiệu hóa";
      actions.append(lightAction(lockLabel, card.locked ? "unlock" : "lock", async () => {
        if (busy || !window.confirm(lockLabel + " · " + card.ownerName + " · " + serviceName(card) +
            "?\n" + (card.locked ? "Giữ nguyên số lượt và thời hạn." :
              "Dừng sử dụng thẻ. Doanh thu, số lượt và thời hạn không đổi."))) return;
        busy = box.inert = true;
        try {
          await cards.setLocked(card.saleTransactionId, !card.locked, card.updatedAt);
        } catch (error) {
          toast(error.message, true);
          return;
        } finally {
          busy = box.inert = false;
        }
        navigate("card-detail", { id: card.id, origin });
      }));
      const maintenanceActions = el("div", "record-actions");
      box.append(maintenanceActions);
      maintenanceActions.append(lightAction("Sửa thông tin gói", "edit", () =>
        navigate("sell-card", { id: card.id, origin })));
      if (!card.hasActiveUsage) maintenanceActions.append(lightAction("Xóa gói", "trash", async () => {
        if (busy || !window.confirm("Xóa gói và loại " + formatMoney(card.receivedAmount) +
            " khỏi doanh thu? Có thể khôi phục từ thùng rác.")) return;
        busy = box.inert = true;
        try {
          await cards.deleteSale(card.saleTransactionId, card.updatedAt);
        } catch (error) {
          toast(error.message, true);
          return;
        } finally {
          busy = box.inert = false;
        }
        navigate(origin.route, origin);
      }));
    }
    root.append(box);
  });
  return guardForm(() => busy, () => false);
}

function saleForm(root, toast, initialId, onSaved, id, initialDate) {
  let busy = false;
  let dirty = false;
  loadInto(root, async () => {
    const [catalog, customers, card] = await Promise.all([
      getActiveCatalog(), listCustomers(), id ? cards.getCard(id) : null
    ]);
    if (id && !card) throw new Error("Không tìm thấy gói");
    if (!root.isConnected) return;
    const operationId = crypto.randomUUID();
    const form = el("form", "card card-sale");
    form.autocomplete = "off";
    let service = card;
    let getCustomer = () => card.customerId;
    if (card?.hasActiveUsage) {
      form.append(el("p", "form-hint", "Còn lượt sử dụng chưa xóa. Khóa chủ gói, dịch vụ, số lượt và thời hạn."),
        cardOwner(card), el("p", "", serviceName(card)));
    } else {
      getCustomer = buildCustomerPicker(form, customers, card?.customerId ?? initialId, { required: true });
      buildServicePicker(form, catalog, choice => {
        service = choice;
        dirty = true;
      }, { single: true, initial: card && { title: serviceName(card) } });
    }

    const bought = numeric();
    const bonus = numeric(0);
    function sessions(label, control, minimum) {
      const group = el("div", "form-group");
      control.disabled = !!card?.hasActiveUsage;
      group.append(el("span", "form-label", label), quantityCounter(control, delta => {
        const value = Number(control.value);
        if (!Number.isSafeInteger(value) || !Number.isSafeInteger(value + delta)) return;
        control.value = Math.max(minimum, value + delta);
        control.dispatchEvent(new Event("input", { bubbles: true }));
      }, label));
      return group;
    }
    const total = el("output", "text-primary", "Tổng lượt: —");
    const price = moneyInput();
    const actual = moneyInput();
    const date = input("date", card?.purchaseDate ?? initialDate ?? today());
    date.required = true;
    const term = duration(date);
    const gift = card?.issuedGiftName ? null : grantPicker(catalog,date,(await readBenefits()).templates,()=>[service?.groupId]);
    const immediate=numeric(0);
    const limited = input("checkbox");
    const toggle = el("label", "expiry-toggle");
    toggle.append(limited, el("span", "", "Có ngày hết hạn"));
    const expiry = input("date");
    expiry.value = card?.expiryDate ?? "";
    const deadline = dayField("Ngày hết hạn", expiry);
    deadline.hidden = true;
    limited.onchange = () => {
      deadline.hidden = !limited.checked;
      expiry.disabled = !limited.checked;
      expiry.required = limited.checked;
    };
    const note = el("textarea");
    note.rows = 2;
    note.maxLength = 5000;
    note.value = card?.note ?? "";
    const save = el("button", "btn btn-primary btn-block", "Lưu gói");
    save.type = "submit";
    const pair = (...fields) => {
      const group = el("div", "profile-actions");
      group.append(...fields);
      return group;
    };
    form.append(
      pair(sessions("Lượt mua", bought, 1), sessions("Lượt tặng", bonus, 0)), total,
      pair(field("Giá bán (đ)", price), field("Thực thu (đ)", actual)),
      dayField("Ngày bán", date), ...(id ? [toggle,deadline] : [term.box])
    );
    if (!card?.hasUsageHistory) form.append(field("Lượt gói dùng ngay",immediate));
    const agreement=agreementField(form,actual,card);
    form.append(gift ? gift.box : el("p","form-hint","Đã tặng · "+card.issuedGiftName),
      optionalField("Ghi chú",note),actionDock(save));
    let auto = true;
    actual.oninput = () => { auto = false; };
    price.oninput = () => {
      if (auto) setMoney(actual, price.validity.valid ? readMoney(price, "Giá bán") : null);
      agreement.update();
    };
    bought.oninput = bonus.oninput = () => {
      const sum = Number(bought.value) + Number(bonus.value);
      total.textContent = "Tổng lượt: " + (bought.validity.valid && bonus.validity.valid &&
        Number(bought.value) > 0 && Number.isSafeInteger(sum) ? sum : "—");
    };
    if (card) {
      auto = false;
      bought.value = card.purchasedSessions;
      bonus.value = card.bonusSessions;
      bought.oninput();
      setMoney(price, card.salePrice);
      setMoney(actual, card.receivedAmount);
      limited.checked = Boolean(card.expiryDate);
      limited.onchange();
      save.textContent = "Lưu thay đổi";
      if (card.hasActiveUsage) limited.disabled = expiry.disabled = true;
    }
    form.oninput = form.onchange = event => {
      if (!event.target.matches("[data-money], [type=search]")) dirty = true;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      form.inert = true;
      save.disabled = true;
      let saved;
      try {
        if (!getCustomer()) throw new Error("Vui lòng chọn khách hàng");
        if (!service) throw new Error("Vui lòng chọn dịch vụ");
        const payload = { operationId,
          customerId: getCustomer(), serviceId: service.serviceId, variantId: service.variantId,
          purchasedSessions: integer(bought.value, "Lượt mua"),
          bonusSessions: integer(bonus.value, "Lượt tặng"),
          salePrice: readMoney(price, "Giá bán"),
          agreedAmount:agreement.read(),
          receivedAmount: readMoney(actual, "Thực thu"),
          businessDate: dateValue(date), expiryDate: id ? (limited.checked ? dateValue(expiry) : null) : term.expiry(),
          note: note.value
        };
        payload.immediate=integer(immediate.value,"Lượt gói dùng ngay");
        payload.grant=gift?.read();
        if ((payload.immediate || payload.grant?.immediate || (card && (payload.grant ||
            (payload.agreedAmount ?? null)!==(card.agreedAmount ?? null)))) &&
            !confirm("Lượt gói dùng ngay: "+payload.immediate+
              (payload.grant ? "\nTặng "+payload.grant.name+" · Dùng ngay "+payload.grant.immediate : "")+
              "\nThực thu "+formatMoney(payload.receivedAmount)+" · Lưu gói?")) return;
        saved = card ? await cards.editSale(card.saleTransactionId, {
          ...payload, expectedUpdatedAt: card.updatedAt
        }) : await cards.sellCard(payload);
        dirty = false;
        markMoneyClean(root);
      } catch (error) {
        toast(error.message || "Không thể lưu gói", true);
        return;
      } finally {
        busy = false;
        form.inert = false;
        save.disabled = false;
      }
      onSaved(saved.card.id);
    };
    markMoneyClean(form);
    root.append(form);
  });
  return guardForm(() => busy, () => dirty || hasMoneyChanges(root));
}

function guardForm(isBusy, isDirty) {
  function warnBeforeUnload(event) {
    if (isBusy() || isDirty()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }
  window.addEventListener("beforeunload", warnBeforeUnload);
  return () => {
    if (isBusy() || (isDirty() && !window.confirm("Bỏ nội dung gói chưa lưu?"))) return false;
    window.removeEventListener("beforeunload", warnBeforeUnload);
    return true;
  };
}

export function renderCardScreen(main, route, options, navigate, toast) {
  const origin = options?.origin || { route: "cards" };
  const titles = { "use-card": "Sử dụng gói", cards: "Gói", "sell-card": "Bán gói", "card-detail": "Chi tiết gói" };
  const detail = () => navigate("card-detail", { id: options.id, origin });
  const back = () => navigate(origin.route, origin);
  if (options?.giftAction) {
    const title={detail:"Chi tiết quà",issue:"Tặng quà",edit:"Sửa quà",template:"Mẫu quà tặng"}[options.giftAction];
    const root=screen(main,title,back);
    const guard={};
    loadInto(root,async()=>{
      const profiles=await listCustomers();
      if (options.giftAction!=="detail") return giftEditor(root,options,navigate,toast,buildCustomerPicker,profiles,guard);
      const gift=(await readBenefits()).rows.find(g=>g.id===options.id);
      giftDetail(root,gift,profiles.find(c=>c.id===gift?.customerId),options,navigate,toast,remindBenefit);
    });
    return guardForm(()=>guard.busy,()=>guard.dirty);
  }
  const done = options?.onBack ?? (options?.onUsed ? back :
    options?.fromLedger ? () => navigate("calendar") : detail);
  const editing = route === "sell-card" && options?.id;
  const title = editing ? "Sửa thông tin gói" : options?.transactionId ? "Sửa lượt dùng gói" : titles[route];
  const root = screen(main, title, route === "cards" ? null : editing ? detail : route === "use-card" ? done : back);
  if (route === "use-card") return usageForm(root, toast, options.id, options.onUsed ?? done, options.transactionId,
    options.appointment, options.ownerId, options.onUsed ? origin.initialDate : undefined);
  if (route === "cards") {
    return renderCardList(root, navigate, null, options?.keyword, options?.status, options?.scroll, options?.gifts, options?.filter);
  }
  if (route === "card-detail") return showDetail(root, options, navigate, toast, origin);
  return saleForm(root, toast, origin.initialCustomerId ?? origin.customerId,
    id => navigate("card-detail", { id, origin }), editing, origin.initialDate);
}
