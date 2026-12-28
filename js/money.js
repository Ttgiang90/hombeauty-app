import { formatMoney, formatNumber } from "./utils.js";

// Calendar only. Round the magnitude to the nearest 100 or 10,000 đồng,
// then reuse the exact formatter, including promotion of 999.95K to 1M.
export function calendarMoney(amount) {
  const value = BigInt(amount);
  const magnitude = value < 0n ? -value : value;
  if (magnitude < 1000n) return formatNumber(value);
  const step = magnitude < 1000000n ? 100n : 10000n;
  const rounded = (magnitude + step / 2n) / step * step;
  return compactMoney(value < 0n ? -rounded : rounded);
}

// Catalog and service choices always preserve the exact price.
export function compactMoney(amount, full = formatMoney) {
  const value = BigInt(amount);
  const magnitude = value < 0n ? -value : value;
  const unit = magnitude >= 1000000n ? 1000000n : 1000n;
  const hundredth = unit / 100n;
  if (magnitude < unit || magnitude % hundredth !== 0n) return full(amount);
  const fraction = String((magnitude % unit) / hundredth).padStart(2, "0").replace(/0+$/, "");
  return (value < 0n ? "-" : "") + String(magnitude / unit) +
    (fraction ? "," + fraction : "") + (unit === 1000n ? "K" : "M");
}

const integer = /^(?:[0-9]+|[1-9][0-9]{0,2}(?:\.[0-9]{3})+)$/;

// null is an empty field, NaN is an invalid draft. Neither is zero.
export function parseMoney(text) {
  if (text === "") return null;
  if (!integer.test(text)) return NaN;
  const amount = Number(text.replaceAll(".", ""));
  return Number.isSafeInteger(amount) ? amount : NaN;
}

export function readMoney(input, label) {
  const amount = parseMoney(input.value);
  if (!Number.isSafeInteger(amount) || input.validity.customError) {
    throw Error(label + " không hợp lệ");
  }
  return amount;
}

export function setMoney(input, amount) {
  input.value = amount == null ? "" : formatNumber(amount);
  input.setCustomValidity("");
}

export function moneyChanged(input) {
  return input.validity.customError || parseMoney(input.value) !== parseMoney(input.defaultValue);
}

export function markMoneyClean(root) {
  for (const input of root.querySelectorAll("[data-money]")) {
    input.defaultValue = input.value;
    input.setCustomValidity("");
  }
}

export function hasMoneyChanges(root) {
  return [...root.querySelectorAll("[data-money]")].some(moneyChanged);
}

export function moneyInput(initial = null) {
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "none";
  input.autocomplete = "off";
  input.required = true;
  input.dataset.money = "";
  // A pointer must finish its click before scrolling the field. Programmatic
  // focus (including form autofocus) has no click to wait for.
  let replace = false;
  input.addEventListener("pointerdown",()=>{replace=document.activeElement!==input;});
  input.addEventListener("pointercancel",()=>{replace=false;});
  input.addEventListener("focus",()=>{
    if (!replace) openPad(input);
  });
  input.addEventListener("click",()=>{
    if (replace) input.select();
    replace=false;
    openPad(input);
  });
  input.addEventListener("keydown",e=>{
    if (e.key==="Escape" && activePad?.input===input) {
      e.preventDefault();
      activePad.close();
    } else if (e.key==="ArrowDown" && !activePad) {
      e.preventDefault();
      openPad(input);
    }
  });
  input.defaultValue = initial == null ? "" : formatNumber(initial);

  let before;
  function rememberSelection() {
    before = { text: input.value, start: input.selectionStart, end: input.selectionEnd };
  }
  input.addEventListener("beforeinput", rememberSelection);

  input.addEventListener("paste", event => {
    if (input.readOnly || input.disabled) return;
    if (!event.clipboardData) return;
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const amount = parseMoney(text);
    if (!Number.isSafeInteger(amount)) {
      input.setCustomValidity("Số tiền dán không hợp lệ. Hãy nhập lại hoặc dán số nguyên VND.");
      input.reportValidity();
      return;
    }
    const data = text.replaceAll(".", "");
    rememberSelection();
    input.setRangeText(data, input.selectionStart, input.selectionEnd, "end");
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data }));
  });

  input.addEventListener("input", event => {
    const previous = before;
    before = null;
    if (event.isComposing) return;
    let text = input.value;
    let caret = input.selectionStart;

    // Only discard separators from a previously valid field during a digit
    // edit. Replacements, malformed pastes and unknown input are parsed strictly.
    if (previous && integer.test(previous.text)) {
      const { text: old, start, end } = previous;
      const deleting = event.inputType?.startsWith("delete");
      const inserting = /^[0-9]+$/.test(event.data ?? "") &&
        text === old.slice(0, start) + event.data + old.slice(end);
      if (deleting || inserting) {
        // A single backspace/delete at a grouping dot should remove a digit.
        if (deleting && start === end && old[caret] === "." &&
            text === old.slice(0, caret) + old.slice(caret + 1)) {
          if (event.inputType === "deleteContentBackward") caret--;
          text = text.slice(0, caret) + text.slice(caret + 1);
        }
        caret = text.slice(0, caret).replaceAll(".", "").length;
        text = text.replaceAll(".", "");
      }
    }

    const amount = parseMoney(text);
    if (Number.isNaN(amount)) {
      input.setCustomValidity("Nhập số nguyên VND hợp lệ trong giới hạn cho phép.");
      return;
    }
    const right = text.slice(caret).replaceAll(".", "").length;
    setMoney(input, amount);
    let pos = input.value.length;
    for (let digits = 0; pos && digits < right;) {
      if (input.value[--pos] !== ".") digits++;
    }
    input.setSelectionRange(pos, pos);
  });
  return input;
}

