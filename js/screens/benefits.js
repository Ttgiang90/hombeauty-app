import { profileButton } from "./customer-editor.js";
import { dateValue, dateTimeField } from "./date-time.js";
import { el, btn, input, field, checkField } from "./form-fields.js";
import { createId, today, formatDate, nextRevision } from "../utils.js";
import { cards, calculateCardSummary } from "../services/cards.js";
import { createFinanceWriter, createIncome } from "../services/finance.js";
import { getActiveCatalog } from "../services/catalog.js";
import { changeBenefits, readBenefits, careStage, giftRows, grant, expiryFrom, deadlineLabel, validateOffer } from "../services/benefits.js";

export const change = fn => changeBenefits(createFinanceWriter().atomic,fn);
const number = (value,min=0) => {
  const n=input("number",value ?? "");
  n.min=min;
  n.inputMode="numeric";
  return n;
};
function choice(options,value) {
  const select=el("select");
  for (const [key,label] of options) select.add(new Option(label,key));
  if (value!=null) select.value=value;
  return select;
}

export function duration(date,initial=null) {
  const box=el("div","gift-fields");
  const select=choice([["","Không giới hạn"],["7","7 ngày"],["20","20 ngày"],["30","30 ngày"],["custom","Tùy chỉnh"]],
    initial==null ? "" : [7,20,30].includes(initial) ? initial : "custom");
  select.setAttribute("aria-label","Thời hạn");
  const custom=number(initial,1);
  const wrapper=field("Số ngày",custom);
  const result=el("small","text-secondary");
  const days=()=>select.value==="custom" ? Number(custom.value) : Number(select.value)||null;
  const expiry=()=>expiryFrom(dateValue(date),days());
  const update=()=>{
    wrapper.hidden=custom.disabled=select.value!=="custom";
    try { result.textContent=expiry() ? "Hết hạn cuối ngày "+formatDate(expiry()) : ""; }
    catch { result.textContent="Kiểm tra ngày và thời hạn"; }
  };
  select.onchange=custom.oninput=update;
  date.addEventListener("input",update);
  box.append(field("Thời hạn",select),wrapper,result);
  update();
  return {box,days,expiry};
}

function offerFields(catalog,date,old={},editing=false) {
  const box=el("div","gift-fields");
  const name=input("text",old.name);
  const service=choice([["","Chọn dịch vụ"],...catalog.services.map(s=>[s.id,s.name])],old.serviceId);
  const extra=checkField("Dùng kèm dịch vụ có phí hoặc gói trả trước",!!old.extra);
  service.setAttribute("aria-label","Dịch vụ tặng");
  const benefit=input("text",old.serviceNameSnapshot);
  const update=()=>{
    serviceField.hidden=extra.control.checked;
    benefitField.hidden=!extra.control.checked;
  };
  const serviceField=field("Dịch vụ tặng",service);
  const benefitField=field("Quyền lợi bổ sung",benefit);
  extra.control.onchange=update;
  update();
  const count=number(old.purchasedSessions ?? 1,1);
  const immediate=number(old.immediate ?? 0);
  const limit=duration(date,old.days);
  const conditions=input("text",old.conditions);
  const note=input("text",old.note);
  const group=choice([["","Mọi nhóm"],...catalog.serviceGroups.map(g=>[g.id,g.name])],old.groupId);
  const care=number(old.careDays);
  const warn=number(old.warnDays ?? 3);
  const pair=el("div","profile-actions");
  pair.append(field("Số lượt",count));
  pair.append(field("Dùng ngay",immediate));
  box.append(field("Tên quà",name),extra.wrap,serviceField,benefitField,pair);
  if (!editing) box.append(limit.box);
  else immediate.disabled=service.disabled=extra.control.disabled=benefit.disabled=true;
  const more=el("details","entry-notes");
  more.append(el("summary","form-label","Điều kiện, nhóm và nhắc khách"),field("Điều kiện sử dụng",conditions),
    field("Ghi chú quà",note),field("Nhóm gợi ý",group),field("Chăm sóc sau (ngày, để trống nếu bỏ qua)",care),
    field("Nhắc trước hạn (ngày)",warn));
  box.append(more);
  const id=createId();
  function read() {
    const offer={id,name:name.value.trim(),extra:extra.control.checked,
      serviceId:extra.control.checked ? null : service.value,
      serviceNameSnapshot:extra.control.checked ? benefit.value.trim() : service.selectedOptions[0]?.text,
      purchasedSessions:Number(count.value),immediate:Number(immediate.value),days:limit.days(),
      groupId:group.value||null,conditions:conditions.value.trim(),note:note.value.trim(),
      careDays:care.value==="" ? null : Number(care.value),warnDays:warn.value==="" ? 3 : Number(warn.value)};
    if (editing) Object.assign(offer,{serviceId:old.serviceId,serviceNameSnapshot:old.serviceNameSnapshot});
    validateOffer(offer);
    return offer;
  }
  return {box,read};
}

