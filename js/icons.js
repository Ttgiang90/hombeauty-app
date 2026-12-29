import { ranks } from "./services/ranks.js";
export { ranks };
import { CUSTOMER_CHANNELS } from "./services/customers.js";

// Fixed internal paths only. The surrounding button supplies the accessible name.
const paths = {
  profile: "M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8",
  calendar: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h.1M7 17h2m3 0h2",
  wallet: "M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8m0 4h-5a2 2 0 0 0 0 4h5",
  cancelled: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9l6 6m0-6-6 6",
  transfer: "M3 8h18l-5-5M21 16H3l5 5",
  folder: "M2 7V5q0-1 2-1h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.2",
  send: "M3 10L21 3l-7 18-3-8-8-3ZM11 13L21 3",
  guide: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  compare: "M4 18V9m6 9V4m6 14v-5m5 7H2",
  current: "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  zalo: "M12 2a10 9 0 1 1-5 17L3 21l1-5A10 9 0 0 1 12 2ZM9 8h6l-6 6h6",
  facebook: "M10 22v-9H7V9h3V7q0-5 5-5h3v4h-2q-2 0-2 2v1h4l-1 4h-3v9Z",
  phone: "M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-3 1Q5 18 3 6q-.5-3 1-3Z",
  other: "M6 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  "scan-face": "M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M8 9v1m8-1v1m-4-1v4h-1m-3 2q4 4 8 0",
  sparkles: "M10 3c1 7 2 8 8 9-6 1-7 2-8 9-1-7-2-8-8-9 6-1 7-2 8-9ZM19 2v6m-3-3h6m-2 11v4m-2-2h4",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  details: "M3 12Q12-2 21 12 12 26 3 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  message: "M7 18l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H7ZM8 9h8M8 13h5",
  group: "M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 20v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1M18 5a4 4 0 0 1 0 7m2 3q2 1 2 5",
  lock: "M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  unlock: "M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 0 1 8 0M12 14v3",
  copy: "M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 1",
  bell: "M5 10a7 7 0 0 1 14 0c0 4 1 5 2 7H3c1-2 2-3 2-7ZM10 20q2 3 4 0",
  sort: "M7 20V4L3 8m4-4 4 4M17 4v16l4-4m-4 4-4-4",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  edit: "M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4",
  plus: "M12 5v14M5 12h14",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  check: "M5 12l4 4L19 6",
  income: "M19 5L5 19M5 9v10h10",
  expense: "M5 19L19 5M9 5h10v10",
  card: "M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M7 15h3",
  book: "M3 10h18M7 3v4M17 3v4M9 21H5q-2 0-2-2V7q0-2 2-2h14q2 0 2 2v5M17 14v8M13 18h8",
  appointments: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2",
  services: "M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 8l13 12M8 16L21 4",
  categories: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  backup: "M12 15V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  restore: "M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2",
  download: "M12 3v12M7 10l5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  appearance: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 3v18M16 7v10"
};

export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path d="${paths[name]}"/></svg>`;
}

export function actionDock(...buttons) {
  const dock = document.createElement("div");
  dock.className = "action-dock";
  for (const button of buttons) {
    if (button.type === "submit") button.insertAdjacentHTML("afterbegin", icon("check"));
    dock.append(button);
  }
  return dock;
}

export function lightAction(label, glyph, callback) {
  const control = document.createElement("button");
  control.type = "button";
  control.className = "btn btn-text";
  control.textContent = label;
  control.insertAdjacentHTML("afterbegin", icon(glyph));
  control.addEventListener("click", callback);
  return control;
}

export const faceLabel = "Đã đăng ký nhận diện khuôn mặt";

export function rankLabel(tier) {
  return tier.icon ? tier.icon + " " + tier.name : tier.name;
}

export function rankBadge(rank, tier) {
  const badge = document.createElement("span");
  badge.className = "rank-tag";
  badge.dataset.rank = rank ?? "unranked";
  badge.dataset.color = tier?.color ?? "unranked";
  badge.textContent = tier ? rankLabel(tier) : ranks[badge.dataset.rank];
  return badge;
}

export function withFaceMark(name, customer) {
  name.classList.add("customer-name");
  const text = document.createElement("span");
  text.textContent = name.textContent;
  name.replaceChildren(text);
  const group = document.createElement("span");
  group.className = "identity-marks";
  function addMark(type, label) {
    const mark = document.createElement("span");
    mark.className = type === "scan-face" ? "face-mark" : type + "-mark";
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", label);
    mark.innerHTML = icon(type);
    group.append(mark);
  }
  if (customer?.faceRegistered === true) addMark("scan-face", faceLabel);
  for (const { type, label } of CUSTOMER_CHANNELS) {
    if (customer?.channels?.some(channel => channel.type === type)) addMark(type, label);
  }
  if (group.childElementCount) name.append(group);
  if (customer && !customer.deletedAt) name.append(rankBadge(customer.rank, customer.rankStyle));
  return name;
}
