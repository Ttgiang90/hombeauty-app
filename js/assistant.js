// The optional settings row is the only persisted copy. Array position is
// the order, so there are no separate ranks that can collide or go stale.
import { ValidationError } from "./validation.js";
import { formatDate } from "./utils.js";

export const assistantKey = "assistant";
export const limits = { name: 120, text: 100000, code: 500, icon: 32 };
export const customerToken = "{tên khách}";
export const fields = [
  ["Tên khách", customerToken], ["Ngày hẹn", "{ngày}"],
  ["Giờ hẹn", "{giờ}"], ["Dịch vụ dự kiến", "{dịch vụ}"]
];

export const cardFields = [
  "Tên khách", "Tên gói", "Tổng lượt", "Lượt mua", "Lượt tặng", "Mua + tặng",
  "Đã dùng", "Còn lại", "Ngày mua", "Hạn sử dụng", "Trạng thái", "Lịch sử sử dụng"
].map(label => [label, "{" + label.toLowerCase() + "}"]);

export const careFields = ["Tên khách","Quyền lợi","Dịch vụ","Còn lại","Hạn sử dụng"]
  .map(label=>[label,"{"+label.toLowerCase()+"}"]);
export const careIds = ["aftercare","gift","expiry"];
export function careText(text,card,name) {
  validateTemplate(text,false,true);
  const values = [name,card.name || card.serviceNameSnapshot,card.serviceNameSnapshot,
    String(card.remainingSessions),card.expiryDate ? formatDate(card.expiryDate) : "Không giới hạn"];
  const byToken = new Map(careFields.map(([,key],i)=>[key,values[i]]));
  let size=text.length;
  return text.replace(/\{[^{}]+\}/g,key=>{
    const value=byToken.get(key) || "Chưa rõ";
    size+=value.length;
    check(size<=1000000,"Tin nhắn quá dài.");
    return value;
  });
}