export function grantPicker(catalog,date,templates,groups=()=>[]) {
  const box=el("details","gift-fields gift-picker");
  const title=el("summary","form-label","Thêm quà tặng");
  const ozone = catalog.services.find(s=>/ozone/i.test(s.name));
  const ideas = [
    {id:"ozone",name:"Hậu mãi hóa chất",serviceId:ozone?.id ?? "",days:20,immediate:1,purchasedSessions:2,careDays:10},
    {id:"keratin",name:"Hấp kèm Keratin",extra:true,serviceNameSnapshot:"Keratin ½ ống",days:30,immediate:0,purchasedSessions:2}
  ];
  const select=choice([["","Không tặng"],...ideas.map(t=>[t.id,t.name]),["custom","Tùy chỉnh nhanh"],...templates.map(t=>[t.id,t.name])]);
  select.setAttribute("aria-label","Mẫu quà");
  box.append(title,field("Mẫu quà",select));
  let fields;
  select.onchange=()=>{
    fields?.box.remove();
    const template=[...templates,...ideas].find(t=>t.id===select.value);
    fields=select.value ? offerFields(catalog,date,template) : null;
    title.textContent=fields ? "Tặng · "+(template?.name ?? "Tùy chỉnh") : "Thêm quà tặng";
    if (template?.id==="ozone") fields.box.append(el("small","form-hint",
      "Gợi ý chăm sóc sau 7–14 ngày · Mặc định 10 ngày, có thể chỉnh trong phần nhắc khách."));
    if (fields) box.append(fields.box);
  };
  box.ontoggle=()=>{
    if (!box.open) return;
    const ids=groups();
    for (const t of templates) {
      const opt=Array.from(select.options).find(o=>o.value===t.id);
      opt.text=(t.groupId && ids.includes(t.groupId) ? "★ Gợi ý · " : "")+t.name;
    }
  };
  return {box,read:()=>{
    if (!fields) return null;
    try { return {...fields.read(),templateId:templates.find(t=>t.id===select.value)?.id ?? null}; } catch(error) { box.open=true; throw error; }
  }};
}

export function giftSelect(state,date,customer,planned) {
  const select=el("select");
  const box=el("div","gift-fields");
  const info=el("small","form-hint");
  select.setAttribute("aria-label","Quà sử dụng");
  box.append(field("Quà sử dụng",select),info);
  const current=()=>state.rows.find(g=>g.id===select.value);
  select.onchange=()=>{
    const g=current();
    info.textContent=g ? [g.serviceNameSnapshot,g.extra && "Dùng kèm dịch vụ có phí hoặc gói trả trước",g.conditions,g.note,deadlineLabel(g)].filter(Boolean).join(" · ") : "";
  };
  let owner=customer(),initial=true;
  function update() {
    const chosen=owner===customer() ? (initial ? planned : select.value) : "";
    initial=false;
    owner=customer();
    select.replaceChildren(new Option("Không dùng quà",""));
    for (const g of state.rows) {
      if (g.customerId!==owner || g.status!=="active" || !g.remainingSessions ||
          dateValue(date)<g.purchaseDate || (g.expiryDate && dateValue(date)>g.expiryDate)) continue;
      select.add(new Option(g.name+" · Còn "+g.remainingSessions+" lượt",g.id));
    }
    if (chosen && !Array.from(select.options).some(o=>o.value===chosen))
      select.add(new Option("Quà không khả dụng · Chọn lại",chosen));
    select.value=chosen||"";
    box.hidden=select.length===1;
    select.onchange();
  }
  update();
  date.addEventListener("input",update);
  return {box,update,read:()=>select.value ? {giftId:select.value,giftRevision:current()?.updatedAt} : {}};
}

