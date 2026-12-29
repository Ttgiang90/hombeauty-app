import { el, btn } from "./form-fields.js";
import { summaryItem } from "./ledger.js";

export const designs = [
  ["classic","Classic"], ["signature","Signature 2.0"], ["luxury","Quiet Luxury"],
  ["zen","Zen Botanical"], ["midnight","Midnight Studio"]
];

// Keep existing IndexedDB identifiers. Aliases select a family without rewriting a saved hue.
export const hues = [
  ["lavender","Tím","713ba2",["plum-velvet","lilac-mist"]],
  ["pink","Hồng khói","a33f65",["dusty-rose"]],
  ["terracotta","Đỏ đất","a84428"],
  ["champagne","Champagne","926621"],
  ["caramel","Mocha","814c37",["mocha"]],
  ["olive","Olive","606d32",["sage-garden"]],
  ["emerald","Lục bảo","00734e"],
  ["teal","Xanh ngọc","027679"],
  ["deep-petrol","Petrol","075665"],
  ["blue","Xanh dương","2866a9",["ocean-mist"]],
  ["midnight-navy","Navy","24356c"],
  ["graphite","Graphite","454752"]
];
export const family = id => hues.find(([key,,,aliases])=>key===id || aliases?.includes(id));
export const tones = [["soft","Dịu nhẹ"],["balanced","Cân bằng"],["deep","Đậm sâu"]];

function blend(seed, gray, strength) {
  return "#"+seed.match(/../g).map(pair=>
    Math.round(gray*(1-strength)+parseInt(pair,16)*strength).toString(16).padStart(2,"0")).join("");
}

// Start from the theme palette before adapting contrast for Comfort mode.
export function renderTone(root) {
  const {tone,theme,mode}=root.dataset;
  const depth=tones.findIndex(([id])=>id===tone);
  const seed=family(theme)?.[2];
  const night=mode==="dark";
  const mix=(gray,strength)=>depth<0 || !seed ? "" : blend(seed,gray,strength);
  const ink=color=>depth<0 ? "" : night ? blend(color,255,.22+.09*depth)
    : blend(color,[104,30,0][depth],[.64,.89,.67][depth]);
  const primary=seed ? ink(seed) : "";
  const tokens={
    primary, accent:night ? primary : mix(255,.16+.032*depth),
    background:night ? mix(12,.18-.05*depth) : mix(255,.027+.014*depth),
    surface:night ? mix(24,.21-.045*depth) : mix(255,.012),
    "surface-secondary":night ? mix(36,.23) : mix(255,.05+.01*depth),
    "primary-soft":night ? mix(38,.32+.04*depth) : mix(255,.063+.011*depth),
    border:night ? mix(84,.46) : mix(255,.18+.038*depth),
    text:night ? mix(255,.055) : mix(18,.24),
    "text-secondary":night ? mix(255,.24) : mix(76,.36)
  };
  // Read the unmodified palette once, including pre-Studio colors. Never
  // compound a previous slider position or persist derived colors.
  for (const role of ["income","expense","warning","danger","control-border","income-soft","expense-soft","warning-soft"])
    root.style.removeProperty("--"+role);
  for (const [role,value] of Object.entries(tokens)) root.style.setProperty("--"+role,value);
  const level=Number(root.dataset.comfort)/100;
  if (mode==="comfort" && level>0) {
    const base=getComputedStyle(root);
    const shades={};
    for (const role of ["surface","background","surface-secondary","primary-soft","accent","border",
        "income-soft","expense-soft","warning-soft","primary","text","text-secondary","income","expense","warning","danger","control-border"]) {
      const color=base.getPropertyValue("--"+role).trim().slice(1);
      const fill=role.endsWith("-soft") || ["surface","background","surface-secondary","accent","border"].includes(role);
      shades[role]=blend(color,fill ? 72 : 0,1-level*(fill ? .35 : .44));
    }
    for (const [role,value] of Object.entries(shades)) root.style.setProperty("--"+role,value);
  }
  for (const swatch of root.querySelectorAll(".hue-choices [data-theme-preview]"))
    swatch.style.setProperty("--primary",ink(family(swatch.dataset.themePreview)[2]));
}

export function mountGallery(container,onSelect) {
  const choices=container.querySelector(".design-choices");
  for (const [id,name] of designs) {
    const button=el("button","design-choice",name);
    button.type="button";
    button.dataset.designChoice=id;
    button.onclick=()=>onSelect(id);
    choices.append(button);
  }
  const box=el("div","month-summary");
  const hero=el("div","ledger-revenue");
  hero.append(summaryItem("Doanh thu minh họa",1200000,"today-net"));
  const bars=el("span","sample-bars");
  bars.setAttribute("aria-hidden","true");
  for (const height of [32,55,43,80,62,100,81]) {
    const bar=el("i");
    bar.style.height=height+"%";
    bars.append(bar);
  }
  hero.append(bars);
  const totals=el("div","summary-grid");
  totals.append(summaryItem("Tổng thu",1200000,"summary-income"),summaryItem("Tổng chi",50000,"summary-expense"),
    summaryItem("Chênh lệch",1150000,"summary-balance"));
  box.append(hero,totals);
  container.querySelector(".design-preview").append(box);
}

export function mountFavorites(panel,read,preview,report) {
  const key="hombeauty.looks";
  const name=panel.querySelector("input");
  const list=panel.querySelector(".looks");
  let looks=[];
  function draw() {
    list.replaceChildren();
    for (const look of looks) {
      const row=el("div","look-row");
      const use=btn(look.name,"btn-text",()=>preview(look));
      const remove=btn("Xóa","btn-text",()=>{
        if (confirm("Xóa bộ “"+look.name+"”?")) store(looks.filter(item=>item!==look));
      });
      remove.setAttribute("aria-label","Xóa "+look.name);
      row.append(use,remove);
      list.append(row);
    }
  }
  function store(next) {
    try {
      localStorage.setItem(key,JSON.stringify(next));
      looks=next;
      name.value="";
      report("");
      draw();
    } catch { report("Không thể lưu bộ giao diện trên thiết bị."); }
  }
  try {
    const rows=JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(rows)) looks=rows.filter(row=>typeof row?.name==="string" && family(row.theme) &&
      ["light","comfort","dark","system"].includes(row.mode) && row.styles);
    draw();
  } catch { report("Không thể đọc bộ giao diện đã lưu."); }
  panel.querySelector("[data-save-look]").onclick=()=>{
    const title=name.value.trim();
    if (!title) return name.focus();
    const other=looks.filter(item=>item.name!==title);
    if (other.length<looks.length && !confirm("Thay thế bộ “"+title+"”?")) return;
    store([{name:title,...read()},...other]);
  };
}