export function defaults() {
  return {
    version: 3, personal: [], posts: [], admins: [],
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

Hẹn gặp bạn tại Hôm!` },
      { id: "card", name: "Thông báo Gói", icon: "🎁", text:
`❤️ HÔM BEAUTY
KH: {tên khách} – Gói {tên gói} {mua + tặng}
Đã dùng: {đã dùng}/{tổng lượt} lượt
Còn lại: {còn lại} lượt
Lịch sử: {lịch sử sử dụng}` },
      {id:"aftercare",name:"Chăm sóc sau dịch vụ hóa chất",icon:"🌿",text:"Chào {tên khách}, tóc mình sau khi làm hóa chất thế nào rồi ạ? Hôm sẵn sàng hỗ trợ mình chăm sóc tóc nhé."},
      {id:"gift",name:"Nhắc sử dụng quà tặng",icon:"🎁",text:"Chào {tên khách}, mình còn {còn lại} lượt {quyền lợi} tại Hôm. Hạn sử dụng {hạn sử dụng}. Mình muốn đặt lịch hôm nào ạ?"},
      {id:"expiry",name:"Nhắc quyền lợi sắp hết hạn",icon:"🔔",text:"Chào {tên khách}, {quyền lợi} còn {còn lại} lượt, hết hạn ngày {hạn sử dụng}. Hôm nhắc mình đặt lịch sớm nhé."}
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

function validateTemplate(text, card = false, care = false) {
  string(text, "text", "Nội dung");
  const stripped = card || care ? text.replace(/\{[^{}]*\}/g, field =>
    (care ? careFields : cardFields).some(([, key]) => field === key) ? "" : field) : text.replace(token, "");
  check(!/[{}]/.test(stripped), "Trường không hợp lệ. Hãy dùng nút chèn bên dưới nội dung.");
}

export function validateAssistant(row) {
  shape(row, ["key", "revision", "updatedAt", "value"]);
  check(row.key === assistantKey && typeof row.revision === "string" && uuid.test(row.revision) &&
    typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt)) &&
    new Date(row.updatedAt).toISOString() === row.updatedAt);
  const value = row.value;
  const groups = ["personal", "business", "posts", "admins"];
  const technical = Object.hasOwn(value ?? {}, "technical");
  shape(value, ["version", ...groups, ...(technical ? ["technical"] : [])]);
  if (technical) validateTechnical(value.technical);
  check([1,2,3].includes(value.version));
  const fixed = defaults().business.slice(0, value.version === 1 ? 2 : value.version === 2 ? 3 : 6);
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
        validateTemplate(item.text, item.id === "card",careIds.includes(item.id));
      } else {
        check(uuid.test(item.id));
        string(item[key], key, key === "code" ? "Mã quảng cáo" : "Nội dung");
      }
    }
  }
  return row;
}

// Expand legacy libraries only for the editor and copying. Validation,
// backup, digest and restore continue to operate on the original bytes.
export function assistantView(row) {
  if (row === undefined) return { revision: null, value: defaults() };
  validateAssistant(row);
  if (row.value.version === 3) return row;
  return { ...row, value: { ...row.value, version: 3,
    business: [...row.value.business, ...defaults().business.slice(row.value.business.length)] } };
}

export function cardText(text, values, locked) {
  validateTemplate(text, true);
  let length = text.length;
  const lines = text.split("\n");
  if (locked && !text.includes("{trạng thái}")) {
    const index = lines.findIndex(line => line.includes("{lịch sử sử dụng}"));
    lines.splice(index < 0 ? lines.length : index, 0, "Trạng thái: Đã khóa");
  }
  return lines.join("\n").replace(/\{([^{}]+)\}/g, (_, key) => {
    const value = String(values[key] ?? "").trim() || "Chưa rõ";
    length += value.length;
    check(length <= 1000000, "Tin nhắn quá dài. Hãy rút gọn mẫu.");
    return value;
  });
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
  return admin.code.trim() ? admin.code + "\n" + post.text : post.text;
}

export function personalText(text, name) {
  if (!text.includes(customerToken)) return text;
  check(name?.trim(), "Hãy chọn khách trước khi sao chép.");
  return text.replaceAll(customerToken, () => name);
}

export const noteTypes = ["Kiến thức", "Công thức", "Thực nghiệm"];
export const noteStates = ["Tham khảo", "Đang nghiên cứu", "Đang thử nghiệm", "Đã kiểm chứng", "Không phù hợp"];

export function emptyTechnical() {
  return { notes: [], folders: ["Nhuộm màu", "Uốn tóc", "Duỗi tóc", "Chăm sóc & phục hồi",
    "Cắt & tạo kiểu", "Sản phẩm & thuốc"].map((name, i) => ({ id: "category-" + i, parent: "", name })) };
}

function validateTechnical(data) {
  shape(data, ["folders", "notes"]);
  const { folders, notes } = data;
  check(Array.isArray(folders) && Array.isArray(notes));
  const parents = new Map();
  const validId = id => typeof id === "string" && uuid.test(id);
  for (const folder of folders) {
    shape(folder, ["id", "parent", "name"]);
    const { id, parent, name } = folder;
    check((validId(id) || (typeof id === "string" && /^category-[0-5]$/.test(id))) && !parents.has(id));
    string(name, "name", "Tên thư mục");
    parents.set(id, parent);
  }
  // Resolve each path once, rejecting missing parents and cycles on import.
  const resolved = new Set([""]);
  for (let id of parents.keys()) {
    const path = new Set();
    while (!resolved.has(id)) {
      check(parents.has(id) && !path.has(id));
      path.add(id);
      id = parents.get(id);
    }
    for (const part of path) resolved.add(part);
  }
  const ids = new Set(parents.keys());
  for (const note of notes) {
    shape(note, ["id", "title", "body", "type", "status", "folder", "keywords", "source", "pinned", "createdAt", "updatedAt"]);
    check(validId(note.id) && !ids.has(note.id) && resolved.has(note.folder));
    ids.add(note.id);
    string(note.title, "name", "Tiêu đề");
    string(note.body, "text", "Nội dung");
    string(note.keywords, "code", "Từ khóa");
    string(note.source, "code", "Nguồn tham khảo");
    check(noteTypes.includes(note.type) && noteStates.includes(note.status) && typeof note.pinned === "boolean");
    for (const date of [note.createdAt, note.updatedAt]) {
      check(typeof date === "string" && Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date);
    }
  }
}