export async function visitBenefits(form,catalog,date,customer,planned,groups,includePackage=false,record=null,quantity=null) {
  const state=await readBenefits();
  const gifts=giftSelect(state,date,customer,planned);
  const picker=grantPicker(catalog,date,state.templates,groups);
  const packageList=el("select");
  packageList.setAttribute("aria-label","Gói dùng cùng hóa đơn");
  const packages=field("Gói dùng cùng hóa đơn",packageList);
  packages.hidden=true;
  const box=el("div","gift-fields");
  box.append(packages);
  if (!record?.giftId) box.append(gifts.box);
  if (!record?.issuedGiftId) box.append(picker.box);
  const sale=record && includePackage && !record.appointmentId && !record.issuedGiftId && !record.giftId
    ? checkField("Chuyển thành bán gói",false) : null;
  const bought=number(2,1), immediate=number(0), term=duration(date);
  if (sale) {
    const fields=el("div","gift-fields");
    fields.append(el("small","form-hint","Giữ một dòng dịch vụ. Tổng giá của dòng này là giá cả gói."),
      field("Lượt mua",bought),field("Lượt gói dùng ngay",immediate),term.box);
    box.prepend(sale.wrap);
    let customCount=false;
    bought.addEventListener("input",()=>{ customCount=true; });
    sale.control.onchange=()=>{
      if (sale.control.checked) {
        const count=quantity?.();
        if (!customCount) bought.value=Number.isSafeInteger(count) && count>1 ? count : 2;
        sale.wrap.after(fields);
      }
      else fields.remove();
      packages.hidden=sale.control.checked || packageList.length===1;
      gifts.box.hidden=sale.control.checked || gifts.box.querySelector("select").length===1;
    };
  }
  let active=[],owner,request=0,loading=false;
  async function update() {
    gifts.update();
    if (sale?.control.checked) gifts.box.hidden=true;
    if (!includePackage) return;
    const token=++request;
    const chosen=owner===customer() ? packageList.value : "";
    owner=customer();
    active=[];
    loading=Boolean(owner && dateValue(date));
    packageList.disabled=loading;
    packageList.replaceChildren(new Option("Không dùng gói",""));
    if (chosen) {
      packageList.add(new Option("Gói không khả dụng · Chọn lại",chosen));
      packageList.value=chosen;
    }
    packages.hidden=sale?.control.checked || !chosen;
    if (!loading) return;
    try {
      const rows=await cards.listCustomerCards(owner,dateValue(date));
      if (token!==request) return;
      packageList.options.length=1;
      active=rows.filter(c=>c.effectiveStatus==="active" && c.purchaseDate<=dateValue(date));
      for (const c of active) packageList.add(new Option(c.serviceNameSnapshot+" · Còn "+c.remainingSessions+" lượt",c.id));
      if (chosen && !active.some(c=>c.id===chosen)) packageList.add(new Option("Gói không khả dụng · Chọn lại",chosen));
      packageList.value=chosen;
      packages.hidden=sale?.control.checked || packageList.length===1;
    } catch {
      if (token===request) packages.hidden=sale?.control.checked || !chosen;
    } finally {
      if (token===request) loading=packageList.disabled=false;
    }
  }
  form.addEventListener("change",e=>{ if (e.target===form) update(); });
  date.addEventListener("input",update);
  await update();
  return {box,packageLabel:()=>packageList.selectedOptions[0]?.text,read:()=>{
    if (sale?.control.checked) return {sale:{purchasedSessions:Number(bought.value),
      immediate:Number(immediate.value),expiryDate:term.expiry()},grant:picker.read()};
    if (loading && packageList.value) throw Error("Đang kiểm tra gói. Vui lòng thử lại.");
    const card=active.find(c=>c.id===packageList.value);
    if (packageList.value && !card) throw Error("Chọn lại gói");
    return {...gifts.read(),grant:picker.read(),...(card && {cardId:card.id,expectedCardUpdatedAt:card.updatedAt})};
  }};
}

