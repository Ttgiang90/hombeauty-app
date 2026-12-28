// Preview examples are view-only. Never open a store or attach business actions.
import { el } from "./form-fields.js";
import { line } from "./fund-fields.js";
import { summaryItem } from "./ledger.js";
import { statusPill } from "./appointments.js";
import { monthGrid } from "./month-grid.js";

export const designs = [
  ["classic","Classic","lavender"], ["signature","Signature 2.0","lavender"],
  ["luxury","Quiet Luxury","caramel"], ["zen","Zen Botanical","olive"],
  ["midnight","Midnight Studio","blue"]
];

function week() {
  const grid = monthGrid("2026-06","2026-06-04","2026-06-02",new Map([
    ["2026-06-02",{records:[{kind:"income"}], income:450000}],
    ["2026-06-04",{records:[{kind:"income"}], income:1200000,expense:50000}]
  ]));
  for (const [i,cell] of [...grid.querySelectorAll("button")].entries()) {
    if (i>=7) cell.remove();
    else {
      const day=el("span",cell.className);
      day.append(...cell.childNodes);
      cell.replaceWith(day);
    }
  }
  return grid;
}

function sample(screen) {
  if (screen==="agenda") {
    const agenda=el("div","appointments");
    for (const [hour,status,name] of [["09:30","completed","Gội chăm sóc"],["14:00","pending","Cắt và tạo kiểu"]]) {
      const card=el("div","card appointment-row "+status);
      const top=el("div","screen-heading");
      const tag=el("span","appointment-status");
      tag.append(statusPill(status));
      top.append(el("strong","appointment-time",hour),tag);
      card.append(top,el("span","",name));
      agenda.append(card);
    }
    return agenda;
  }
  if (screen==="wallet") {
    const wallet=el("div","personal");
    const hero=el("div","card fund-hero");
    hero.append(el("h3","","Có thể chi linh hoạt"),el("strong","","2.400.000 ₫"),line("Gợi ý mỗi ngày",120000));
    wallet.append(hero,week());
    return wallet;
  }
  const box=el("div","month-summary");
  const hero=el("div","ledger-revenue");
  hero.append(summaryItem("Doanh thu ròng hôm nay",1200000,"today-net"));
  const totals=el("div","summary-grid");
  totals.append(summaryItem("Tổng thu",1650000,"summary-income"),summaryItem("Tổng chi",50000,"summary-expense"),
    summaryItem("Chênh lệch",1600000,"summary-balance"));
  box.append(hero,totals);
  const ledger=el("div","ledger");
  ledger.append(box,week());
  return ledger;
}

export function mountGallery(container,onSelect) {
  const preview=container.querySelector(".design-preview");
  const choices=container.querySelector(".design-choices");
  for (const [id,name,hue] of designs) {
    const button=el("button","design-choice");
    button.type="button";
    button.dataset.designChoice=id;
    button.setAttribute("aria-label",name);
    const miniature=el("span","design-sample");
    miniature.dataset.sample=id;
    miniature.dataset.themePreview=hue;
    miniature.setAttribute("aria-hidden","true");
    const hero=el("span","ledger-revenue");
    hero.append(summaryItem("Thu hôm nay",1200000,"today-net"));
    const bars=el("span","sample-bars");
    for (let i=0;i<7;i++) bars.append(el("i"));
    miniature.append(hero,bars);
    button.append(miniature,el("span","design-name",name));
    button.onclick=()=>onSelect(id);
    choices.append(button);
  }
  function view(screen) {
    preview.replaceChildren(sample(screen));
    for (const tab of container.querySelectorAll("[data-screen]"))
      tab.setAttribute("aria-pressed",String(tab.dataset.screen===screen));
  }
  for (const tab of container.querySelectorAll("[data-screen]")) tab.onclick=()=>view(tab.dataset.screen);
  view("ledger");
}
