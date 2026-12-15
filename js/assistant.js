// The optional settings row is the only persisted copy. Array position is
// the order, so there are no separate ranks that can collide or go stale.
import { ValidationError } from "./validation.js";
import { formatDate } from "./utils.js";

export const assistantKey = "assistant";
export const limits = { name: 120, text: 100000, code: 500, icon: 32 };
export const fields = [
  ["Tên khách", "{tên khách}"], ["Ngày hẹn", "{ngày}"],
  ["Giờ hẹn", "{giờ}"], ["Dịch vụ dự kiến", "{dịch vụ}"]
];

export function defaults() {
  return {
    version: 1, personal: [], posts: [], admins: [],
    business: [
      { id: "confirm", name: "Xác nhận lịch hẹn", icon: "📅", text:
`Hôm xác nhận lịch hẹn của bạn ❤️

📅 Ngày {ngày}
🕒 Giờ {giờ}
✂️ {dịch vụ}

Bạn nhớ ghé đúng giờ để Hôm phục vụ được chu đáo nhất nhé.

Nếu cần thay đổi hoặc hủy lịch, bạn nhắn sớm giúp Hôm nha.

Cảm ơn và hẹn gặp bạn ❤️` },
      { id: "remind", name: "Nhắc lịch hẹn", icon: "🔔", text:
`Hôm nhắc bạn có lịch hẹn lúc {giờ} ngày {ngày} nhé ❤️

✂️ {dịch vụ}

Hẹn gặp bạn tại Hôm!` }
    ]
  };
}

function check(ok, message = "Dữ liệu Trợ lý không hợp lệ.") {
  if (!ok) throw new ValidationError(message);
}

function shape(value, keys) {
  check(value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}

function string(value, key, label) {
  check(typeof value === "string" && value.length <= limits[key] &&
    !/[\u0000-\u0008\u000b-\u001f\u007f\p{Cs}]/u.test(value) &&
    (key === "code" || value.trim()) && (key === "text" || !/[\n\t]/.test(value)),
    label + " không hợp lệ hoặc vượt " + limits[key] + " ký tự.");
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const emoji = /^(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)$/u;
const token = /\{(?:tên khách|ngày|giờ|dịch vụ)\}/g;

function validateTemplate(text) {
  string(text, "text", "Nội dung");
  check(!/[{}]/.test(text.replace(token, "")), "Trường không hợp lệ. Hãy dùng nút chèn bên dưới nội dung.");
}

export function validateAssistant(row) {
  shape(row, ["key", "revision", "updatedAt", "value"]);
  check(row.key === assistantKey && typeof row.revision === "string" && uuid.test(row.revision) &&
    typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt)) &&
    new Date(row.updatedAt).toISOString() === row.updatedAt);
  const value = row.value;
  const groups = ["personal", "business", "posts", "admins"];
  shape(value, ["version", ...groups]);
  check(value.version === 1);
  const fixed = defaults().business;
  const ids = new Set();
  for (const group of groups) {
    const list = value[group];
    check(Array.isArray(list) && (group !== "business" || list.length === fixed.length));
    check(Object.keys(list).length === list.length);
    const key = group === "admins" ? "code" : "text";
    for (const [i, item] of list.entries()) {
      shape(item, ["id", "name", "icon", key]);
      check(typeof item.id === "string" && !ids.has(item.id));
      ids.add(item.id);
      string(item.name, "name", "Tên");
      string(item.icon, "icon", "Biểu tượng");
      check(emoji.test(item.icon), "Hãy chọn một emoji làm biểu tượng.");
      if (group === "business") {
        check(item.id === fixed[i].id && item.name === fixed[i].name);
        validateTemplate(item.text);
      } else {
        check(uuid.test(item.id));
        string(item[key], key, key === "code" ? "Mã quảng cáo" : "Nội dung");
      }
    }
  }
  return row;
}

export function appointmentText(text, row, name) {
  validateTemplate(text);
  const services = row.plannedServices.map(item => {
    check(item.serviceNameSnapshot?.trim(), "Thiếu tên dịch vụ.");
    return [item.serviceNameSnapshot, item.variantNameSnapshot].filter(Boolean).join(" · ");
  }).join(", ");
  const values = { "{tên khách}": name, "{ngày}": formatDate(row.businessDate),
    "{giờ}": row.startTime, "{dịch vụ}": services };
  // Replace in one pass. Customer input is never parsed as another token.
  let length = 0;
  const lines = [];
  const source = text.split("\n");
  for (const [index, line] of source.entries()) {
    if (!services && line.includes("{dịch vụ}")) {
      // Omit the whole optional line, including arbitrary labels or emoji.
      // Collapse only the extra separator left by an optional paragraph.
      if (lines.at(-1) === "" && source[index + 1] === "") lines.pop();
      continue;
    }
    const rendered = line.replace(token, field => {
      const value = values[field];
      check(value?.trim(), "Thiếu dữ liệu lịch hẹn.");
      length += value.length;
      check(length <= 1000000, "Tin nhắn quá dài. Hãy rút gọn mẫu.");
      return value;
    });
    lines.push(rendered);
  }
  const result = lines.join("\n");
  check(result.trim(), "Không có nội dung để sao chép cho lịch này.");
  return result;
}

export function postText(post, admin) {
  return admin.code.trim() ? admin.code + "\n\n" + post.text : post.text;
}
