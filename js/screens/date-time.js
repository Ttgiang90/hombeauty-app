import { closeDialog } from "./form-fields.js";
import { today } from "../utils.js";
import { validateDate, validateTime } from "../validation.js";
import { icon } from "../icons.js";
import { el, btn } from "./form-fields.js";

const pad = n => String(n).padStart(2,"0");
const display = iso => iso.split("-").reverse().join("/");

export function parseDay(text, year) {
  const value = text.trim();
  const match = /^(\d{2})(\d{2})(\d{4})?$/.exec(value) ||
    /^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/.exec(value);
  return validateDate(match ? (match[3] || year)+"-"+match[2]+"-"+match[1] : value);
}

export function parseClock(text) {
  const value = text.trim();
  const match = /^(\d{1,2}):?(\d{2})$/.exec(value);
  return validateTime(match ? pad(match[1])+":"+match[2] :
    /^\d{1,2}$/.test(value) ? pad(value)+":00" : value);
}

const allowed = (control,day) => (!control.min || day>=control.min) && (!control.max || day<=control.max);
export function dateValue(control) {
  try {
    const day = parseDay(control.value,control.dataset.year);
    return allowed(control,day) ? day : "";
  } catch { return ""; }
}

export function timeValue(control) {
  try { return parseClock(control.value); } catch { return ""; }
}

function action(label, fn, symbol) {
  const button = btn(label,"btn-text",fn);
  if (symbol) {
    button.innerHTML = icon(symbol);
    button.setAttribute("aria-label",label);
  }
  return button;
}

function calendar(dialog, control, select) {
  const now = today();
  const selected = dateValue(control) || control.dataset.last || now;
  const cursor = new Date(selected.slice(0,7)+"-01T00:00:00Z");
  const title = el("strong");
  title.setAttribute("aria-live","polite");
  const bar = el("div","dt-bar");
  const previous = action("Tháng trước",()=>move(-1),"back");
  const next = action("Tháng sau",()=>move(1),"next");
  bar.append(previous,title,next);
  const grid = el("div","dt-grid");
  function move(step) {
    cursor.setUTCMonth(cursor.getUTCMonth()+step);
    const prefix = cursor.toISOString().slice(0,7);
    title.textContent = "Tháng "+prefix.slice(5)+" / "+prefix.slice(0,4);
    previous.disabled = prefix <= (control.min || "0001-01-01").slice(0,7);
    next.disabled = prefix >= (control.max || "9999-12-31").slice(0,7);
    grid.replaceChildren();
    for (const name of ["T2","T3","T4","T5","T6","T7","CN"]) grid.append(el("small","",name));
    const end = new Date(cursor);
    end.setUTCMonth(end.getUTCMonth()+1,0);
    for (let n=1;n<=end.getUTCDate();n++) {
      const day = prefix+"-"+pad(n);
      const button = action(String(n),()=>select(day));
      if (n===1) button.style.gridColumnStart = 1+(cursor.getUTCDay()+6)%7;
      button.disabled = !allowed(control,day);
      button.setAttribute("aria-label",display(day));
      button.setAttribute("aria-pressed",String(day===selected));
      if (day===now) button.setAttribute("aria-current","date");
      grid.append(button);
    }
  }
  move(0);
  const quick = el("div","dt-bar");
  for (const [label,offset] of [["Hôm nay",0],["Ngày mai",1],["+7 ngày",7]]) {
    const value = new Date(now);
    value.setUTCDate(value.getUTCDate()+offset);
    const day = value.toISOString().slice(0,10);
    if (allowed(control,day)) quick.append(action(label,()=>select(day)));
  }
  dialog.append(bar,grid,quick);
}

function clock(dialog,control,select) {
  const grid = el("div","dt-grid dt-hours");
  const selected = timeValue(control);
  const hour = selected ? selected.slice(0,2) : new Intl.DateTimeFormat("en-GB",
    {hour:"2-digit",hourCycle:"h23",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date());
  let start;
  for (let i=0;i<96;i++) {
    const value = pad(Math.floor(i/4))+":"+pad(i%4*15);
    const button = action(value,()=>select(value));
    button.setAttribute("aria-pressed",String(value===selected));
    if (value===hour+":00") start=button;
    grid.append(button);
  }
  dialog.append(grid);
  return () => { if (start) grid.scrollTop += start.getBoundingClientRect().top-grid.getBoundingClientRect().top-grid.clientHeight/3; };
}

// Keep the draft untouched while typing. Business handlers read canonical
// values even when Enter submits before focus leaves the field.
export function dateTimeField(label,control,inline=false) {
  const isDay = control.type==="date";
  const initial = control.value;
  const read = isDay ? dateValue : timeValue;
  const wrap = el("div","dt-field");
  const box = el("div","dt-box");
  control.type = "text";
  control.dataset.kind = isDay ? "date" : "time";
  control.setAttribute("aria-label",label);
  control.inputMode = "numeric";
  control.autocomplete = "off";
  control.placeholder = isDay ? "DD/MM/YYYY" : "HH:MM";
  if (isDay) control.dataset.year = (initial || today()).slice(0,4);
  function sync(commit) {
    const value = read(control);
    const invalid = control.value && !value;
    control.setCustomValidity(invalid ? (isDay ? "Kiểm tra ngày và khoảng ngày cho phép." : "Nhập giờ từ 00:00 đến 23:59.") : "");
    if (commit && value) {
      control.value = isDay ? display(value) : value;
      if (isDay) {
        control.dataset.year = value.slice(0,4);
        control.dataset.last = value;
      }
    }
    control.setAttribute("aria-invalid",String(Boolean(commit && invalid)));
  }
  sync(true);
  control.addEventListener("input",()=>sync(false),true);
  control.addEventListener("change",()=>sync(true),true);
  control.addEventListener("blur",()=>sync(true));
  let entering = false;
  control.addEventListener("pointerdown",()=>{ entering = document.activeElement!==control; });
  control.addEventListener("focus",()=>control.select());
  control.addEventListener("click",()=>{
    if (entering) control.select();
    entering=false;
  });
  const open = action(isDay ? "Mở lịch" : "Chọn giờ",()=>{
    if (control.disabled || document.querySelector(".dt-picker[open]")) return;
    // Safari does not focus a tapped button. Release the keyboard and keep
    // modal focus restoration away from the select-on-focus text field.
    document.activeElement?.blur();
    open.focus({preventScroll:true});
    const dialog = el("dialog","dt-picker");
    dialog.setAttribute("aria-label","Chọn · "+label);
    const header = el("div","dt-bar");
    header.tabIndex = -1;
    header.autofocus = true;
    header.append(el("strong","",label),closeDialog(dialog));
    dialog.append(header);
    dialog.onclose = ()=>dialog.remove();

    const select = value => {
      control.value = value;
      sync(true);
      dialog.close();
      for (const type of ["input","change"]) control.dispatchEvent(new Event(type,{bubbles:true}));
    };
    // Never make the page inert until the complete picker is ready.
    const position = (isDay ? calendar : clock)(dialog,control,select);
    document.body.append(dialog);
    try {
      dialog.showModal();
      position?.();
    } catch {
      dialog.remove();
      control.focus();
    }
  },isDay ? "calendar" : "appointments");
  open.setAttribute("aria-haspopup","dialog");
  box.append(control,open);
  if (inline) return box;
  wrap.append(el("span","form-label",label),box);
  return wrap;
}
