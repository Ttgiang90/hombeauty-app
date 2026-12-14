// Fixed internal paths only. The surrounding button supplies the accessible name.
const paths = {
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
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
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