let activePad;
function openPad(input) {
  if (!input.isConnected || input.readOnly || input.disabled || activePad?.input === input) return;
  activePad?.close();
  const pad = document.createElement("div");
  pad.className = "money-pad";
  pad.setAttribute("role","group");
  pad.setAttribute("aria-label","Bàn phím tiền");
  const scope = input.closest("dialog") ?? document.body;
  const html = document.documentElement;
  const controller = new AbortController();
  const options = {signal:controller.signal};
  function close() {
    if (activePad?.input !== input) return;
    activePad = null;
    controller.abort();
    observer.disconnect();
    size.disconnect();
    pad.remove();
    html.style.removeProperty("--pad-height");
  }
  function edit(key) {
    if (activePad?.input !== input || !pad.isConnected) return;
    if (input.disabled || input.readOnly || !input.isConnected) return close();
    if (key === "Hoàn tất") {
      close();
      input.blur();
      return;
    }
    input.focus({preventScroll:true});
    const del = key === "⌫";
    if (key === "K") {
      const value = parseMoney(input.value);
      if (value == null || input.validity.customError || !Number.isSafeInteger(parseMoney(String(value)+"000"))) return;
      input.setSelectionRange(input.value.length,input.value.length);
    }
    if (key === "Xóa hết") input.select();
    const data = key==="K" ? "000" : del || key==="Xóa hết" ? "" : key;
    const inputType = data ? "insertText" : "deleteContentBackward";
    const {selectionStart:start,selectionEnd:end} = input;
    if (!input.dispatchEvent(new InputEvent("beforeinput",{bubbles:true,cancelable:true,inputType,data}))) return;
    input.setRangeText(data,del && start===end ? Math.max(0,start-1) : start,end,"end");
    input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType,data}));
  }
  for (const key of ["Xóa hết","Hoàn tất",..."123456789K0⌫"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-secondary";
    button.textContent = key;
    if (key==="⌫") button.setAttribute("aria-label","Xóa một chữ số");
    if (key==="K") button.setAttribute("aria-label","K · Thêm ba số 0");
    button.onmousedown = e=>e.preventDefault();
    button.onclick = ()=>edit(key);
    pad.append(button);
  }
  const observer = new MutationObserver(()=>{
    if (!input.isConnected || input.disabled || input.readOnly || !input.getClientRects().length) close();
  });
  const viewport = window.visualViewport;
  function syncViewport() {
    // iOS can keep the previous native keyboard visible during a focus change.
    pad.hidden = !!viewport && viewport.scale===1 && innerHeight-viewport.height>100;
    if (pad.hidden) html.style.removeProperty("--pad-height");
  }
  const size = new ResizeObserver(()=>{
    if (pad.hidden || !pad.isConnected) return;
    html.style.setProperty("--pad-height",pad.offsetHeight+"px");
    input.scrollIntoView({block:"nearest",behavior:"instant"});
  });
  activePad = {input,close};
  syncViewport();
  viewport?.addEventListener("resize",syncViewport,options);
  scope.append(pad);
  size.observe(pad);
  observer.observe(scope,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled","hidden","readonly"]});
  function outside(e) {
    if (!pad.contains(e.target) && e.target!==input) close();
  }
  document.addEventListener("click",outside,{...options,capture:true});
  document.addEventListener("focusin",e=>{
    // Keep checkbox and radio targets still until their click has landed.
    if (e.target.matches("input:not([type=checkbox],[type=radio]), textarea, select")) outside(e);
  },options);
  document.addEventListener("keydown",e=>{
    if (e.key==="Tab" || e.key==="Escape") close();
  },options);
  window.addEventListener("pagehide",close,options);
  scope.addEventListener("close",close,options);
}
