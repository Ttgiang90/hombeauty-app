// Header preferences never enter settings, backup or the application metadata.
const key = "hombeauty.identity";
const defaults = { logo: true, name: true, text: "Hôm Beauty", font: "modern" };
const fonts = ["modern", "serif", "bold"];

function sanitize(value) {
  const text = typeof value?.text === "string"
    ? value.text.slice(0, 80).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "").trim()
    : "";
  return {
    logo: value?.logo !== false,
    name: value?.name !== false,
    text: text || defaults.text,
    font: fonts.includes(value?.font) ? value.font : defaults.font
  };
}

let current = defaults;
try {
  current = sanitize(JSON.parse(localStorage.getItem(key)));
} catch {
  // Missing storage or malformed JSON should not prevent startup.
}

function paint(brand) {
  brand.classList.toggle("no-logo", !current.logo);
  const name = brand.querySelector(".brand-name");
  name.hidden = !current.name;
  name.dataset.font = current.font;
  name.textContent = current.text;
}

const header = document.querySelector("header .brand");
paint(header);

export function mountIdentity(panel) {
  const preview = panel.querySelector(".brand");
  const logo = panel.querySelector("#show-logo");
  const name = panel.querySelector("#show-name");
  const text = panel.querySelector("#display-name");
  const font = panel.querySelector("#display-font");

  function sync() {
    logo.checked = current.logo;
    name.checked = current.name;
    text.value = current.text;
    font.value = current.font;
    paint(preview);
  }

  let saved = current;
  function apply(value) {
    current = sanitize(value);
    paint(header);
    paint(preview);
  }

  sync();
  panel.oninput = () => apply({
    logo: logo.checked, name: name.checked, text: text.value, font: font.value
  });
  text.onblur = () => { text.value = current.text; };
  function reset(value) {
    apply(value);
    sync();
  }
  panel.querySelector("button").onclick = () => reset(defaults);
  return {
    key, value:()=>JSON.stringify(current),
    defaults:()=>reset(defaults), cancel:()=>reset(saved), commit:()=>{saved=current;}
  };
}
