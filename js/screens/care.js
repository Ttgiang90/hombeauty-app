import { profileButton } from "./customer-editor.js";
import { el,btn } from "./form-fields.js";
import { getAll } from "../db.js";
import { cards } from "../services/cards.js";
import { careTask,readBenefits,deadlineLabel } from "../services/benefits.js";
import { remindBenefit } from "./messages.js";
import { extendControl,markReminder } from "./benefits.js";
import { formatDate,today } from "../utils.js";

const labels={today:"Hết hạn hôm nay",expiry:"Sắp hết hạn",care:"Đến lúc chăm sóc",
  expired:"Đã hết hạn còn lượt",later:"Nhắc lại sau",unused:"Còn lượt",handled:"Đã xử lý",done:"Đã nhắc"};
let revision=0, view;
export function renderCare(root,navigate,toast) {
  view={root,navigate,toast};
  return refreshCare();
}

export async function refreshCare() {
  const token=++revision;
  if (!view?.root.isConnected) view=null;
  try {
    const day=today();
    const [state,packages]=await Promise.all([readBenefits(day),cards.listCards(day)]);
    const rows=[...state.rows,...packages];
    const profiles=rows.length ? await getAll("customers") : [];
    if (token!==revision) return;
    const customers=new Map(profiles.filter(c=>!c.deletedAt).map(c=>[c.id,c]));
    const reminders=new Map();
    for (const mark of state.reminders) {
      if (!reminders.has(mark.id)) reminders.set(mark.id,[]);
      reminders.get(mark.id).push(mark);
    }
    const tasks=rows.filter(c=>customers.has(c.customerId)).map(card=>({
      card,owner:customers.get(card.customerId),...careTask(card,reminders.get(card.id) ?? [],day)
    }));
    const count=tasks.filter(t=>t.pending).length;
    const nav=document.querySelector("nav [data-route=assistant]");
    if (nav) {
      nav.querySelector(".care-count")?.remove();
      if (count) {
        const badge=el("span","care-count",count>99 ? "99+" : String(count));
        badge.setAttribute("aria-hidden","true");
        nav.append(badge);
        nav.setAttribute("aria-description",count+" việc chăm sóc đến hạn");
      } else nav.removeAttribute("aria-description");
    }
    if (!view?.root.isConnected) return;
    const {root,navigate,toast}=view;
    const buckets=new Map(Object.keys(labels).map(key=>[key,[]]));
    for (const {card,owner,stage,done,later,history} of tasks) {
      if (!stage && !history.length) continue;
      const row=el("article","card gift-fields");
      const title=el("strong","",owner.name+" · "+(card.name||card.serviceNameSnapshot));
      title.append(profileButton(owner.id));
      row.append(title,
        el("span","text-secondary",card.remainingSessions+" lượt · "+deadlineLabel(card)));
      if (later) row.append(el("small","form-hint","Nhắc lại "+formatDate(later)));
      for (const r of history.reverse()) row.append(el("small","form-hint",
        (labels[r.stage.split(":")[0]] || "Nhắc dùng")+" · "+
        new Date(r.at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})));
      if (stage) {
        const expired=stage.startsWith("expired:");
        if (!expired) {
          const actions=el("div","profile-actions");
          actions.append(btn("Nhắc khách","btn-secondary",()=>remindBenefit(card,owner,toast)),
            btn("Đặt lịch","btn-primary",()=>navigate("book",{
              customerId:owner.id,[card.saleTransactionId?"cardId":"giftId"]:card.id})));
          row.append(actions);
        }
        if (!done) {
          const mark=async defer=>{
            if (!defer && !confirm(expired ? "Xác nhận đã xử lý quyền lợi hết hạn của "+owner.name+"?" : "Xác nhận đã liên hệ "+owner.name+"?")) return;
            try { await markReminder(card,stage,defer); }
            catch(error) { toast(error.message,true); }
          };
          const more=el("div","profile-actions");
          more.append(btn(expired ? "Đã xử lý" : "Đã liên hệ","btn-text",()=>mark(false)));
          if (!later && stage!=="unused") more.append(btn("Nhắc ngày mai","btn-text",()=>mark(true)));
          row.append(more);
        }
        if (card.expiryDate) row.append(extendControl(card,refreshCare,toast));
      }
      const complete=history.at(0)?.stage.startsWith("expired:") ? "handled" : "done";
      buckets.get(!stage || done ? complete : later ? "later" : stage.split(":")[0]).push(row);
    }
    root.replaceChildren();
    for (const [key,items] of buckets) if (items.length)
      root.append(el("h3","card-title",labels[key]+" · "+items.length),...items);
    if (!root.childElementCount) root.append(el("p","form-hint","Chưa có quyền lợi cần chăm sóc."));
  } catch(error) { view?.toast(error.message,true); }
}
