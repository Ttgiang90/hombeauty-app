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
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.required = true;
  input.dataset.money = "";
  input.addEventListener("focus",()=>attachThousands(input));
  let replace = false;
  input.addEventListener("pointerdown",()=>{replace=document.activeElement!==input;});
  input.addEventListener("click",()=>{if (replace) input.select(); replace=false;});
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

// A single transient key follows only the active money control. No wrapper
// changes the grid, tab order or labels of the host form.
function attachThousands(input) {
  if (input.readOnly || input.disabled) return;
  const key = document.createElement("button");
  key.className = "money-k";
  key.type = "button";
  key.textContent = "K";
  key.setAttribute("aria-label","K · Thêm ba số 0");
  key.tabIndex = -1;
  const host = input.closest("dialog") ?? document.body;
  host.append(key);
  const events = [[window,"scroll"],[window,"resize"],[window.visualViewport,"resize"],[window.visualViewport,"scroll"]];
  function cleanup() {
    key.remove();
    observer.disconnect();
    for (const [target,event] of events) target?.removeEventListener(event,place,true);
  }
  function place() {
    if (!input.isConnected || input.disabled || input.readOnly) return cleanup();
    const rect = input.getBoundingClientRect();
    key.style.top = (rect.top+(rect.height-44)/2)+"px";
    key.style.left = (rect.right-44)+"px";
    key.hidden = !rect.width || rect.top<0;
  }
  const observer = new MutationObserver(()=>{ if (!input.isConnected) cleanup(); });
  observer.observe(document.body,{childList:true,subtree:true});
  input.addEventListener("blur",cleanup,{once:true});
  for (const [target,event] of events) target?.addEventListener(event,place,true);
  key.onpointerdown = key.onmousedown = e=>e.preventDefault();
  key.onclick = () => {
    const n = parseMoney(input.value);
    if (n==null || !Number.isSafeInteger(n*1000) || input.validity.customError) return;
    setMoney(input,n*1000);
    input.setSelectionRange(input.value.length,input.value.length);
    input.dispatchEvent(new Event("input",{bubbles:true}));
  };
  place();
}
