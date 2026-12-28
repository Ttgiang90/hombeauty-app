function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function btn(text, style, action) {
  const n = el("button", "btn " + style, text);
  n.type = "button";
  if (action) n.addEventListener("click", action);
  return n;
}

export function optionalField(label, control) {
  const wrap = el("details", "entry-notes");
  const title = el("summary", "form-label", label);
  const update = () => { title.textContent = label + (control.value.trim() ? " · Đã nhập" : ""); };
  update();
  control.setAttribute("aria-label", label);
  control.addEventListener("input", update);
  control.addEventListener("invalid", () => { wrap.open = true; });
  wrap.append(title, control);
  return wrap;
}

function field(label, control) {
  const n = el("label", "form-group");
  n.append(el("span", "form-label", label), control);
  return n;
}

function input(type, value = "") {
  const n = el("input");
  n.type = type;
  n.value = value;
  return n;
}

function checkField(label, checked) {
  const wrap = el("label", "form-group");

  wrap.style.minHeight = "44px";
  wrap.style.flexDirection = "row";
  wrap.style.alignItems = "center";
  wrap.style.gap = "10px";

  const control = input("checkbox");

  control.checked = checked;
  control.style.width = "20px";
  control.style.minHeight = "20px";
  control.style.height = "20px";
  control.style.flexShrink = "0";

  wrap.append(
    control,
    el("span", "form-label", label)
  );

  return { wrap, control };
}

export { el, btn, input, field, checkField };

export function closeDialog(dialog) {
  const close = btn("×","btn-text popup-close",()=>dialog.close());
  close.setAttribute("aria-label","Đóng");
  return close;
}
