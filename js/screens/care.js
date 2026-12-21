import { el,btn } from "./form-fields.js";
import { listCustomers } from "../services/customers.js";
import { cards } from "../services/cards.js";
import { careStage,readBenefits,deadlineLabel } from "../services/benefits.js";
import { remindBenefit } from "./messages.js";

export async function renderCare(root,navigate,toast) {
  try {
    const [state,packages,profiles]=await Promise.all([readBenefits(),cards.listCards(),listCustomers()]);
    const customers=new Map(profiles.map(c=>[c.id,c]));
    const buckets=new Map(["Đến lúc chăm sóc","Sắp hết hạn","Còn lượt","Đã nhắc"].map(label=>[label,[]]));
    for (const card of [...state.rows,...packages]) {
      const stage=careStage(card);
      const owner=customers.get(card.customerId);
      if (!owner) continue;
      const marks=state.reminders.filter(r=>r.id===card.id && r.customerId===owner.id);
      const done=marks.some(r=>r.stage===stage);
      if (!stage && !marks.length) continue;
      const row=el("article","card gift-fields");
      row.append(el("strong","",owner.name+" · "+(card.name||card.serviceNameSnapshot)),
        el("span","text-secondary",card.remainingSessions+" lượt · "+deadlineLabel(card)));
      for (const r of marks.slice().reverse()) row.append(el("small","form-hint",
        (r.stage.startsWith("care")?"Chăm sóc":r.stage.startsWith("expiry")?"Nhắc hạn":"Nhắc dùng")+
        " · "+new Date(r.at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})));
      if (stage) {
        const actions=el("div","profile-actions");
        actions.append(btn("Nhắc khách","btn-secondary",()=>remindBenefit(card,owner,toast,()=>renderCare(root,navigate,toast))),
          btn("Đặt lịch","btn-primary",()=>navigate("book",{customerId:owner.id,
            [card.saleTransactionId?"cardId":"giftId"]:card.id})));
        row.append(actions);
      }
      const label=!stage || done ? "Đã nhắc" : stage.startsWith("care") ? "Đến lúc chăm sóc" :
        stage.startsWith("expiry") ? "Sắp hết hạn" : "Còn lượt";
      buckets.get(label).push(row);
    }
    root.replaceChildren();
    for (const [title,rows] of buckets) if (rows.length) root.append(el("h3","card-title",title+" · "+rows.length),...rows);
    if (!root.childElementCount) root.append(el("p","form-hint","Chưa có quyền lợi cần chăm sóc."));
  } catch(error) { toast(error.message,true); }
}