function editGift(g,patch) {
  return change(value=>{
    const saved=value.gifts.find(item=>item.id===g.id);
    if (!saved || saved.updatedAt!==g.updatedAt) throw Error("Quà đã thay đổi. Mở lại để cập nhật.");
    Object.assign(saved,patch,{updatedAt:nextRevision(saved)});
  });
}

export function extendControl(card,done,toast) {
  const box=el("details","gift-fields");
  const date=input("date",card.expiryDate);
  const term=duration(date,7);
  const save=btn("Xác nhận gia hạn","btn-secondary",async()=>{
    save.disabled=true;
    try {
      const expiryDate=term.expiry();
      if (!expiryDate || expiryDate<=card.expiryDate) throw Error("Chọn số ngày gia hạn");
      if (card.saleTransactionId) await cards.extend(card.saleTransactionId,expiryDate,card.updatedAt);
      else await editGift(card,{expiryDate});
      done();
    } catch(error) { toast(error.message,true); }
    finally { save.disabled=false; }
  });
  term.box.querySelector("option").remove();
  box.append(el("summary","form-label","Gia hạn từ "+formatDate(card.expiryDate)),term.box,save);
  return box;
}

export async function giftEditor(root,options,navigate,toast,customerPicker,profiles,guard) {
  const [catalog,state]=await Promise.all([getActiveCatalog(),readBenefits()]);
  const {giftAction:action,id,origin}=options;
  const template=action==="template";
  const old=(template ? state.templates : state.rows).find(g=>g.id===id);
  if (id && !old) throw Error("Quà không còn khả dụng.");
  const form=el("form","card gift-fields");
  const date=input("date",old?.purchaseDate ?? today());
  const operationId=createId();
  let read,customer;
  if (action==="issue") {
    customer=customerPicker(form,profiles,null,{required:true});
    const picker=grantPicker(catalog,date,state.templates);
    picker.box.open=true;
    picker.box.firstChild.textContent="Chọn quà tặng";
    date.required=true;
    form.append(dateTimeField("Ngày phát hành",date),picker.box);
    read=picker.read;
  } else {
    const fields=offerFields(catalog,date,old,!template);
    form.append(fields.box);
    read=fields.read;
  }
  const save=el("button","btn btn-primary",template ? "Lưu mẫu" : "Lưu quà");
  form.append(save);
  form.oninput=form.onchange=()=>{ guard.dirty=true; };
  form.onsubmit=async event=>{
    event.preventDefault();
    if (guard.busy) return;
    guard.busy=form.inert=true;
    try {
      const offer=read();
      if (!offer) throw Error("Vui lòng chọn quà");
      if (template) await change(value=>{
        const current=value.templates.find(t=>t.id===id);
        if (old && current?.updatedAt!==old.updatedAt) throw Error("Mẫu đã thay đổi.");
        value.templates=value.templates.filter(t=>t.id!==id).concat({...offer,id:id||offer.id,updatedAt:nextRevision(current)});
      });
      else if (old) await editGift(old,{...offer,id:old.id});
      else {
        const customerId=customer();
        if (!customerId) throw Error("Chọn khách hàng");
        if (offer.immediate) {
          if (offer.extra) throw Error("Dùng ngay quyền lợi bổ sung tại Ghi thu cùng dịch vụ có phí.");
          await createIncome({operationId,customerId,businessDate:dateValue(date),items:[],grant:offer});
        } else await change(value=>grant(value,offer,customerId,dateValue(date)));
      }
      guard.busy=guard.dirty=false;
      toast("Đã lưu");
      if (old && !template) navigate("card-detail",{giftAction:"detail",id,origin});
      else navigate(origin.route,origin);
    } catch(error) { toast(error.message,true); }
    finally { guard.busy=form.inert=false; }
  };
  root.append(form);
}

