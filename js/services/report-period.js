import { today } from "../utils.js";
import { validateDate, ValidationError } from "../validation.js";

// Calendar arithmetic on day numbers only. No instant or device timezone
// is used to determine the business date.
const DAY = 86400000;
const ordinal = key => Date.parse(validateDate(key) + "T00:00:00Z") / DAY;
const keyOf = n => new Date(n * DAY).toISOString().slice(0, 10);
export const shiftDay = (key, days) => keyOf(ordinal(key) + days);
export const inclusiveDays = (start, end) => ordinal(end) - ordinal(start) + 1;

function bounds(type, date) {
  if (type === "day") return [date, date];
  if (type === "week") {
    // Day zero was Thursday, three days after Monday.
    const weekday = ((ordinal(date) + 3) % 7 + 7) % 7;
    const start = shiftDay(date, -weekday);
    return [start, shiftDay(start, 6)];
  }
  if (type === "year") return [date.slice(0, 4) + "-01-01", date.slice(0, 4) + "-12-31"];
  if (type !== "month") throw new ValidationError("Kỳ báo cáo không hợp lệ");
  const start = date.slice(0, 7) + "-01";
  const end = new Date(ordinal(start) * DAY);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return [start, keyOf(end.getTime() / DAY)];
}

function range(start, end) {
  return { start, end, days: inclusiveDays(start, end) };
}

export function reportPeriod({ type = "month", reference = today(), date = reference,
  start, end } = {}) {
  validateDate(reference);
  if (type !== "custom") [start, end] = bounds(type, validateDate(date));
  const selected = range(start, end);
  if (selected.days < 1) throw new ValidationError("Khoảng ngày bị đảo ngược");
  if (start > reference) return { reference, selected, actual: null, previous: null };

  const actual = range(start, end < reference ? end : reference);
  const last = shiftDay(start, -1);
  let first, through;
  if (type === "custom") {
    first = shiftDay(start, -selected.days);
    through = last;
  } else {
    [first] = bounds(type, last);
    through = end < reference ? last : shiftDay(first, actual.days - 1);
    if (through > last) through = last;
  }
  return { reference, selected, actual, previous: range(first, through) };
}
