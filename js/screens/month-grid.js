import { el } from "./form-fields.js";
import { calendarMoney } from "../money.js";
import { formatMoney } from "../utils.js";

export function monthGrid(monthKey, selected, currentDay, daily) {
    const calendar = el("div", "calendar-card");

    const weekdays = el(
      "div", "calendar-weekdays"
    );

    for (const name of [
      "T2", "T3", "T4", "T5", "T6", "T7", "CN"
    ]) {
      weekdays.append(el(
        "div", "calendar-weekday", name
      ));
    }

    const cells = el("div", "calendar-grid");

    const first = new Date(monthKey+"-01T00:00:00Z");

    const offset = (first.getUTCDay() + 6) % 7;

    const end = new Date(first);
    end.setUTCMonth(end.getUTCMonth()+1,0);
    const days = end.getUTCDate();

    for (let i = 0; i < offset; i++) {
      cells.append(el("div"));
    }

    for (let n = 1; n <= days; n++) {
      const date =
        monthKey + "-" +
        String(n).padStart(2, "0");

      const cell = el(
        "button", "calendar-day"
      );

      cell.type = "button";
      cell.dataset.date = date;

      cell.setAttribute(
        "aria-label", date
      );

      cell.setAttribute(
        "aria-pressed",
        String(date === selected)
      );

      if (date === currentDay) {
        cell.classList.add("today");
      }

      if (date === selected) {
        cell.classList.add("selected");
      }

      cell.append(el(
        "span",
        "calendar-day-number",
        String(n)
      ));

      const d = daily.get(date);

      const hasIncome = d?.records.some(row => row.kind === "income");
      if (hasIncome) {
        cell.append(el(
          "span",
          "calendar-day-income",
          calendarMoney(d.income)
        ));
      }

      if (d?.expense) {
        cell.append(el(
          "span",
          "calendar-day-expense",
          calendarMoney(d.expense)
        ));
      }

      if (d) {
        const amounts = [];
        if (hasIncome) amounts.push("Thu " + formatMoney(d.income));
        if (d.expense) amounts.push("Chi " + formatMoney(d.expense));
        cell.setAttribute("aria-label", [date, ...amounts].join(", "));
      }
      cells.append(cell);
    }

    calendar.append(weekdays, cells);
    return calendar;
}