export function giftDetail(root,g,profile,options,navigate,toast,remind) {
  if (!g || !profile) throw Error("Không tìm thấy quà");
  const reload=()=>navigate("card-detail",options);
  const box=el("article","card gift-fields");
  const owner=el("h3","",profile.name);
  owner.append(profileButton(g.customerId));
  box.append(owner,el("strong","",g.name+" · "+g.serviceNameSnapshot),
    el("span","text-primary","Còn "+g.remainingSessions+"/"+g.totalSessions+" lượt"),
    el("span","","Tặng "+formatDate(g.purchaseDate)+" · "+deadlineLabel(g)));
  box.append(el("small","text-secondary","Đã dùng "+g.usedSessions+" lượt"));
  if (g.effectiveStatus==="cancelled") box.append(el("strong","","Đã ngừng"));
  if (g.effectiveStatus==="exhausted") box.append(el("strong","","Hết lượt"));
  if (g.extra) box.append(el("span","","Dùng kèm dịch vụ có phí hoặc gói trả trước"));
  for (const text of [g.conditions,g.note]) if (text) box.append(el("p","form-hint",text));
  if (g.effectiveStatus==="active" && g.purchaseDate<=today()) box.append(
    btn("Dùng quà","btn-primary",()=>navigate("income",{initialCustomerId:g.customerId,giftId:g.id,onBack:reload})),
    btn("Đặt lịch","btn-secondary",()=>navigate("book",{customerId:g.customerId,giftId:g.id})),
    btn("Nhắc khách","btn-secondary",()=>remind(g,profile,toast)));
  const origin={...options,route:"card-detail"};
  const invoice=id=>id===g.issueId && g.issueType==="card_sale"
    ? navigate("card-detail",{saleId:id,origin})
    : navigate("edit-finance",{route:"edit-finance",kind:"income",id,origin});
  if (g.issueId) box.append(btn("Xem hóa đơn phát hành","btn-text",()=>invoice(g.issueId)));
  box.append(btn("Sửa quà","btn-secondary",()=>navigate("card-detail",{...options,giftAction:"edit"})));
  if (g.expiryDate) box.append(extendControl(g,reload,toast));
  const label=g.status==="active" ? "Ngừng quyền lợi" : "Kích hoạt lại";
  box.append(btn(label,"btn-text",async()=>{
    if (!confirm(label+"?")) return;
    try { await editGift(g,{status:g.status==="active"?"cancelled":"active"}); reload(); }
    catch(error){toast(error.message,true);}
  }));
  box.append(el("h3","card-title","Lịch sử sử dụng"));
  for (const u of g.usages.sort((a,b)=>b.businessDate.localeCompare(a.businessDate)))
    box.append(btn(formatDate(u.businessDate)+" · "+u.sessionsUsed+" lượt · Hóa đơn","btn-text",()=>invoice(u.transactionId)));
  if (!g.usages.length) box.append(el("small","text-secondary","Chưa sử dụng"));
  root.append(box);
}

export function markReminder(card,stage,later=false) {
  return change((state,data)=>{
    let current;
    if (card.saleTransactionId) {
      const row=data.cards.find(c=>c.id===card.id && !c.deletedAt);
      if (row) current={...row,...calculateCardSummary(row,data.cardUsages)};
    } else current=giftRows(data).find(g=>g.id===card.id);
    if (!current || current.customerId!==card.customerId || !stage || careStage(current)!==stage)
      throw Error("Mốc nhắc đã thay đổi");
    const existing=state.reminders.find(r=>r.id===card.id && r.customerId===card.customerId && r.stage===stage);
    if (existing && !existing.until) throw Error("Đã nhắc mốc này");
    const record={id:card.id,customerId:card.customerId,stage,at:new Date().toISOString()};
    if (later) record.until=expiryFrom(today(),1);
    if (existing) state.reminders.splice(state.reminders.indexOf(existing),1);
    state.reminders.push(record);
  });
}
